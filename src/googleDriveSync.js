/**
 * Multi-platform Google Drive sync engine for Hongakure.
 *
 * - Authenticates cleanly across 3 platforms using ONLY the narrow `drive.file` scope:
 *     - Web: Google Identity Services (`google.accounts.oauth2.initTokenClient`) with
 *       in-memory access tokens renewed via user click (`prompt: ''` after initial grant).
 *     - Electron (Windows): loopback OAuth PKCE in the system browser via
 *       `window.electronAPI.googleAuth`, with refresh tokens encrypted via Electron
 *       `safeStorage` and expired 1-hour access tokens refreshed silently in the background.
 *     - Capacitor (Android): native Google sign-in & authorization via
 *       `@capgo/capacitor-social-login` (avoiding WebView `disallowed_useragent` blocks).
 * - Stores sync data in a visible `Hongakure/` folder in My Drive:
 *     - `Hongakure/hongakure-data.json`: small JSON metadata & text (shelves, reading
 *       lists, book metadata, reading progress, bookmarks, highlights, notes, tracker,
 *       writing text, settings, and asset manifest).
 *     - `Hongakure/files/*`: individual binary/heavy assets (EPUB/book chapters & images,
 *       PDFs, custom covers, notebook pictures, writing uploads, custom paper patterns,
 *       and custom fonts), tracked by Drive file ID, SHA-256 hash, and byte size so
 *       unchanged files are never re-uploaded or re-downloaded, and cached locally on
 *       the device in IndexedDB.
 * - Uses `uploadType=multipart` for files <= 5 MB and resumable uploads
 *   (`POST https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable`)
 *   for files > 5 MB.
 * - Checks `modifiedTime` / last-synced timestamp before overwriting `hongakure-data.json`
 *   and returns a clear conflict object if both local and Drive changed since last sync.
 *
 * Uses static imports only (no dynamic import()).
 */

import { SocialLogin } from '@capgo/capacitor-social-login'
import {
  GOOGLE_DRIVE_DATA_FILENAME,
  GOOGLE_DRIVE_DESKTOP_CLIENT_ID,
  GOOGLE_DRIVE_DESKTOP_CLIENT_SECRET,
  GOOGLE_DRIVE_FILES_SUBFOLDER,
  GOOGLE_DRIVE_FOLDER_NAME,
  GOOGLE_DRIVE_MULTIPART_MAX_BYTES,
  GOOGLE_DRIVE_PLATFORMS,
  GOOGLE_DRIVE_SCOPE,
  GOOGLE_DRIVE_WEB_CLIENT_ID,
  getGoogleDrivePlatform,
} from './googleDriveConfig.js'
import {
  EPUB_FILE_KEY_PREFIX,
  IDB_HEAVY_KEYS,
  PDF_FILE_KEY_PREFIX,
  PDF_LIBRARY_KEY,
  STUDY_STORAGE_KEY,
  createEmptyStudyData,
  idbDelete,
  idbGetAll,
  idbSet,
} from './storage.js'

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3'
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3/files'
const GOOGLE_REVOKE_ENDPOINT = 'https://oauth2.googleapis.com/revoke'
const FOLDER_MIME = 'application/vnd.google-apps.folder'

const META_KEY = 'hongakure-gdrive-meta'
const DEVICE_ID_KEY = 'hongakure-gdrive-device-id'

const ASSET_CACHE_DB_NAME = 'hongakure-gdrive-cache-db'
const ASSET_CACHE_DB_VERSION = 1
const ASSET_CACHE_STORE = 'assets'

const INLINE_ASSET_PREFIX = 'hongakure-asset://'
const RESUMABLE_CHUNK_SIZE = 4 * 1024 * 1024 // 4 MiB (multiple of 256 KiB required by Drive)
const SCHEMA_VERSION = 3

// ---- In-memory OAuth token state (never persisted to localStorage/IndexedDB) ----

let memoryAccessToken = ''
let memoryTokenExpiresAt = 0
let gisTokenClient = null
let pendingTokenPromise = null
let applyingRemoteSnapshot = false
let electronRefreshTimer = null
let electronHasStoredRefreshToken = false
let inflightSilentRefreshPromise = null
let capacitorSocialLoginInitPromise = null

// ---- Syncable app key filter (matches src/storage.js & src/cloudSync.js) ----

function isSyncableKey(key) {
  if (!key) return false
  if (key === 'pink-shelf-clean-slate-v1') return false
  return (
    key.startsWith('pink-shelf-') ||
    key.startsWith('pink-reader-') ||
    key.startsWith('pink-lists-')
  )
}

function getDeviceId() {
  try {
    const existing = localStorage.getItem(DEVICE_ID_KEY)
    if (existing) return existing
    const created =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `dev-${crypto.randomUUID()}`
        : `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
    localStorage.setItem(DEVICE_ID_KEY, created)
    return created
  } catch {
    return 'dev-ephemeral'
  }
}

// ---- Sync metadata stored locally (never contains OAuth tokens or secrets) ----

const DEFAULT_META = {
  hasGranted: false,
  accountEmail: '',
  accountName: '',
  rootFolderId: '',
  filesFolderId: '',
  dataFileId: '',
  lastSyncedAt: 0,
  lastRemoteModifiedTime: '',
  lastLocalFingerprint: '',
  lastLocalModifiedAt: 0,
  pendingPush: false,
  assetIndex: {},
}

export function loadGoogleDriveMeta() {
  try {
    const raw = localStorage.getItem(META_KEY)
    const parsed = raw ? JSON.parse(raw) : {}
    return {
      ...DEFAULT_META,
      ...(parsed && typeof parsed === 'object' ? parsed : {}),
      hasGranted: Boolean(parsed?.hasGranted),
      lastSyncedAt: Number(parsed?.lastSyncedAt) || 0,
      lastLocalModifiedAt: Number(parsed?.lastLocalModifiedAt) || 0,
      pendingPush: Boolean(parsed?.pendingPush),
      assetIndex:
        parsed?.assetIndex && typeof parsed.assetIndex === 'object' ? parsed.assetIndex : {},
    }
  } catch {
    return { ...DEFAULT_META, assetIndex: {} }
  }
}

function saveGoogleDriveMeta(patch) {
  const next = { ...loadGoogleDriveMeta(), ...patch }
  try {
    localStorage.setItem(META_KEY, JSON.stringify(next))
  } catch {
    /* Ignore storage restrictions. */
  }
  return next
}

/**
 * Call when local app data changes (e.g., on `village-data-dirty`) so conflict
 * checks know this device has unsynced edits. Ignored while applying a pull.
 */
export function markLocalDataDirty() {
  if (applyingRemoteSnapshot) return
  saveGoogleDriveMeta({
    pendingPush: true,
    lastLocalModifiedAt: Date.now(),
  })
}

// ---- Dedicated local IndexedDB cache for downloaded/uploaded binary assets ----

let assetCacheDbPromise = null

function openAssetCacheDb() {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB unavailable'))
  }
  if (!assetCacheDbPromise) {
    assetCacheDbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(ASSET_CACHE_DB_NAME, ASSET_CACHE_DB_VERSION)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(ASSET_CACHE_STORE)) {
          db.createObjectStore(ASSET_CACHE_STORE, { keyPath: 'id' })
        }
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
  }
  return assetCacheDbPromise
}

async function cacheGetAsset(assetId) {
  if (!assetId) return null
  try {
    const db = await openAssetCacheDb()
    const record = await new Promise((resolve, reject) => {
      const tx = db.transaction(ASSET_CACHE_STORE, 'readonly')
      const req = tx.objectStore(ASSET_CACHE_STORE).get(assetId)
      req.onsuccess = () => resolve(req.result || null)
      req.onerror = () => reject(req.error)
    })
    if (!record || !record.buffer) return null
    return {
      ...record,
      bytes: new Uint8Array(record.buffer),
    }
  } catch {
    return null
  }
}

async function cachePutAsset(assetId, { bytes, mimeType, driveFileId = '', fileName = '' }) {
  if (!assetId || !(bytes instanceof Uint8Array)) return false
  try {
    const db = await openAssetCacheDb()
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
    await new Promise((resolve, reject) => {
      const tx = db.transaction(ASSET_CACHE_STORE, 'readwrite')
      tx.objectStore(ASSET_CACHE_STORE).put({
        id: assetId,
        buffer,
        size: bytes.byteLength,
        mimeType: mimeType || 'application/octet-stream',
        driveFileId,
        fileName,
        cachedAt: Date.now(),
      })
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
    return true
  } catch {
    return false
  }
}

export async function clearLocalDriveAssetCache() {
  try {
    const db = await openAssetCacheDb()
    await new Promise((resolve, reject) => {
      const tx = db.transaction(ASSET_CACHE_STORE, 'readwrite')
      tx.objectStore(ASSET_CACHE_STORE).clear()
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  } catch {
    /* Ignore cache errors. */
  }
}

// ---- Binary, UTF-8, Base64, and SHA-256 helpers ----

const textEncoder = new TextEncoder()
const textDecoder = new TextDecoder('utf-8')

function encodeUtf8(str) {
  return textEncoder.encode(String(str ?? ''))
}

function decodeUtf8(bytes) {
  return textDecoder.decode(bytes)
}

function bytesToBase64(bytes) {
  const chunkSize = 0x4000
  const chunks = []
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize)
    chunks.push(String.fromCharCode.apply(null, slice))
  }
  return btoa(chunks.join(''))
}

function base64ToBytes(base64) {
  const clean = base64.replace(/\s+/g, '')
  const binary = atob(clean)
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i)
  }
  return out
}

// Standard SHA-256 pure-JS fallback when Web Crypto is unavailable (e.g. insecure LAN HTTP)
const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
])

function sha256FallbackHex(bytes) {
  const len = bytes.length
  const bitLenHi = Math.floor((len * 8) / 0x100000000)
  const bitLenLo = (len * 8) >>> 0
  const paddedLen = (((len + 9 + 63) >> 6) << 6)
  const buf = new Uint8Array(paddedLen)
  buf.set(bytes)
  buf[len] = 0x80
  const view = new DataView(buf.buffer)
  view.setUint32(paddedLen - 8, bitLenHi, false)
  view.setUint32(paddedLen - 4, bitLenLo, false)

  let h0 = 0x6a09e667
  let h1 = 0xbb67ae85
  let h2 = 0x3c6ef372
  let h3 = 0xa54ff53a
  let h4 = 0x510e527f
  let h5 = 0x9b05688c
  let h6 = 0x1f83d9ab
  let h7 = 0x5be0cd19
  const w = new Uint32Array(64)

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false)
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 =
        ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^
        ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^
        (w[i - 15] >>> 3)
      const s1 =
        ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^
        ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^
        (w[i - 2] >>> 10)
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0
    }

    let a = h0
    let b = h1
    let c = h2
    let d = h3
    let e = h4
    let f = h5
    let g = h6
    let h = h7

    for (let i = 0; i < 64; i += 1) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))
      const ch = (e & f) ^ (~e & g)
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))
      const maj = (a & b) ^ (a & c) ^ (b & c)
      const temp2 = (S0 + maj) >>> 0

      h = g
      g = f
      f = e
      e = (d + temp1) >>> 0
      d = c
      c = b
      b = a
      a = (temp1 + temp2) >>> 0
    }

    h0 = (h0 + a) >>> 0
    h1 = (h1 + b) >>> 0
    h2 = (h2 + c) >>> 0
    h3 = (h3 + d) >>> 0
    h4 = (h4 + e) >>> 0
    h5 = (h5 + f) >>> 0
    h6 = (h6 + g) >>> 0
    h7 = (h7 + h) >>> 0
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((n) => n.toString(16).padStart(8, '0'))
    .join('')
}

async function sha256Hex(bytes) {
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof crypto.subtle.digest === 'function') {
    const digest = await crypto.subtle.digest('SHA-256', bytes)
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
  }
  return sha256FallbackHex(bytes)
}

function stableJsonStringify(value) {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value)
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableJsonStringify(item)).join(',')}]`
  }
  const keys = Object.keys(value).sort()
  return `{${keys
    .filter((k) => value[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${stableJsonStringify(value[k])}`)
    .join(',')}}`
}

// ---- Multi-Platform Google Auth (Web GIS, Electron Loopback PKCE, Capacitor Android) ----

function getElectronGoogleAuthBridge() {
  if (typeof window === 'undefined') return null
  const bridge = window.electronAPI?.googleAuth
  return bridge && typeof bridge === 'object' ? bridge : null
}

function getElectronAuthPayload(extra = {}) {
  return {
    clientId: GOOGLE_DRIVE_DESKTOP_CLIENT_ID,
    clientSecret: GOOGLE_DRIVE_DESKTOP_CLIENT_SECRET,
    scope: GOOGLE_DRIVE_SCOPE,
    ...extra,
  }
}

function cleanIpcErrorMessage(rawMessage) {
  return String(rawMessage || 'Google sign-in failed.').replace(
    /^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/i,
    '',
  )
}

function clearElectronRefreshTimer() {
  if (electronRefreshTimer) {
    clearTimeout(electronRefreshTimer)
    electronRefreshTimer = null
  }
}

function scheduleElectronBackgroundRefresh(expiresAt) {
  clearElectronRefreshTimer()
  if (getGoogleDrivePlatform() !== GOOGLE_DRIVE_PLATFORMS.ELECTRON) return
  if (!getElectronGoogleAuthBridge() || !expiresAt) return
  // Proactively refresh 2 minutes before expiry (at least 30s delay to avoid tight loops)
  const delayMs = Math.max(30_000, expiresAt - Date.now() - 120_000)
  electronRefreshTimer = setTimeout(() => {
    electronRefreshTimer = null
    if (typeof navigator !== 'undefined' && !navigator.onLine) return
    trySilentRefreshElectronToken({ forceRefresh: true }).catch(() => {
      /* Next sync attempt will retry silent refresh cleanly. */
    })
  }, delayMs)
}

function setMemoryAccessToken(accessToken, expiresInSec = 3600, explicitExpiresAt = 0) {
  const safeTtlSec = Math.max(60, Number(expiresInSec) || 3600)
  memoryAccessToken = String(accessToken || '')
  // Subtract 60s safety margin so we treat nearly-expired tokens as expired
  memoryTokenExpiresAt =
    explicitExpiresAt && explicitExpiresAt > Date.now()
      ? explicitExpiresAt
      : Date.now() + (safeTtlSec - 60) * 1000
  if (memoryAccessToken && getGoogleDrivePlatform() === GOOGLE_DRIVE_PLATFORMS.ELECTRON) {
    scheduleElectronBackgroundRefresh(memoryTokenExpiresAt)
  }
  return {
    accessToken: memoryAccessToken,
    expiresAt: memoryTokenExpiresAt,
    expiresIn: safeTtlSec,
  }
}

export function isGoogleIdentityReady() {
  const platform = getGoogleDrivePlatform()
  if (platform === GOOGLE_DRIVE_PLATFORMS.ELECTRON) {
    return Boolean(getElectronGoogleAuthBridge())
  }
  if (platform === GOOGLE_DRIVE_PLATFORMS.CAPACITOR_ANDROID) {
    return Boolean(SocialLogin && typeof SocialLogin.login === 'function')
  }
  return Boolean(
    typeof window !== 'undefined' &&
      window.google?.accounts?.oauth2 &&
      typeof window.google.accounts.oauth2.initTokenClient === 'function',
  )
}

export function isGoogleDriveTokenValid() {
  return Boolean(memoryAccessToken && Date.now() < memoryTokenExpiresAt)
}

export function canSilentlyRefreshGoogleDrive() {
  if (getGoogleDrivePlatform() !== GOOGLE_DRIVE_PLATFORMS.ELECTRON) return false
  if (!getElectronGoogleAuthBridge()) return false
  const meta = loadGoogleDriveMeta()
  return Boolean(electronHasStoredRefreshToken || meta.hasGranted)
}

export function getGoogleDriveAuthState() {
  const meta = loadGoogleDriveMeta()
  const platform = getGoogleDrivePlatform()
  return {
    platform,
    connected: isGoogleDriveTokenValid(),
    hasGranted: meta.hasGranted,
    canSilentRefresh: canSilentlyRefreshGoogleDrive(),
    expiresAt: memoryTokenExpiresAt,
    accountEmail: meta.accountEmail,
    accountName: meta.accountName,
    lastSyncedAt: meta.lastSyncedAt,
    lastRemoteModifiedTime: meta.lastRemoteModifiedTime,
    pendingPush: meta.pendingPush,
    gsiReady: isGoogleIdentityReady(),
  }
}

function clearMemoryToken() {
  clearElectronRefreshTimer()
  memoryAccessToken = ''
  memoryTokenExpiresAt = 0
}

function createAuthError(message, code = 'AUTH_ERROR') {
  const err = new Error(message)
  err.code = code
  err.needsReconnect = code === 'TOKEN_EXPIRED' || code === 'AUTH_REQUIRED' || code === 'REFRESH_REVOKED'
  return err
}

// ---- Platform 1: Web Google Identity Services (GIS) ----

function ensureWebTokenClient() {
  if (!isGoogleIdentityReady()) {
    throw createAuthError(
      'Google Sign-In is still loading. Please wait a moment and click again.',
      'GSI_NOT_READY',
    )
  }
  if (!gisTokenClient) {
    gisTokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_DRIVE_WEB_CLIENT_ID,
      scope: GOOGLE_DRIVE_SCOPE,
      callback: (tokenResponse) => {
        const pending = pendingTokenPromise
        pendingTokenPromise = null
        if (!pending) return

        if (!tokenResponse || tokenResponse.error) {
          if (
            tokenResponse?.error === 'consent_required' ||
            tokenResponse?.error === 'interaction_required' ||
            tokenResponse?.error === 'login_required'
          ) {
            saveGoogleDriveMeta({ hasGranted: false })
          }
          const reason = tokenResponse?.error_description || tokenResponse?.error || 'Sign-in cancelled.'
          pending.reject(createAuthError(reason, tokenResponse?.error || 'OAUTH_ERROR'))
          return
        }

        const hasScope =
          typeof window.google.accounts.oauth2.hasGrantedAllScopes === 'function'
            ? window.google.accounts.oauth2.hasGrantedAllScopes(tokenResponse, GOOGLE_DRIVE_SCOPE)
            : true
        if (!hasScope) {
          pending.reject(
            createAuthError(
              'Please allow Hongakure to access its own Google Drive folder to sync.',
              'SCOPE_DENIED',
            ),
          )
          return
        }

        const tokenInfo = setMemoryAccessToken(tokenResponse.access_token, tokenResponse.expires_in)
        saveGoogleDriveMeta({ hasGranted: true })
        pending.resolve(tokenInfo)

        // Best-effort fetch of signed-in account info (works under drive.file scope)
        refreshDriveUserProfile().catch(() => {
          /* Profile info is optional. */
        })
      },
      error_callback: (err) => {
        const pending = pendingTokenPromise
        pendingTokenPromise = null
        if (!pending) return

        if (err?.type === 'popup_blocked') {
          pending.reject(
            createAuthError(
              'Your browser blocked the Google sign-in popup. Please allow popups for this site and try again.',
              'POPUP_BLOCKED',
            ),
          )
          return
        }
        if (err?.type === 'popup_closed') {
          pending.reject(
            createAuthError('Google sign-in popup was closed before finishing.', 'POPUP_CLOSED'),
          )
          return
        }
        pending.reject(
          createAuthError(err?.message || 'Google sign-in could not be completed.', 'GSI_ERROR'),
        )
      },
    })
  }
  return gisTokenClient
}

// ---- Platform 2: Electron (Windows) Loopback OAuth PKCE + safeStorage ----

async function trySilentRefreshElectronToken({ forceRefresh = false } = {}) {
  const bridge = getElectronGoogleAuthBridge()
  if (!bridge || typeof bridge.refreshToken !== 'function') return null
  if (typeof navigator !== 'undefined' && !navigator.onLine) return null

  if (!forceRefresh && isGoogleDriveTokenValid()) {
    return {
      accessToken: memoryAccessToken,
      expiresAt: memoryTokenExpiresAt,
      reused: true,
    }
  }

  if (inflightSilentRefreshPromise) {
    return inflightSilentRefreshPromise
  }

  inflightSilentRefreshPromise = (async () => {
    try {
      const res = await bridge.refreshToken(getElectronAuthPayload({ forceRefresh }))
      if (res && res.ok !== false && res.accessToken) {
        electronHasStoredRefreshToken = Boolean(res.hasRefreshToken ?? true)
        const tokenInfo = setMemoryAccessToken(res.accessToken, res.expiresIn, res.expiresAt)
        const meta = loadGoogleDriveMeta()
        if (!meta.hasGranted) {
          saveGoogleDriveMeta({ hasGranted: true })
        }
        if (!meta.accountEmail) {
          refreshDriveUserProfile().catch(() => {
            /* Profile info is optional. */
          })
        }
        return tokenInfo
      }

      if (res?.code === 'REFRESH_REVOKED') {
        electronHasStoredRefreshToken = false
        clearMemoryToken()
        saveGoogleDriveMeta({ hasGranted: false })
      } else if (res?.code === 'NO_REFRESH_TOKEN') {
        electronHasStoredRefreshToken = false
      }
      return null
    } catch {
      return null
    }
  })().finally(() => {
    inflightSilentRefreshPromise = null
  })

  return inflightSilentRefreshPromise
}

async function requestElectronGoogleDriveToken({ forceRefresh = false, forceConsent = false } = {}) {
  const bridge = getElectronGoogleAuthBridge()
  if (!bridge || typeof bridge.signIn !== 'function') {
    throw createAuthError(
      'Electron Google Auth bridge (window.electronAPI.googleAuth) is not available.',
      'ELECTRON_BRIDGE_MISSING',
    )
  }

  const meta = loadGoogleDriveMeta()

  // Try silent safeStorage refresh first unless explicit fresh consent was requested
  if (!forceConsent && (electronHasStoredRefreshToken || meta.hasGranted)) {
    const refreshed = await trySilentRefreshElectronToken({ forceRefresh })
    if (refreshed?.accessToken) {
      return refreshed
    }
  }

  let res
  try {
    res = await bridge.signIn(
      getElectronAuthPayload({
        forceConsent: Boolean(forceConsent || !meta.hasGranted),
        loginHint: meta.accountEmail || '',
      }),
    )
  } catch (err) {
    throw createAuthError(cleanIpcErrorMessage(err?.message || err), err?.code || 'ELECTRON_OAUTH_ERROR')
  }

  if (!res || res.ok === false || !res.accessToken) {
    const code = res?.code || 'ELECTRON_OAUTH_ERROR'
    if (code === 'SCOPE_DENIED' || code === 'REFRESH_REVOKED') {
      saveGoogleDriveMeta({ hasGranted: false })
    }
    throw createAuthError(res?.message || 'Google sign-in could not be completed.', code)
  }

  electronHasStoredRefreshToken = Boolean(res.hasRefreshToken ?? true)
  const tokenInfo = setMemoryAccessToken(res.accessToken, res.expiresIn, res.expiresAt)
  saveGoogleDriveMeta({ hasGranted: true })

  refreshDriveUserProfile().catch(() => {
    /* Profile info is optional. */
  })

  return tokenInfo
}

// ---- Platform 3: Capacitor (Android) Native Google Sign-In via @capgo/capacitor-social-login ----

async function ensureCapacitorSocialLoginInitialized() {
  if (!capacitorSocialLoginInitPromise) {
    capacitorSocialLoginInitPromise = SocialLogin.initialize({
      google: {
        webClientId: GOOGLE_DRIVE_WEB_CLIENT_ID,
        mode: 'online',
      },
    }).catch((err) => {
      capacitorSocialLoginInitPromise = null
      throw err
    })
  }
  return capacitorSocialLoginInitPromise
}

function extractSocialLoginAccessToken(payload) {
  if (!payload || typeof payload !== 'object') return ''
  const result = payload.result && typeof payload.result === 'object' ? payload.result : payload
  const rawToken = result.accessToken
  if (typeof rawToken === 'string') return rawToken.trim()
  if (rawToken && typeof rawToken === 'object' && typeof rawToken.token === 'string') {
    return rawToken.token.trim()
  }
  return ''
}

function extractSocialLoginExpiresIn(payload) {
  const result = payload?.result && typeof payload.result === 'object' ? payload.result : payload
  const expiresRaw = result?.accessToken?.expires
  if (expiresRaw) {
    const parsedMs = Date.parse(String(expiresRaw))
    if (Number.isFinite(parsedMs) && parsedMs > Date.now() + 60_000) {
      return Math.round((parsedMs - Date.now()) / 1000)
    }
  }
  // Android AuthorizationClient does not always expose exact TTL; use conservative 55 min window
  return 3300
}

async function tryRestoreCapacitorAndroidToken() {
  try {
    await ensureCapacitorSocialLoginInitialized()
    const status = await SocialLogin.isLoggedIn({ provider: 'google' })
    if (!status?.isLoggedIn) return null
    const auth = await SocialLogin.getAuthorizationCode({ provider: 'google' })
    const token = extractSocialLoginAccessToken(auth)
    if (!token) return null
    const tokenInfo = setMemoryAccessToken(token, 3300)
    saveGoogleDriveMeta({ hasGranted: true })
    return tokenInfo
  } catch {
    return null
  }
}

async function tryRefreshCapacitorAndroidToken() {
  try {
    await ensureCapacitorSocialLoginInitialized()
    await SocialLogin.refresh({
      provider: 'google',
      options: {
        scopes: [GOOGLE_DRIVE_SCOPE],
      },
    })
    const auth = await SocialLogin.getAuthorizationCode({ provider: 'google' })
    const token = extractSocialLoginAccessToken(auth)
    if (!token) return null
    const tokenInfo = setMemoryAccessToken(token, 3300)
    saveGoogleDriveMeta({ hasGranted: true })
    return tokenInfo
  } catch {
    return null
  }
}

async function requestCapacitorAndroidGoogleDriveToken({
  forceRefresh = false,
  forceConsent = false,
} = {}) {
  await ensureCapacitorSocialLoginInitialized()
  const meta = loadGoogleDriveMeta()

  if (!forceConsent && !forceRefresh && meta.hasGranted) {
    const restored = await tryRestoreCapacitorAndroidToken()
    if (restored?.accessToken) {
      return restored
    }
    const refreshed = await tryRefreshCapacitorAndroidToken()
    if (refreshed?.accessToken) {
      return refreshed
    }
  }

  let response
  try {
    response = await SocialLogin.login({
      provider: 'google',
      options: {
        scopes: [GOOGLE_DRIVE_SCOPE],
        forceRefreshToken: Boolean(forceRefresh || forceConsent),
      },
    })
  } catch (err) {
    const msg = String(err?.message || err || 'Google sign-in failed on Android.')
    if (err?.code === 'USER_CANCELLED' || /cancel/i.test(msg)) {
      throw createAuthError('Google sign-in was cancelled.', 'USER_CANCELLED')
    }
    throw createAuthError(msg, err?.code || 'CAPACITOR_GOOGLE_AUTH_ERROR')
  }

  const token = extractSocialLoginAccessToken(response)
  if (!token) {
    throw createAuthError(
      'Google Sign-In did not return a Drive access token. Please allow Google Drive file access for Hongakure and try again.',
      'SCOPE_DENIED',
    )
  }

  const expiresIn = extractSocialLoginExpiresIn(response)
  const tokenInfo = setMemoryAccessToken(token, expiresIn)
  const profile = response?.result?.profile
  const metaPatch = { hasGranted: true }
  if (profile?.email) metaPatch.accountEmail = profile.email
  if (profile?.name) metaPatch.accountName = profile.name
  saveGoogleDriveMeta(metaPatch)

  refreshDriveUserProfile().catch(() => {
    /* Profile info is optional. */
  })

  return tokenInfo
}

// ---- Unified Multi-Platform Auth Entry Points ----

/**
 * Best-effort silent session restore on app startup (no UI/popups).
 * - Web: no-op (returns `false`) so existing browser GIS behavior stays untouched.
 * - Electron: checks `safeStorage` refresh token and silently obtains a fresh access token.
 * - Capacitor Android: restores any still-valid native Google token without prompting.
 */
export async function restoreGoogleDriveSession() {
  const platform = getGoogleDrivePlatform()
  if (platform === GOOGLE_DRIVE_PLATFORMS.WEB) {
    return false
  }
  if (isGoogleDriveTokenValid()) {
    return true
  }

  if (platform === GOOGLE_DRIVE_PLATFORMS.ELECTRON) {
    const bridge = getElectronGoogleAuthBridge()
    if (!bridge) return false
    try {
      const status = typeof bridge.getStatus === 'function' ? await bridge.getStatus() : null
      electronHasStoredRefreshToken = Boolean(status?.hasRefreshToken)
      if (!electronHasStoredRefreshToken) return false
      if (typeof navigator !== 'undefined' && !navigator.onLine) return false
      const refreshed = await trySilentRefreshElectronToken({ forceRefresh: false })
      return Boolean(refreshed?.accessToken)
    } catch {
      return false
    }
  }

  if (platform === GOOGLE_DRIVE_PLATFORMS.CAPACITOR_ANDROID) {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return false
    const meta = loadGoogleDriveMeta()
    if (!meta.hasGranted) return false
    const restored = await tryRestoreCapacitorAndroidToken()
    return Boolean(restored?.accessToken)
  }

  return false
}

/**
 * Request a Google Drive access token across Web, Electron, or Android Capacitor.
 * - Returns the cached in-memory token if still valid (unless `forceRefresh` or `forceConsent`).
 * - Web: calls `requestAccessToken` synchronously inside the click turn so browsers allow popups.
 * - Electron: uses `window.electronAPI.googleAuth` (silent `safeStorage` refresh or loopback PKCE).
 * - Android Capacitor: uses `@capgo/capacitor-social-login` requesting ONLY `drive.file`.
 */
export function requestGoogleDriveToken({
  forceRefresh = false,
  forceConsent = false,
  prompt = undefined,
} = {}) {
  if (!forceRefresh && !forceConsent && isGoogleDriveTokenValid()) {
    return Promise.resolve({
      accessToken: memoryAccessToken,
      expiresAt: memoryTokenExpiresAt,
      reused: true,
    })
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return Promise.reject(
      createAuthError('You are offline. Connect to the internet to sign in to Google Drive.', 'OFFLINE'),
    )
  }

  const platform = getGoogleDrivePlatform()

  if (platform === GOOGLE_DRIVE_PLATFORMS.ELECTRON) {
    return requestElectronGoogleDriveToken({
      forceRefresh,
      forceConsent: Boolean(forceConsent || prompt === 'consent'),
    })
  }

  if (platform === GOOGLE_DRIVE_PLATFORMS.CAPACITOR_ANDROID) {
    return requestCapacitorAndroidGoogleDriveToken({
      forceRefresh,
      forceConsent: Boolean(forceConsent || prompt === 'consent'),
    })
  }

  // Web: keep the existing Google Identity Services (GIS) flow untouched
  const client = ensureWebTokenClient()
  const meta = loadGoogleDriveMeta()

  // After the first grant, use prompt: '' so returning clicks avoid re-prompting unnecessarily.
  const resolvedPrompt =
    typeof prompt === 'string'
      ? prompt
      : forceConsent || !meta.hasGranted
        ? 'consent'
        : ''

  if (pendingTokenPromise) {
    pendingTokenPromise.reject(createAuthError('Superseded by a new sign-in request.', 'SUPERSEDED'))
    pendingTokenPromise = null
  }

  return new Promise((resolve, reject) => {
    pendingTokenPromise = { resolve, reject }
    const requestOptions = { prompt: resolvedPrompt }
    if (resolvedPrompt === '' && meta.accountEmail) {
      requestOptions.hint = meta.accountEmail
    }
    try {
      client.requestAccessToken(requestOptions)
    } catch (err) {
      pendingTokenPromise = null
      reject(createAuthError(err?.message || 'Could not start Google sign-in.', 'GSI_CALL_FAILED'))
    }
  })
}

async function revokeGoogleTokenBestEffort(token) {
  if (!token) return
  if (typeof navigator !== 'undefined' && !navigator.onLine) return
  try {
    await fetch(GOOGLE_REVOKE_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token }).toString(),
    })
  } catch {
    /* Revoke is best-effort. */
  }
}

export async function disconnectGoogleDrive({ revoke = false } = {}) {
  const token = memoryAccessToken
  const platform = getGoogleDrivePlatform()
  clearMemoryToken()

  if (platform === GOOGLE_DRIVE_PLATFORMS.ELECTRON) {
    electronHasStoredRefreshToken = false
    const bridge = getElectronGoogleAuthBridge()
    if (bridge && typeof bridge.signOut === 'function') {
      try {
        await bridge.signOut({ revoke, accessToken: token })
      } catch {
        /* Ignore native disconnect errors. */
      }
    }
  } else if (platform === GOOGLE_DRIVE_PLATFORMS.CAPACITOR_ANDROID) {
    if (revoke && token) {
      await revokeGoogleTokenBestEffort(token)
    }
    try {
      await ensureCapacitorSocialLoginInitialized()
      await SocialLogin.logout({ provider: 'google' })
    } catch {
      /* Ignore native logout errors. */
    }
  } else if (revoke && token && window.google?.accounts?.oauth2?.revoke) {
    await new Promise((resolve) => {
      try {
        window.google.accounts.oauth2.revoke(token, () => resolve())
      } catch {
        resolve()
      }
    })
  }

  if (revoke) {
    saveGoogleDriveMeta({
      hasGranted: false,
      accountEmail: '',
      accountName: '',
      rootFolderId: '',
      filesFolderId: '',
      dataFileId: '',
    })
  }
}

async function tryPlatformSilentRefresh({ forceRefresh = false } = {}) {
  const platform = getGoogleDrivePlatform()
  if (platform === GOOGLE_DRIVE_PLATFORMS.ELECTRON) {
    const refreshed = await trySilentRefreshElectronToken({ forceRefresh })
    return Boolean(refreshed?.accessToken)
  }
  return false
}

async function ensureValidTokenAsync({ forceRefresh = false } = {}) {
  if (!forceRefresh && isGoogleDriveTokenValid()) {
    return memoryAccessToken
  }
  if (await tryPlatformSilentRefresh({ forceRefresh })) {
    if (isGoogleDriveTokenValid()) {
      return memoryAccessToken
    }
  }
  clearMemoryToken()
  throw createAuthError(
    'Your Google Drive session expired. Click to reconnect and continue syncing.',
    'TOKEN_EXPIRED',
  )
}

async function ensureSessionReadyForSync() {
  if (isGoogleDriveTokenValid()) return true
  return tryPlatformSilentRefresh({ forceRefresh: false })
}

// ---- Low-level Google Drive REST API v3 helpers ----

function escapeDriveQueryValue(val) {
  return String(val || '')
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
}

function describeDriveEndpoint(url, method = 'GET') {
  const verb = String(method || 'GET').toUpperCase()
  try {
    const parsed = new URL(url)
    const uploadType = parsed.searchParams.get('uploadType')
    const alt = parsed.searchParams.get('alt')
    const queryHints = []
    if (uploadType) queryHints.push(`uploadType=${uploadType}`)
    if (alt) queryHints.push(`alt=${alt}`)
    const suffix = queryHints.length > 0 ? `?${queryHints.join('&')}` : ''
    return `${verb} ${parsed.pathname}${suffix}`
  } catch {
    return `${verb} ${String(url || '').slice(0, 80)}`
  }
}

function createNetworkFetchError(rawError, endpoint) {
  const offline = typeof navigator !== 'undefined' && !navigator.onLine
  const rawMsg = rawError?.message || String(rawError || 'Network request failed')
  const hint = offline
    ? 'You appear to be offline. Reconnect to the internet and try again.'
    : 'Could not reach Google Drive (check your internet connection, VPN, or browser privacy/ad-blocker blocking www.googleapis.com).'
  const err = new Error(`Network error on ${endpoint}: ${hint} (${rawMsg})`)
  err.code = offline ? 'OFFLINE' : 'NETWORK_ERROR'
  err.status = 0
  err.endpoint = endpoint
  err.rawMessage = rawMsg
  return err
}

export function formatGoogleDriveError(error) {
  if (!error) return 'Unknown Google Drive sync error.'
  const msg = String(error?.message || error)
  if (/^HTTP \d+ on |^Network error on /i.test(msg)) {
    return msg
  }
  const parts = []
  if (typeof error.status === 'number' && error.status > 0) {
    parts.push(`HTTP ${error.status}`)
  }
  if (error.endpoint) {
    parts.push(`on ${error.endpoint}`)
  }
  const prefix = parts.length > 0 ? `${parts.join(' ')}: ` : ''
  if (/^failed to fetch$/i.test(msg.trim())) {
    return `${prefix}Could not reach Google Drive. Check your internet connection or browser ad-blocker/privacy shield for www.googleapis.com.`
  }
  return `${prefix}${msg}`
}

async function parseDriveError(res) {
  const text = await res.text().catch(() => '')
  try {
    const json = text ? JSON.parse(text) : null
    const reason = json?.error?.errors?.[0]?.reason || ''
    const message =
      json?.error?.message ||
      json?.error_description ||
      json?.message ||
      `Google Drive request failed (HTTP ${res.status})`
    return reason && !message.toLowerCase().includes(reason.toLowerCase())
      ? `${message} [${reason}]`
      : message
  } catch {
    return text || `Google Drive request failed (HTTP ${res.status})`
  }
}

async function driveFetch(url, options = {}) {
  const { _retriedAfterRefresh = false, ...fetchOptions } = options
  const token = await ensureValidTokenAsync()
  const endpoint = describeDriveEndpoint(url, fetchOptions.method || 'GET')
  const headers = {
    Authorization: `Bearer ${token}`,
    ...(fetchOptions.headers || {}),
  }
  let res
  try {
    res = await fetch(url, { ...fetchOptions, headers })
  } catch (networkErr) {
    throw createNetworkFetchError(networkErr, endpoint)
  }
  if (res.status === 401) {
    if (!_retriedAfterRefresh) {
      const platform = getGoogleDrivePlatform()
      const refreshed =
        platform === GOOGLE_DRIVE_PLATFORMS.ELECTRON
          ? Boolean((await trySilentRefreshElectronToken({ forceRefresh: true }))?.accessToken)
          : platform === GOOGLE_DRIVE_PLATFORMS.CAPACITOR_ANDROID
            ? Boolean((await tryRefreshCapacitorAndroidToken())?.accessToken)
            : false
      if (refreshed) {
        return driveFetch(url, { ...fetchOptions, _retriedAfterRefresh: true })
      }
    }
    clearMemoryToken()
    const err = createAuthError(
      `HTTP 401 on ${endpoint}: Your Google Drive sign-in expired (about 1 hour limit). Click Sync Now to reconnect.`,
      'TOKEN_EXPIRED',
    )
    err.status = 401
    err.endpoint = endpoint
    throw err
  }
  if (!res.ok) {
    const msg = await parseDriveError(res)
    const err = new Error(`HTTP ${res.status} on ${endpoint}: ${msg}`)
    err.status = res.status
    err.endpoint = endpoint
    err.rawMessage = msg
    throw err
  }
  return res
}

async function driveJson(url, options = {}) {
  const res = await driveFetch(url, options)
  const text = await res.text()
  return text ? JSON.parse(text) : null
}

async function refreshDriveUserProfile() {
  const about = await driveJson(`${DRIVE_API_BASE}/about?fields=user(displayName,emailAddress)`)
  const user = about?.user
  if (user) {
    saveGoogleDriveMeta({
      accountEmail: user.emailAddress || '',
      accountName: user.displayName || '',
    })
  }
  return user || null
}

async function verifyDriveItemExists(fileId, expectedMime = null) {
  if (!fileId) return null
  try {
    const item = await driveJson(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?fields=id,name,mimeType,trashed,modifiedTime,size`,
    )
    if (!item || item.trashed) return null
    if (expectedMime && item.mimeType !== expectedMime) return null
    return item
  } catch (err) {
    if (err?.status === 404) return null
    throw err
  }
}

async function findDriveFolder(name, parentId) {
  const q = [
    `name = '${escapeDriveQueryValue(name)}'`,
    `mimeType = '${FOLDER_MIME}'`,
    `'${escapeDriveQueryValue(parentId)}' in parents`,
    'trashed = false',
  ].join(' and ')
  const res = await driveJson(
    `${DRIVE_API_BASE}/files?q=${encodeURIComponent(q)}&spaces=drive&orderBy=createdTime%20asc&pageSize=10&fields=files(id,name,modifiedTime)`,
  )
  return Array.isArray(res?.files) && res.files.length > 0 ? res.files[0] : null
}

async function createDriveFolder(name, parentId) {
  return driveJson(`${DRIVE_API_BASE}/files?fields=id,name,modifiedTime`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify({
      name,
      mimeType: FOLDER_MIME,
      parents: [parentId],
    }),
  })
}

/**
 * Finds or creates the visible `Hongakure/` folder in My Drive and its `files/` subfolder.
 */
export async function ensureHongakureFolders() {
  const meta = loadGoogleDriveMeta()

  let rootFolderId = meta.rootFolderId
  if (rootFolderId) {
    const valid = await verifyDriveItemExists(rootFolderId, FOLDER_MIME)
    if (!valid) rootFolderId = ''
  }
  if (!rootFolderId) {
    const existingRoot = await findDriveFolder(GOOGLE_DRIVE_FOLDER_NAME, 'root')
    const rootFolder = existingRoot || (await createDriveFolder(GOOGLE_DRIVE_FOLDER_NAME, 'root'))
    rootFolderId = rootFolder.id
  }

  let filesFolderId = meta.filesFolderId
  if (filesFolderId) {
    const valid = await verifyDriveItemExists(filesFolderId, FOLDER_MIME)
    if (!valid) filesFolderId = ''
  }
  if (!filesFolderId) {
    const existingFiles = await findDriveFolder(GOOGLE_DRIVE_FILES_SUBFOLDER, rootFolderId)
    const filesFolder =
      existingFiles || (await createDriveFolder(GOOGLE_DRIVE_FILES_SUBFOLDER, rootFolderId))
    filesFolderId = filesFolder.id
  }

  if (rootFolderId !== meta.rootFolderId || filesFolderId !== meta.filesFolderId) {
    saveGoogleDriveMeta({ rootFolderId, filesFolderId })
  }

  return { rootFolderId, filesFolderId }
}

async function findDataFileInFolder(rootFolderId) {
  const meta = loadGoogleDriveMeta()
  if (meta.dataFileId) {
    const existing = await verifyDriveItemExists(meta.dataFileId)
    if (existing && existing.name === GOOGLE_DRIVE_DATA_FILENAME) {
      return existing
    }
  }

  const q = [
    `name = '${escapeDriveQueryValue(GOOGLE_DRIVE_DATA_FILENAME)}'`,
    `'${escapeDriveQueryValue(rootFolderId)}' in parents`,
    'trashed = false',
  ].join(' and ')
  const res = await driveJson(
    `${DRIVE_API_BASE}/files?q=${encodeURIComponent(q)}&spaces=drive&orderBy=modifiedTime%20desc&pageSize=10&fields=files(id,name,modifiedTime,size,md5Checksum)`,
  )
  const found = Array.isArray(res?.files) && res.files.length > 0 ? res.files[0] : null
  if (found && found.id !== meta.dataFileId) {
    saveGoogleDriveMeta({ dataFileId: found.id })
  }
  return found
}

async function listDriveFilesInFolder(folderId) {
  const allFiles = []
  let pageToken = ''
  const q = `'${escapeDriveQueryValue(folderId)}' in parents and trashed = false`

  do {
    const params = new URLSearchParams({
      q,
      spaces: 'drive',
      pageSize: '1000',
      fields: 'nextPageToken,files(id,name,size,mimeType,modifiedTime,md5Checksum,appProperties)',
    })
    if (pageToken) params.set('pageToken', pageToken)
    const res = await driveJson(`${DRIVE_API_BASE}/files?${params.toString()}`)
    if (Array.isArray(res?.files)) {
      allFiles.push(...res.files)
    }
    pageToken = res?.nextPageToken || ''
  } while (pageToken)

  return allFiles
}

// ---- Multipart (<= 5 MB) & Resumable (> 5 MB) Drive uploads ----

function makeMultipartBoundary() {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`
  return `hongakure_${rand}`
}

async function uploadMultipart(bytes, { metadata, mimeType, existingFileId = '' }) {
  const fields = 'id,name,size,mimeType,modifiedTime,md5Checksum,appProperties'
  const url = existingFileId
    ? `${DRIVE_UPLOAD_BASE}/${encodeURIComponent(existingFileId)}?uploadType=multipart&fields=${fields}`
    : `${DRIVE_UPLOAD_BASE}?uploadType=multipart&fields=${fields}`

  const boundary = makeMultipartBoundary()
  const cleanMeta = { ...metadata }
  if (existingFileId) delete cleanMeta.parents

  const part1 =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(cleanMeta)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: ${mimeType}\r\n\r\n`
  const closing = `\r\n--${boundary}--`

  const body = new Blob([part1, bytes, closing], {
    type: `multipart/related; boundary=${boundary}`,
  })

  return driveJson(url, {
    method: existingFileId ? 'PATCH' : 'POST',
    headers: {
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  })
}

async function uploadResumable(
  bytes,
  { metadata, mimeType, existingFileId = '', onProgress = null, progressMeta = null },
) {
  const fields = 'id,name,size,mimeType,modifiedTime,md5Checksum,appProperties'
  const initUrl = existingFileId
    ? `${DRIVE_UPLOAD_BASE}/${encodeURIComponent(existingFileId)}?uploadType=resumable&fields=${fields}`
    : `${DRIVE_UPLOAD_BASE}?uploadType=resumable&fields=${fields}`

  const cleanMeta = { ...metadata }
  if (existingFileId) delete cleanMeta.parents

  // Step 1: Initiate resumable upload session
  const initRes = await driveFetch(initUrl, {
    method: existingFileId ? 'PATCH' : 'POST',
    headers: {
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Type': mimeType,
      'X-Upload-Content-Length': String(bytes.byteLength),
    },
    body: JSON.stringify(cleanMeta),
  })

  const sessionUrl = initRes.headers.get('Location')
  if (!sessionUrl) {
    throw new Error(
      'Google Drive did not return a resumable upload Location header for POST /upload/drive/v3/files?uploadType=resumable.',
    )
  }

  // Step 2: Upload in 4 MiB chunks (multiple of 256 KiB)
  const totalBytes = bytes.byteLength
  const chunkEndpoint = `PUT /upload/drive/v3/files?uploadType=resumable (${metadata.name || 'file'})`
  let offset = 0

  while (offset < totalBytes) {
    const end = Math.min(offset + RESUMABLE_CHUNK_SIZE, totalBytes)
    const chunk = bytes.subarray(offset, end)
    let attempt = 0
    let chunkDone = false

    let retriedChunkAuth = false

    while (!chunkDone) {
      attempt += 1
      const token = await ensureValidTokenAsync()
      let putRes
      try {
        putRes = await fetch(sessionUrl, {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': mimeType,
            'Content-Range': `bytes ${offset}-${end - 1}/${totalBytes}`,
          },
          body: chunk,
        })
      } catch (networkErr) {
        if (attempt < 3 && (typeof navigator === 'undefined' || navigator.onLine)) {
          await new Promise((r) => setTimeout(r, 600 * attempt))
          continue
        }
        throw createNetworkFetchError(networkErr, chunkEndpoint)
      }

      if (putRes.status === 401) {
        if (!retriedChunkAuth) {
          retriedChunkAuth = true
          const platform = getGoogleDrivePlatform()
          const refreshed =
            platform === GOOGLE_DRIVE_PLATFORMS.ELECTRON
              ? Boolean((await trySilentRefreshElectronToken({ forceRefresh: true }))?.accessToken)
              : platform === GOOGLE_DRIVE_PLATFORMS.CAPACITOR_ANDROID
                ? Boolean((await tryRefreshCapacitorAndroidToken())?.accessToken)
                : false
          if (refreshed) {
            attempt = Math.max(0, attempt - 1)
            continue
          }
        }
        clearMemoryToken()
        const err = createAuthError(
          `HTTP 401 on ${chunkEndpoint}: Your Google Drive sign-in expired during upload. Click Sync Now to reconnect and retry.`,
          'TOKEN_EXPIRED',
        )
        err.status = 401
        err.endpoint = chunkEndpoint
        throw err
      }

      if (putRes.status === 200 || putRes.status === 201) {
        if (typeof onProgress === 'function') {
          onProgress({
            stage: 'upload-chunk',
            ...(progressMeta || {}),
            fileName: metadata.name,
            loadedBytes: totalBytes,
            totalBytes,
          })
        }
        const text = await putRes.text()
        return text ? JSON.parse(text) : null
      }

      if (putRes.status === 308) {
        const rangeHeader = putRes.headers.get('Range')
        const match = rangeHeader ? rangeHeader.match(/bytes=0-(\d+)/i) : null
        offset = match ? Number(match[1]) + 1 : end
        if (typeof onProgress === 'function') {
          onProgress({
            stage: 'upload-chunk',
            ...(progressMeta || {}),
            fileName: metadata.name,
            loadedBytes: offset,
            totalBytes,
          })
        }
        chunkDone = true
        break
      }

      if (putRes.status >= 500 && attempt < 3) {
        await new Promise((r) => setTimeout(r, 600 * attempt))
        continue
      }

      const msg = await parseDriveError(putRes)
      const err = new Error(`HTTP ${putRes.status} on ${chunkEndpoint}: ${msg}`)
      err.status = putRes.status
      err.endpoint = chunkEndpoint
      err.rawMessage = msg
      throw err
    }
  }

  throw new Error(`Resumable upload ended without confirmation on ${chunkEndpoint}.`)
}

async function uploadDriveFile(
  bytes,
  { metadata, mimeType, existingFileId = '', onProgress = null, progressMeta = null },
) {
  const safeMime = mimeType || 'application/octet-stream'
  if (bytes.byteLength <= GOOGLE_DRIVE_MULTIPART_MAX_BYTES) {
    return uploadMultipart(bytes, { metadata, mimeType: safeMime, existingFileId })
  }
  return uploadResumable(bytes, {
    metadata,
    mimeType: safeMime,
    existingFileId,
    onProgress,
    progressMeta,
  })
}

/**
 * Upload an individual binary file into `Hongakure/files/` using multipart (<= 5 MB)
 * or resumable (> 5 MB) upload.
 */
export async function uploadBinaryToDriveFiles(
  input,
  { fileName = 'asset.bin', mimeType = 'application/octet-stream', hash = '', kind = 'asset', existingFileId = '', onProgress = null } = {},
) {
  const bytes =
    input instanceof Uint8Array
      ? input
      : input instanceof ArrayBuffer
        ? new Uint8Array(input)
        : input instanceof Blob
          ? new Uint8Array(await input.arrayBuffer())
          : encodeUtf8(String(input ?? ''))

  const finalHash = hash || (await sha256Hex(bytes))
  const { filesFolderId } = await ensureHongakureFolders()

  const uploaded = await uploadDriveFile(bytes, {
    metadata: {
      name: fileName,
      mimeType,
      parents: [filesFolderId],
      appProperties: {
        hongakureHash: finalHash,
        hongakureKind: kind,
      },
    },
    mimeType,
    existingFileId,
    onProgress,
  })

  await cachePutAsset(finalHash, {
    bytes,
    mimeType,
    driveFileId: uploaded.id,
    fileName: uploaded.name || fileName,
  })

  return {
    id: finalHash,
    hash: finalHash,
    driveFileId: uploaded.id,
    fileName: uploaded.name || fileName,
    size: Number(uploaded.size) || bytes.byteLength,
    mimeType,
    kind,
  }
}

export async function downloadDriveFileBytes(fileId) {
  const res = await driveFetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`, {
    method: 'GET',
  })
  const buf = await res.arrayBuffer()
  return new Uint8Array(buf)
}

// ---- Asset extraction & re-hydration (splits JSON metadata from binary files) ----

const MIME_TO_EXT = {
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
  'application/pdf': 'pdf',
  'application/epub+zip': 'epub',
  'application/json': 'json',
  'font/woff2': 'woff2',
  'application/font-woff2': 'woff2',
  'font/ttf': 'ttf',
  'font/truetype': 'ttf',
  'application/x-font-ttf': 'ttf',
  'font/otf': 'otf',
  'font/opentype': 'otf',
  'application/x-font-opentype': 'otf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'text/html': 'html',
  'text/markdown': 'md',
  'text/plain': 'txt',
}

const FORMAT_TO_FONT_META = {
  woff2: { ext: 'woff2', mime: 'font/woff2' },
  truetype: { ext: 'ttf', mime: 'font/ttf' },
  opentype: { ext: 'otf', mime: 'font/otf' },
}

function sanitizeFilenameSlug(raw, maxLen = 32) {
  return (
    String(raw || '')
      .toLowerCase()
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, maxLen) || ''
  )
}

function extFromFileName(name) {
  const match = String(name || '').toLowerCase().match(/\.([a-z0-9]{1,8})$/)
  return match ? match[1] : ''
}

function inferAssetMeta(rawMimeType, context = {}) {
  const lowerMime = String(rawMimeType || '').split(';')[0].trim().toLowerCase()
  const kind = context.kind || 'asset'

  if (kind === 'font' && context.fontFormat && FORMAT_TO_FONT_META[context.fontFormat]) {
    const f = FORMAT_TO_FONT_META[context.fontFormat]
    return { mimeType: lowerMime && lowerMime !== 'application/octet-stream' ? lowerMime : f.mime, ext: f.ext }
  }

  const extFromName = extFromFileName(context.fileName)
  const extFromMime = MIME_TO_EXT[lowerMime] || ''
  const ext = extFromName || extFromMime || 'bin'

  let mimeType = lowerMime || 'application/octet-stream'
  if (mimeType === 'application/octet-stream' && ext) {
    if (ext === 'pdf') mimeType = 'application/pdf'
    else if (ext === 'epub') mimeType = 'application/epub+zip'
    else if (ext === 'woff2') mimeType = 'font/woff2'
    else if (ext === 'ttf') mimeType = 'font/ttf'
    else if (ext === 'otf') mimeType = 'font/otf'
  }

  return { mimeType, ext }
}

function buildDriveAssetFilename(hash, kind, ext, labelHint = '') {
  const shortHash = hash.slice(0, 16)
  const slug = sanitizeFilenameSlug(labelHint, 28)
  const prefixMap = {
    'book-content': 'book',
    'book-image': 'book-img',
    'book-file': 'book-file',
    pdf: 'pdf',
    epub: 'epub',
    cover: 'cover',
    'paper-pattern': 'pattern',
    'notebook-image': 'notebook-img',
    'writing-file': 'writing',
    font: 'font',
    asset: 'asset',
  }
  const prefix = prefixMap[kind] || 'asset'
  return slug ? `${prefix}-${slug}-${shortHash}.${ext}` : `${prefix}-${shortHash}.${ext}`
}

function parseStandaloneDataUrl(value) {
  if (typeof value !== 'string' || !value.startsWith('data:')) return null
  const markerIdx = value.indexOf(';base64,')
  if (markerIdx === -1 || markerIdx > 160) return null
  const rawHeader = value.slice(5, markerIdx)
  const base64Body = value.slice(markerIdx + 8)
  if (!base64Body) return null
  const mimeType = rawHeader.split(';')[0].trim() || 'application/octet-stream'
  return { rawHeader, mimeType, base64Body }
}

async function registerExtractedAsset(assetsMap, bytes, { rawMimeType, dataUrlHeader = '', kind = 'asset', labelHint = '', fileName = '', fontFormat = '' }) {
  const hash = await sha256Hex(bytes)
  if (!assetsMap.has(hash)) {
    const { mimeType, ext } = inferAssetMeta(rawMimeType, { kind, fileName, fontFormat })
    const driveName = buildDriveAssetFilename(hash, kind, ext, labelHint || fileName)
    assetsMap.set(hash, {
      id: hash,
      hash,
      bytes,
      size: bytes.byteLength,
      mimeType,
      dataUrlHeader: dataUrlHeader || mimeType,
      fileName: driveName,
      kind,
    })
  }
  return assetsMap.get(hash)
}

/**
 * Extracts inline `data:<mime>;base64,...` strings embedded inside HTML (such as
 * anchored images in `entry.richHtml`) and replaces them with `hongakure-asset://<hash>`.
 */
async function extractInlineDataUrlsFromString(str, assetsMap, context) {
  if (typeof str !== 'string' || !str.includes('data:') || !str.includes(';base64,')) {
    return str
  }

  let out = ''
  let cursor = 0

  while (cursor < str.length) {
    const dataStart = str.indexOf('data:', cursor)
    if (dataStart === -1) {
      out += str.slice(cursor)
      break
    }

    const markerIdx = str.indexOf(';base64,', dataStart)
    if (markerIdx === -1 || markerIdx - dataStart > 160) {
      out += str.slice(cursor, dataStart + 5)
      cursor = dataStart + 5
      continue
    }

    const rawHeader = str.slice(dataStart + 5, markerIdx)
    if (/[\s"'<>()]/.test(rawHeader)) {
      out += str.slice(cursor, dataStart + 5)
      cursor = dataStart + 5
      continue
    }

    const payloadStart = markerIdx + 8
    let payloadEnd = payloadStart
    while (payloadEnd < str.length) {
      const ch = str.charCodeAt(payloadEnd)
      const isB64Char =
        (ch >= 65 && ch <= 90) || // A-Z
        (ch >= 97 && ch <= 122) || // a-z
        (ch >= 48 && ch <= 57) || // 0-9
        ch === 43 || // +
        ch === 47 || // /
        ch === 61 // =
      if (!isB64Char) break
      payloadEnd += 1
    }

    const base64Body = str.slice(payloadStart, payloadEnd)
    if (base64Body.length < 32) {
      out += str.slice(cursor, payloadEnd)
      cursor = payloadEnd
      continue
    }

    try {
      const bytes = base64ToBytes(base64Body)
      const mimeType = rawHeader.split(';')[0].trim() || 'application/octet-stream'
      const asset = await registerExtractedAsset(assetsMap, bytes, {
        rawMimeType: mimeType,
        dataUrlHeader: rawHeader || mimeType,
        kind: context.kind || 'notebook-image',
        labelHint: context.labelHint || '',
      })
      out += str.slice(cursor, dataStart)
      out += `${INLINE_ASSET_PREFIX}${asset.id}`
      cursor = payloadEnd
    } catch {
      out += str.slice(cursor, payloadEnd)
      cursor = payloadEnd
    }
  }

  return out
}

function classifyFieldContext(keyName, baseContext, parentObj) {
  const lower = String(keyName || '').toLowerCase()
  const next = { ...baseContext }

  if (lower === 'coverimage' || lower === 'thumbnail' || lower.includes('cover')) {
    next.kind = 'cover'
  } else if (lower === 'custompatternimage' || lower.includes('pattern')) {
    next.kind = 'paper-pattern'
  } else if (lower === 'pdfdata' || lower.includes('pdf')) {
    next.kind = 'pdf'
    if (parentObj?.fileName) next.fileName = parentObj.fileName
    if (parentObj?.title || parentObj?.fileName) {
      next.labelHint = parentObj.title || parentObj.fileName
    }
  } else if (lower === 'epubdata' || lower.includes('epub')) {
    next.kind = 'epub'
    if (parentObj?.fileName) next.fileName = parentObj.fileName
    if (parentObj?.title || parentObj?.fileName) {
      next.labelHint = parentObj.title || parentObj.fileName
    }
  } else if (baseContext.idbKey === 'pink-shelf-custom-fonts' && lower === 'dataurl') {
    next.kind = 'font'
    next.fileName = parentObj?.fileName || ''
    next.fontFormat = parentObj?.format || ''
    next.labelHint = parentObj?.label || parentObj?.fileName || ''
  } else if (baseContext.idbKey === 'pink-shelf-notebooks') {
    if (lower === 'richhtml' || lower === 'src' || lower === 'origsrc') {
      next.kind = 'notebook-image'
    } else if (lower === 'attachments' || lower === 'files' || lower === 'filedata' || lower === 'dataurl') {
      next.kind = 'writing-file'
    }
  } else if (baseContext.idbKey === 'pink-shelf-custom-books') {
    if (lower === 'src') next.kind = 'book-image'
    else if (lower === 'filedata' || lower === 'rawfile' || lower === 'blob') next.kind = 'book-file'
  }

  return next
}

async function extractValueForDrive(value, assetsMap, context = {}) {
  if (value === null || value === undefined) return value

  // Native Blob / File (e.g., raw PDFs, EPUBs, uploaded writing files stored in IDB)
  if (typeof Blob !== 'undefined' && value instanceof Blob) {
    const bytes = new Uint8Array(await value.arrayBuffer())
    const isFile = typeof File !== 'undefined' && value instanceof File
    const fileName = isFile ? value.name : context.fileName || ''
    let kind = context.kind || 'asset'
    if (value.type === 'application/pdf' || fileName.toLowerCase().endsWith('.pdf')) kind = 'pdf'
    else if (value.type === 'application/epub+zip' || fileName.toLowerCase().endsWith('.epub')) kind = 'epub'

    const asset = await registerExtractedAsset(assetsMap, bytes, {
      rawMimeType: value.type || 'application/octet-stream',
      kind,
      fileName,
      labelHint: fileName || context.labelHint || '',
    })
    return {
      __hongakureAssetRef: true,
      assetId: asset.id,
      encoding: isFile ? 'file' : 'blob',
      mimeType: asset.mimeType,
      ...(fileName ? { fileName } : {}),
    }
  }

  // Native ArrayBuffer
  if (value instanceof ArrayBuffer) {
    const bytes = new Uint8Array(value)
    const asset = await registerExtractedAsset(assetsMap, bytes, {
      rawMimeType: 'application/octet-stream',
      kind: context.kind || 'asset',
      fileName: context.fileName || '',
      labelHint: context.labelHint || '',
    })
    return {
      __hongakureAssetRef: true,
      assetId: asset.id,
      encoding: 'arraybuffer',
      mimeType: asset.mimeType,
    }
  }

  // Native Uint8Array / TypedArray
  if (ArrayBuffer.isView(value)) {
    const bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
    const asset = await registerExtractedAsset(assetsMap, bytes, {
      rawMimeType: 'application/octet-stream',
      kind: context.kind || 'asset',
      fileName: context.fileName || '',
      labelHint: context.labelHint || '',
    })
    return {
      __hongakureAssetRef: true,
      assetId: asset.id,
      encoding: 'uint8array',
      mimeType: asset.mimeType,
    }
  }

  // Strings: check for standalone base64 data URLs or inline data URLs inside richHtml
  if (typeof value === 'string') {
    const parsedDataUrl = parseStandaloneDataUrl(value)
    if (parsedDataUrl) {
      try {
        const bytes = base64ToBytes(parsedDataUrl.base64Body)
        let kind = context.kind || 'asset'
        if (parsedDataUrl.mimeType === 'application/pdf') kind = 'pdf'
        else if (parsedDataUrl.mimeType === 'application/epub+zip') kind = 'epub'
        const asset = await registerExtractedAsset(assetsMap, bytes, {
          rawMimeType: parsedDataUrl.mimeType,
          dataUrlHeader: parsedDataUrl.rawHeader,
          kind,
          fileName: context.fileName || '',
          fontFormat: context.fontFormat || '',
          labelHint: context.labelHint || '',
        })
        return {
          __hongakureAssetRef: true,
          assetId: asset.id,
          encoding: 'data-url',
          mimeType: asset.mimeType,
          dataUrlHeader: parsedDataUrl.rawHeader,
        }
      } catch {
        return value
      }
    }

    if (value.includes('data:') && value.includes(';base64,')) {
      return extractInlineDataUrlsFromString(value, assetsMap, context)
    }

    return value
  }

  if (Array.isArray(value)) {
    const out = []
    for (let i = 0; i < value.length; i += 1) {
      out.push(await extractValueForDrive(value[i], assetsMap, context))
    }
    return out
  }

  if (typeof value === 'object') {
    const out = {}
    for (const [k, v] of Object.entries(value)) {
      // Externalize each imported book's `chapters` payload into its own Drive file under `files/`
      // so `hongakure-data.json` stays tiny even with dozens of full EPUB/TXT books.
      if (
        context.idbKey === 'pink-shelf-custom-books' &&
        k === 'chapters' &&
        Array.isArray(v) &&
        v.length > 0
      ) {
        const cleanedChapters = await extractValueForDrive(v, assetsMap, {
          ...context,
          kind: 'book-image',
          labelHint: value.id || value.title || '',
        })
        const chaptersBytes = encodeUtf8(JSON.stringify(cleanedChapters))
        const asset = await registerExtractedAsset(assetsMap, chaptersBytes, {
          rawMimeType: 'application/json',
          kind: 'book-content',
          labelHint: value.id || value.title || 'book',
        })
        out[k] = {
          __hongakureAssetRef: true,
          assetId: asset.id,
          encoding: 'json',
          mimeType: 'application/json',
        }
        continue
      }

      const nextContext = classifyFieldContext(k, context, value)
      out[k] = await extractValueForDrive(v, assetsMap, nextContext)
    }
    return out
  }

  return value
}

async function collectLocalRawSnapshot() {
  const allIdb = await idbGetAll()
  const idbData = {}
  for (const [key, value] of Object.entries(allIdb)) {
    if (isSyncableKey(key)) {
      idbData[key] = value
    }
  }

  const localData = {}
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i)
    if (!isSyncableKey(key)) continue
    const raw = localStorage.getItem(key)
    if (raw === null) continue

    // If an unmigrated heavy key still sits in localStorage, fold it into idbData so its
    // binary assets are still cleanly split out into Drive `files/`.
    if (IDB_HEAVY_KEYS.includes(key)) {
      if (!(key in idbData)) {
        try {
          idbData[key] = JSON.parse(raw)
        } catch {
          localData[key] = raw
        }
      }
      continue
    }

    localData[key] = raw
  }

  return { localStorage: localData, idbData }
}

async function buildSplitLocalPayload() {
  const raw = await collectLocalRawSnapshot()
  const extractedAssets = new Map()

  const splitIdbData = {}
  for (const key of Object.keys(raw.idbData).sort()) {
    splitIdbData[key] = await extractValueForDrive(raw.idbData[key], extractedAssets, {
      idbKey: key,
      kind: key === 'pink-shelf-book-covers' ? 'cover' : 'asset',
    })
  }

  const splitLocalStorage = {}
  for (const key of Object.keys(raw.localStorage).sort()) {
    splitLocalStorage[key] = raw.localStorage[key]
  }

  const canonicalForHash = {
    localStorage: splitLocalStorage,
    idbData: splitIdbData,
    assetIds: Array.from(extractedAssets.keys()).sort(),
  }
  const fingerprint = await sha256Hex(encodeUtf8(stableJsonStringify(canonicalForHash)))

  return {
    raw,
    splitLocalStorage,
    splitIdbData,
    extractedAssets,
    fingerprint,
  }
}

async function computeNormalizedRemoteFingerprint(remoteDoc) {
  if (!remoteDoc || typeof remoteDoc !== 'object') return ''
  const canonicalForHash = {
    localStorage: remoteDoc.localStorage || remoteDoc.data || {},
    idbData: remoteDoc.idbData || {},
    assetIds: Object.keys(remoteDoc.assets || {}).sort(),
  }
  return sha256Hex(encodeUtf8(stableJsonStringify(canonicalForHash)))
}

function parseJsonSafe(str, fallback) {
  if (typeof str !== 'string') return fallback
  try {
    return JSON.parse(str)
  } catch {
    return fallback
  }
}

function summarizeData(doc) {
  const idb = doc?.idbData || {}
  const ls = doc?.localStorage || doc?.data || {}

  const customBooks = Array.isArray(idb['pink-shelf-custom-books'])
    ? idb['pink-shelf-custom-books'].length
    : 0
  const pdfs = Array.isArray(idb[PDF_LIBRARY_KEY]) ? idb[PDF_LIBRARY_KEY].length : 0
  const notebooks = Array.isArray(idb['pink-shelf-notebooks'])
    ? idb['pink-shelf-notebooks'].length
    : 0
  const notebookPages = Array.isArray(idb['pink-shelf-notebooks'])
    ? idb['pink-shelf-notebooks'].reduce(
        (sum, nb) => sum + (Array.isArray(nb?.entries) ? nb.entries.length : 0),
        0,
      )
    : 0
  const readingLists = Array.isArray(idb['pink-shelf-lists-v2'])
    ? idb['pink-shelf-lists-v2'].length
    : 0
  const customFonts = Array.isArray(idb['pink-shelf-custom-fonts'])
    ? idb['pink-shelf-custom-fonts'].length
    : 0
  const shelves = Array.isArray(parseJsonSafe(ls['pink-shelf-shelves'], []))
    ? parseJsonSafe(ls['pink-shelf-shelves'], []).length
    : 0
  const trackerMonths = Object.keys(parseJsonSafe(ls['pink-shelf-tracker'], {}) || {}).length
  const annotatedBooks = Object.keys(
    parseJsonSafe(ls['pink-shelf-reader-annotations'], {}) || {},
  ).length
  const studyData = idb[STUDY_STORAGE_KEY]
  const studyClasses = Array.isArray(studyData?.classes) ? studyData.classes.length : 0
  const studyExams = Array.isArray(studyData?.exams) ? studyData.exams.length : 0
  const studyItems = Array.isArray(studyData?.studyItems) ? studyData.studyItems.length : 0
  const studyTasks = Array.isArray(studyData?.checklist) ? studyData.checklist.length : 0
  const studyNotes = Array.isArray(studyData?.notes) ? studyData.notes.length : 0
  const studyBlocks = Array.isArray(studyData?.timetable) ? studyData.timetable.length : 0
  const assetCount = doc?.assets ? Object.keys(doc.assets).length : 0

  return {
    books: customBooks,
    pdfs,
    shelves,
    notebooks,
    notebookPages,
    readingLists,
    customFonts,
    trackerMonths,
    annotatedBooks,
    studyClasses,
    studyExams,
    studyItems,
    studyTasks,
    studyNotes,
    studyBlocks,
    assets: assetCount,
  }
}

function hasMeaningfulContent(summary) {
  return (
    summary.books > 0 ||
    summary.pdfs > 0 ||
    summary.shelves > 0 ||
    summary.notebooks > 0 ||
    summary.readingLists > 0 ||
    summary.customFonts > 0 ||
    summary.trackerMonths > 0 ||
    summary.annotatedBooks > 0 ||
    summary.studyClasses > 0 ||
    summary.studyExams > 0 ||
    summary.studyItems > 0 ||
    summary.studyTasks > 0 ||
    summary.studyNotes > 0 ||
    summary.studyBlocks > 0
  )
}

function collectReferencedAssetIds(value, out = new Set()) {
  if (!value) return out
  if (typeof value === 'string') {
    if (value.includes(INLINE_ASSET_PREFIX)) {
      const re = /hongakure-asset:\/\/([a-f0-9]{64})/g
      let match = re.exec(value)
      while (match) {
        out.add(match[1])
        match = re.exec(value)
      }
    }
    return out
  }
  if (Array.isArray(value)) {
    for (const item of value) collectReferencedAssetIds(item, out)
    return out
  }
  if (typeof value === 'object') {
    if (value.__hongakureAssetRef && typeof value.assetId === 'string') {
      out.add(value.assetId)
      return out
    }
    for (const v of Object.values(value)) {
      collectReferencedAssetIds(v, out)
    }
  }
  return out
}

async function resolveAssetBytes(
  assetId,
  manifestEntry,
  { driveFilesByHash, localAssetsByHash, stats, onProgress = null },
) {
  const expectedSize = Number(manifestEntry?.size) || 0

  // 1. Check persistent local device IndexedDB asset cache first
  const cached = await cacheGetAsset(assetId)
  if (cached && (!expectedSize || cached.bytes.byteLength === expectedSize)) {
    stats.reusedCachedAssets += 1
    return cached.bytes
  }

  // 2. Check if this device already holds the identical asset in current local app data
  if (localAssetsByHash?.has(assetId)) {
    const localAsset = localAssetsByHash.get(assetId)
    await cachePutAsset(assetId, {
      bytes: localAsset.bytes,
      mimeType: manifestEntry?.mimeType || localAsset.mimeType,
      driveFileId: manifestEntry?.driveFileId || '',
      fileName: manifestEntry?.fileName || localAsset.fileName,
    })
    stats.reusedCachedAssets += 1
    return localAsset.bytes
  }

  // 3. Download from Google Drive `files/` and cache locally
  let driveFileId = manifestEntry?.driveFileId || ''
  if (!driveFileId && driveFilesByHash) {
    driveFileId = driveFilesByHash.get(assetId)?.id || ''
  }
  if (!driveFileId) {
    throw new Error(`Missing Google Drive file reference for asset ${assetId.slice(0, 12)}.`)
  }

  stats.downloadIndex = (stats.downloadIndex || 0) + 1
  if (typeof onProgress === 'function') {
    onProgress({
      stage: 'downloading-asset',
      index: stats.downloadIndex,
      total: Math.max(stats.downloadTotal || 0, stats.downloadIndex),
      fileName: manifestEntry?.fileName || `file-${assetId.slice(0, 8)}`,
      size: expectedSize,
    })
  }

  const bytes = await downloadDriveFileBytes(driveFileId)
  await cachePutAsset(assetId, {
    bytes,
    mimeType: manifestEntry?.mimeType || 'application/octet-stream',
    driveFileId,
    fileName: manifestEntry?.fileName || '',
  })
  stats.downloadedAssets += 1
  return bytes
}

async function hydrateValueFromDrive(value, assetsManifest, resolverCtx, loadedBytesMemo) {
  if (value === null || value === undefined) return value

  if (typeof value === 'string') {
    if (!value.includes(INLINE_ASSET_PREFIX)) return value
    const re = /hongakure-asset:\/\/([a-f0-9]{64})/g
    const matches = [...value.matchAll(re)]
    if (matches.length === 0) return value

    let out = ''
    let cursor = 0
    for (const match of matches) {
      const assetId = match[1]
      const start = match.index
      out += value.slice(cursor, start)
      const manifestEntry = assetsManifest[assetId]
      let bytes = loadedBytesMemo.get(assetId)
      if (!bytes) {
        bytes = await resolveAssetBytes(assetId, manifestEntry, resolverCtx)
        loadedBytesMemo.set(assetId, bytes)
      }
      const header = manifestEntry?.dataUrlHeader || manifestEntry?.mimeType || 'application/octet-stream'
      out += `data:${header};base64,${bytesToBase64(bytes)}`
      cursor = start + match[0].length
    }
    out += value.slice(cursor)
    return out
  }

  if (Array.isArray(value)) {
    const out = []
    for (let i = 0; i < value.length; i += 1) {
      out.push(await hydrateValueFromDrive(value[i], assetsManifest, resolverCtx, loadedBytesMemo))
    }
    return out
  }

  if (typeof value === 'object') {
    if (value.__hongakureAssetRef && typeof value.assetId === 'string') {
      const assetId = value.assetId
      const manifestEntry = assetsManifest[assetId]
      let bytes = loadedBytesMemo.get(assetId)
      if (!bytes) {
        bytes = await resolveAssetBytes(assetId, manifestEntry, resolverCtx)
        loadedBytesMemo.set(assetId, bytes)
      }

      const mimeType = value.mimeType || manifestEntry?.mimeType || 'application/octet-stream'
      if (value.encoding === 'json') {
        const parsed = JSON.parse(decodeUtf8(bytes))
        return hydrateValueFromDrive(parsed, assetsManifest, resolverCtx, loadedBytesMemo)
      }
      if (value.encoding === 'data-url') {
        const header =
          value.dataUrlHeader !== undefined
            ? value.dataUrlHeader
            : manifestEntry?.dataUrlHeader || mimeType
        return `data:${header};base64,${bytesToBase64(bytes)}`
      }
      if (value.encoding === 'file' && typeof File !== 'undefined') {
        return new File([bytes], value.fileName || manifestEntry?.fileName || 'file', {
          type: mimeType,
        })
      }
      if (value.encoding === 'blob' && typeof Blob !== 'undefined') {
        return new Blob([bytes], { type: mimeType })
      }
      if (value.encoding === 'arraybuffer') {
        return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
      }
      if (value.encoding === 'uint8array') {
        return new Uint8Array(bytes)
      }
      return bytes
    }

    const out = {}
    for (const [k, v] of Object.entries(value)) {
      out[k] = await hydrateValueFromDrive(v, assetsManifest, resolverCtx, loadedBytesMemo)
    }
    return out
  }

  return value
}

async function applyHydratedSnapshotLocally({ localStorageData, idbData }) {
  applyingRemoteSnapshot = true
  try {
    // 1. Replace syncable localStorage keys
    const existingLocalKeys = []
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i)
      if (isSyncableKey(k)) existingLocalKeys.push(k)
    }
    for (const k of existingLocalKeys) {
      if (!(k in localStorageData)) {
        localStorage.removeItem(k)
      }
    }
    for (const [key, value] of Object.entries(localStorageData)) {
      if (!isSyncableKey(key) || typeof value !== 'string') continue
      if (IDB_HEAVY_KEYS.includes(key)) {
        try {
          await idbSet(key, JSON.parse(value))
          localStorage.removeItem(key)
        } catch {
          localStorage.setItem(key, value)
        }
      } else {
        localStorage.setItem(key, value)
      }
    }

    // 2. Write hydrated IndexedDB keys (and clear any heavy key or PDF/EPUB file removed remotely)
    const existingIdb = await idbGetAll()
    for (const existingKey of Object.keys(existingIdb)) {
      if (
        (existingKey.startsWith(PDF_FILE_KEY_PREFIX) ||
          existingKey.startsWith(EPUB_FILE_KEY_PREFIX)) &&
        !(existingKey in idbData)
      ) {
        await idbDelete(existingKey)
      }
    }
    for (const heavyKey of IDB_HEAVY_KEYS) {
      if (!(heavyKey in idbData)) {
        const emptyVal =
          heavyKey === 'pink-shelf-book-covers'
            ? {}
            : heavyKey === STUDY_STORAGE_KEY
              ? createEmptyStudyData()
              : []
        await idbSet(heavyKey, emptyVal)
      }
    }
    for (const [key, value] of Object.entries(idbData)) {
      if (!isSyncableKey(key)) continue
      await idbSet(key, value)
    }

    try {
      localStorage.setItem('pink-shelf-clean-slate-v1', 'done')
    } catch {
      /* Ignore storage restrictions. */
    }
  } finally {
    applyingRemoteSnapshot = false
  }
}

// ---- Conflict detection & main sync operations ----

function hasRemoteChangedSinceLastSync(remoteFile, meta) {
  if (!remoteFile) return false
  if (!meta.lastSyncedAt && !meta.lastRemoteModifiedTime) return true
  if (meta.lastRemoteModifiedTime && remoteFile.modifiedTime) {
    return remoteFile.modifiedTime !== meta.lastRemoteModifiedTime
  }
  const remoteMs = remoteFile.modifiedTime ? Date.parse(remoteFile.modifiedTime) : 0
  return remoteMs > meta.lastSyncedAt
}

function hasLocalChangedSinceLastSync(localSplit, meta) {
  const hasNeverSynced = !meta.lastSyncedAt && !meta.lastRemoteModifiedTime
  if (hasNeverSynced) {
    return hasMeaningfulContent(summarizeData(localSplit.raw))
  }
  if (meta.pendingPush) return true
  if (meta.lastLocalFingerprint && localSplit.fingerprint !== meta.lastLocalFingerprint) {
    return true
  }
  return false
}

async function fetchRemoteDataDocument(fileId) {
  const bytes = await downloadDriveFileBytes(fileId)
  const parsed = JSON.parse(decodeUtf8(bytes))
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Google Drive sync file is empty or unreadable.')
  }
  return parsed
}

function buildConflictObject({ reason, meta, remoteFile, localSplit, remoteDoc }) {
  const remoteModifiedMs = remoteFile?.modifiedTime ? Date.parse(remoteFile.modifiedTime) : 0
  return {
    reason,
    message:
      reason === 'both-have-data'
        ? 'Both this device and Google Drive already have Hongakure data. Choose which copy to keep.'
        : 'Both this device and Google Drive changed since your last sync. Choose which copy to keep.',
    lastSyncedAt: meta.lastSyncedAt || null,
    lastRemoteModifiedTime: meta.lastRemoteModifiedTime || null,
    remoteFileId: remoteFile?.id || '',
    remoteModifiedTime: remoteFile?.modifiedTime || '',
    remoteModifiedAt: remoteModifiedMs || null,
    localModifiedAt: meta.lastLocalModifiedAt || Date.now(),
    localSummary: {
      ...summarizeData(localSplit.raw),
      assets: localSplit.extractedAssets.size,
    },
    remoteSummary: summarizeData(remoteDoc),
  }
}

/**
 * Inspects Drive `hongakure-data.json` `modifiedTime` vs local state without modifying either side.
 */
export async function checkGoogleDriveSyncStatus() {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { status: 'offline' }
  }
  if (!(await ensureSessionReadyForSync())) {
    const meta = loadGoogleDriveMeta()
    return { status: 'auth-required', needsReconnect: true, hasGranted: meta.hasGranted }
  }

  const meta = loadGoogleDriveMeta()
  const { rootFolderId } = await ensureHongakureFolders()
  const remoteFile = await findDataFileInFolder(rootFolderId)
  const localSplit = await buildSplitLocalPayload()

  const localChanged = hasLocalChangedSinceLastSync(localSplit, meta)
  const remoteChanged = hasRemoteChangedSinceLastSync(remoteFile, meta)

  return {
    status:
      localChanged && remoteChanged
        ? 'conflict'
        : remoteChanged
          ? 'remote-newer'
          : localChanged || !remoteFile
            ? 'local-newer'
            : 'up-to-date',
    localChanged,
    remoteChanged,
    remoteExists: Boolean(remoteFile),
    remoteModifiedTime: remoteFile?.modifiedTime || '',
    lastSyncedAt: meta.lastSyncedAt,
    lastRemoteModifiedTime: meta.lastRemoteModifiedTime,
  }
}

/**
 * Pushes local Hongakure data to Google Drive:
 * - Always checks `modifiedTime` of `hongakure-data.json` before overwriting (unless `forceOverwrite: true`).
 * - Uploads only new/changed binary assets to `Hongakure/files/` (skipping unchanged hashes/sizes).
 * - Writes lightweight JSON + asset manifest to `Hongakure/hongakure-data.json`.
 */
export async function pushToGoogleDrive({ forceOverwrite = false, onProgress = null } = {}) {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    saveGoogleDriveMeta({ pendingPush: true })
    return { action: 'offline' }
  }
  if (!(await ensureSessionReadyForSync())) {
    const meta = loadGoogleDriveMeta()
    return { action: 'auth-required', needsReconnect: true, hasGranted: meta.hasGranted }
  }

  const meta = loadGoogleDriveMeta()
  const { rootFolderId, filesFolderId } = await ensureHongakureFolders()
  const remoteFile = await findDataFileInFolder(rootFolderId)
  const localSplit = await buildSplitLocalPayload()

  // Conflict guard BEFORE overwriting hongakure-data.json
  if (!forceOverwrite && remoteFile && hasRemoteChangedSinceLastSync(remoteFile, meta)) {
    const remoteDoc = await fetchRemoteDataDocument(remoteFile.id)
    const remoteFp = await computeNormalizedRemoteFingerprint(remoteDoc)
    if (remoteFp && remoteFp !== localSplit.fingerprint) {
      const reason = !meta.lastSyncedAt && !meta.lastRemoteModifiedTime ? 'both-have-data' : 'both-modified'
      return {
        action: 'conflict',
        conflict: buildConflictObject({
          reason,
          meta,
          remoteFile,
          localSplit,
          remoteDoc,
        }),
      }
    }
  }

  if (typeof onProgress === 'function') {
    onProgress({ stage: 'scanning-files', message: 'Checking existing files in Google Drive…' })
  }

  // Build lookup of files already present in `Hongakure/files/` by hash (and fallback by filename/id)
  const existingDriveFiles = await listDriveFilesInFolder(filesFolderId)
  const driveByHash = new Map()
  const driveById = new Map()
  for (const f of existingDriveFiles) {
    driveById.set(f.id, f)
    const h = f.appProperties?.hongakureHash
    if (h && !driveByHash.has(h)) {
      driveByHash.set(h, f)
    }
  }

  const nextAssetManifest = {}
  const nextAssetIndex = {}
  let uploadedAssets = 0
  let skippedAssets = 0

  // Partition into unchanged assets (reused on Drive) vs assets that actually need uploading
  const assetsList = Array.from(localSplit.extractedAssets.values())
  const assetsToUpload = []
  for (let i = 0; i < assetsList.length; i += 1) {
    const asset = assetsList[i]

    // Reuse existing Drive file if hash & byte size match an actual file in `files/`
    let match = driveByHash.get(asset.hash)
    if (!match) {
      const cachedEntry = meta.assetIndex?.[asset.hash]
      if (cachedEntry?.driveFileId && driveById.has(cachedEntry.driveFileId)) {
        match = driveById.get(cachedEntry.driveFileId)
      }
    }

    const matchSize = Number(match?.size) || 0
    if (match && (!matchSize || matchSize === asset.size)) {
      skippedAssets += 1
      nextAssetManifest[asset.id] = {
        id: asset.id,
        hash: asset.hash,
        driveFileId: match.id,
        fileName: match.name || asset.fileName,
        mimeType: asset.mimeType,
        dataUrlHeader: asset.dataUrlHeader,
        size: asset.size,
        kind: asset.kind,
      }
      nextAssetIndex[asset.id] = {
        driveFileId: match.id,
        fileName: match.name || asset.fileName,
        size: asset.size,
        mimeType: asset.mimeType,
        kind: asset.kind,
      }
      // Keep local device cache warm too
      await cachePutAsset(asset.id, {
        bytes: asset.bytes,
        mimeType: asset.mimeType,
        driveFileId: match.id,
        fileName: match.name || asset.fileName,
      })
    } else {
      assetsToUpload.push(asset)
    }
  }

  for (let i = 0; i < assetsToUpload.length; i += 1) {
    const asset = assetsToUpload[i]
    const progressMeta = { index: i + 1, total: assetsToUpload.length }

    if (typeof onProgress === 'function') {
      onProgress({
        stage: 'uploading-asset',
        index: i + 1,
        total: assetsToUpload.length,
        fileName: asset.fileName,
        size: asset.size,
      })
    }

    const uploaded = await uploadDriveFile(asset.bytes, {
      metadata: {
        name: asset.fileName,
        mimeType: asset.mimeType,
        parents: [filesFolderId],
        appProperties: {
          hongakureHash: asset.hash,
          hongakureKind: asset.kind,
        },
      },
      mimeType: asset.mimeType,
      onProgress,
      progressMeta,
    })

    uploadedAssets += 1
    nextAssetManifest[asset.id] = {
      id: asset.id,
      hash: asset.hash,
      driveFileId: uploaded.id,
      fileName: uploaded.name || asset.fileName,
      mimeType: asset.mimeType,
      dataUrlHeader: asset.dataUrlHeader,
      size: asset.size,
      kind: asset.kind,
    }
    nextAssetIndex[asset.id] = {
      driveFileId: uploaded.id,
      fileName: uploaded.name || asset.fileName,
      size: asset.size,
      mimeType: asset.mimeType,
      kind: asset.kind,
    }

    await cachePutAsset(asset.id, {
      bytes: asset.bytes,
      mimeType: asset.mimeType,
      driveFileId: uploaded.id,
      fileName: uploaded.name || asset.fileName,
    })
  }

  // Final conflict safety check right before overwriting `hongakure-data.json`
  let targetDataFileId = remoteFile?.id || ''
  if (!forceOverwrite && targetDataFileId) {
    const latestRemote = await verifyDriveItemExists(targetDataFileId)
    if (
      latestRemote &&
      remoteFile?.modifiedTime &&
      latestRemote.modifiedTime !== remoteFile.modifiedTime
    ) {
      const remoteDoc = await fetchRemoteDataDocument(latestRemote.id)
      return {
        action: 'conflict',
        conflict: buildConflictObject({
          reason: 'both-modified',
          meta,
          remoteFile: latestRemote,
          localSplit,
          remoteDoc,
        }),
      }
    }
  }

  const dataPayload = {
    app: 'hidden-book-village',
    schemaVersion: SCHEMA_VERSION,
    updatedAt: new Date().toISOString(),
    deviceId: getDeviceId(),
    localStorage: localSplit.splitLocalStorage,
    idbData: localSplit.splitIdbData,
    assets: nextAssetManifest,
  }

  const dataBytes = encodeUtf8(JSON.stringify(dataPayload))

  if (typeof onProgress === 'function') {
    onProgress({
      stage: 'uploading-data',
      fileName: GOOGLE_DRIVE_DATA_FILENAME,
      size: dataBytes.byteLength,
    })
  }

  const savedDataFile = await uploadDriveFile(dataBytes, {
    metadata: {
      name: GOOGLE_DRIVE_DATA_FILENAME,
      mimeType: 'application/json',
      parents: [rootFolderId],
    },
    mimeType: 'application/json',
    existingFileId: targetDataFileId,
    onProgress,
  })

  const syncedAt = savedDataFile?.modifiedTime ? Date.parse(savedDataFile.modifiedTime) : Date.now()
  saveGoogleDriveMeta({
    rootFolderId,
    filesFolderId,
    dataFileId: savedDataFile.id,
    lastSyncedAt: syncedAt,
    lastRemoteModifiedTime: savedDataFile.modifiedTime || '',
    lastLocalFingerprint: localSplit.fingerprint,
    pendingPush: false,
    assetIndex: nextAssetIndex,
  })

  return {
    action: 'pushed',
    syncedAt,
    modifiedTime: savedDataFile.modifiedTime || '',
    dataFileId: savedDataFile.id,
    uploadedAssets,
    skippedAssets,
  }
}

/**
 * Pulls `Hongakure/hongakure-data.json` and any missing/changed binary assets from
 * `Hongakure/files/`, caches downloaded assets locally on the device, and applies
 * the restored snapshot to localStorage + IndexedDB.
 */
export async function pullFromGoogleDrive({ onProgress = null, preloadedRemote = null } = {}) {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { action: 'offline' }
  }
  if (!(await ensureSessionReadyForSync())) {
    const meta = loadGoogleDriveMeta()
    return { action: 'auth-required', needsReconnect: true, hasGranted: meta.hasGranted }
  }

  const { rootFolderId, filesFolderId } = await ensureHongakureFolders()
  const remoteFile = preloadedRemote?.remoteFile || (await findDataFileInFolder(rootFolderId))
  if (!remoteFile) {
    return { action: 'empty-remote' }
  }

  if (typeof onProgress === 'function') {
    onProgress({ stage: 'downloading-data', fileName: GOOGLE_DRIVE_DATA_FILENAME })
  }

  const remoteDoc = preloadedRemote?.remoteDoc || (await fetchRemoteDataDocument(remoteFile.id))
  const assetsManifest =
    remoteDoc.assets && typeof remoteDoc.assets === 'object' ? remoteDoc.assets : {}

  // Pre-seed from any identical local assets so we don't re-download files already on this device
  const localSplit = preloadedRemote?.localSplit || (await buildSplitLocalPayload())

  // Only list Drive `files/` if any asset manifest entry (including nested book assets) is missing a driveFileId
  const referencedIds = collectReferencedAssetIds(remoteDoc.idbData)
  collectReferencedAssetIds(remoteDoc.localStorage || remoteDoc.data, referencedIds)
  for (const manifestId of Object.keys(assetsManifest)) {
    referencedIds.add(manifestId)
  }

  let driveFilesByHash = null
  for (const id of referencedIds) {
    if (!assetsManifest[id]?.driveFileId) {
      const files = await listDriveFilesInFolder(filesFolderId)
      driveFilesByHash = new Map()
      for (const f of files) {
        const h = f.appProperties?.hongakureHash
        if (h && !driveFilesByHash.has(h)) driveFilesByHash.set(h, f)
      }
      break
    }
  }

  // Count assets that actually need downloading from Drive so progress shows "file X of Y"
  let downloadTotal = 0
  for (const id of referencedIds) {
    if (localSplit.extractedAssets.has(id)) continue
    const expectedSize = Number(assetsManifest[id]?.size) || 0
    const cached = await cacheGetAsset(id)
    if (cached && (!expectedSize || cached.bytes.byteLength === expectedSize)) continue
    downloadTotal += 1
  }

  const stats = {
    downloadedAssets: 0,
    reusedCachedAssets: 0,
    downloadIndex: 0,
    downloadTotal,
  }
  const resolverCtx = {
    driveFilesByHash,
    localAssetsByHash: localSplit.extractedAssets,
    stats,
    onProgress,
  }
  const loadedBytesMemo = new Map()

  if (typeof onProgress === 'function' && downloadTotal > 0) {
    onProgress({
      stage: 'downloading-assets',
      total: downloadTotal,
      message: `Downloading ${downloadTotal} ${downloadTotal === 1 ? 'file' : 'files'} from Google Drive…`,
    })
  }

  const remoteIdb = remoteDoc.idbData && typeof remoteDoc.idbData === 'object' ? remoteDoc.idbData : {}
  const remoteLocal =
    remoteDoc.localStorage && typeof remoteDoc.localStorage === 'object'
      ? remoteDoc.localStorage
      : remoteDoc.data && typeof remoteDoc.data === 'object'
        ? remoteDoc.data
        : {}

  const hydratedIdbData = await hydrateValueFromDrive(
    remoteIdb,
    assetsManifest,
    resolverCtx,
    loadedBytesMemo,
  )
  const hydratedLocalData = await hydrateValueFromDrive(
    remoteLocal,
    assetsManifest,
    resolverCtx,
    loadedBytesMemo,
  )

  if (typeof onProgress === 'function') {
    onProgress({ stage: 'applying', message: 'Applying synced data to this device…' })
  }

  await applyHydratedSnapshotLocally({
    localStorageData: hydratedLocalData,
    idbData: hydratedIdbData,
  })

  const nextAssetIndex = {}
  for (const [id, entry] of Object.entries(assetsManifest)) {
    if (entry?.driveFileId) {
      nextAssetIndex[id] = {
        driveFileId: entry.driveFileId,
        fileName: entry.fileName || '',
        size: Number(entry.size) || 0,
        mimeType: entry.mimeType || 'application/octet-stream',
        kind: entry.kind || 'asset',
      }
    }
  }

  const freshLocal = await buildSplitLocalPayload()
  const syncedAt = remoteFile.modifiedTime ? Date.parse(remoteFile.modifiedTime) : Date.now()
  saveGoogleDriveMeta({
    rootFolderId,
    filesFolderId,
    dataFileId: remoteFile.id,
    lastSyncedAt: syncedAt,
    lastRemoteModifiedTime: remoteFile.modifiedTime || '',
    lastLocalFingerprint: freshLocal.fingerprint,
    pendingPush: false,
    assetIndex: nextAssetIndex,
  })

  return {
    action: 'pulled',
    syncedAt,
    modifiedTime: remoteFile.modifiedTime || '',
    downloadedAssets: stats.downloadedAssets,
    reusedCachedAssets: stats.reusedCachedAssets,
  }
}

/**
 * Smart bidirectional sync between this device and Google Drive.
 *
 * Options:
 * - `resolution`: `'use-local'` (keep this device & overwrite Drive) or
 *                 `'use-remote'` (keep Google Drive & replace this device).
 * - `forcePush`: shorthand for `resolution: 'use-local'`.
 * - `forcePull`: shorthand for `resolution: 'use-remote'`.
 * - `onProgress`: optional callback receiving sync/upload progress objects.
 *
 * Returns one of:
 * - `{ action: 'offline' }`
 * - `{ action: 'auth-required', needsReconnect: true, hasGranted }`
 * - `{ action: 'conflict', conflict: { reason, message, lastSyncedAt, remoteModifiedTime, localSummary, remoteSummary, ... } }`
 * - `{ action: 'pulled', syncedAt, modifiedTime, downloadedAssets, reusedCachedAssets }`
 * - `{ action: 'pushed', syncedAt, modifiedTime, dataFileId, uploadedAssets, skippedAssets }`
 * - `{ action: 'up-to-date', syncedAt, modifiedTime }`
 */
export async function syncWithGoogleDrive({
  resolution = null,
  forcePush = false,
  forcePull = false,
  onProgress = null,
} = {}) {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    saveGoogleDriveMeta({ pendingPush: true })
    return { action: 'offline' }
  }

  if (!(await ensureSessionReadyForSync())) {
    const meta = loadGoogleDriveMeta()
    return { action: 'auth-required', needsReconnect: true, hasGranted: meta.hasGranted }
  }

  const chosen = resolution || (forcePush ? 'use-local' : forcePull ? 'use-remote' : null)
  if (chosen === 'use-local') {
    return pushToGoogleDrive({ forceOverwrite: true, onProgress })
  }
  if (chosen === 'use-remote') {
    return pullFromGoogleDrive({ onProgress })
  }

  const meta = loadGoogleDriveMeta()
  const { rootFolderId } = await ensureHongakureFolders()
  const remoteFile = await findDataFileInFolder(rootFolderId)
  const localSplit = await buildSplitLocalPayload()

  const localChanged = hasLocalChangedSinceLastSync(localSplit, meta)
  const remoteChanged = hasRemoteChangedSinceLastSync(remoteFile, meta)

  // Both local and Drive changed since last sync -> check if content truly differs & report conflict
  if (remoteFile && localChanged && remoteChanged) {
    const remoteDoc = await fetchRemoteDataDocument(remoteFile.id)
    const remoteFp = await computeNormalizedRemoteFingerprint(remoteDoc)

    if (remoteFp && remoteFp === localSplit.fingerprint) {
      const syncedAt = remoteFile.modifiedTime ? Date.parse(remoteFile.modifiedTime) : Date.now()
      saveGoogleDriveMeta({
        dataFileId: remoteFile.id,
        lastSyncedAt: syncedAt,
        lastRemoteModifiedTime: remoteFile.modifiedTime || '',
        lastLocalFingerprint: localSplit.fingerprint,
        pendingPush: false,
      })
      return {
        action: 'up-to-date',
        syncedAt,
        modifiedTime: remoteFile.modifiedTime || '',
      }
    }

    const reason = !meta.lastSyncedAt && !meta.lastRemoteModifiedTime ? 'both-have-data' : 'both-modified'
    return {
      action: 'conflict',
      conflict: buildConflictObject({
        reason,
        meta,
        remoteFile,
        localSplit,
        remoteDoc,
      }),
    }
  }

  // Only Drive changed -> pull updates to this device
  if (remoteFile && remoteChanged && !localChanged) {
    return pullFromGoogleDrive({
      onProgress,
      preloadedRemote: { remoteFile, localSplit },
    })
  }

  // No remote file yet, or only local changed -> push to Drive
  if (!remoteFile || localChanged) {
    return pushToGoogleDrive({ forceOverwrite: false, onProgress })
  }

  // Already in sync
  return {
    action: 'up-to-date',
    syncedAt: meta.lastSyncedAt || (remoteFile?.modifiedTime ? Date.parse(remoteFile.modifiedTime) : 0),
    modifiedTime: remoteFile?.modifiedTime || meta.lastRemoteModifiedTime || '',
  }
}
