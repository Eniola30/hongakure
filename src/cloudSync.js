/**
 * Zero-dependency offline-first cloud sync engine powered by Supabase REST + Auth APIs.
 * - Saves locally first (IndexedDB + localStorage) so the app works 100% offline.
 * - Automatically pushes edits when online and pulls newer remote changes across devices.
 */

import { IDB_HEAVY_KEYS, idbGetAll, idbSet } from './storage.js'

const CONFIG_KEY = 'pink-sync-config'
const SESSION_KEY = 'pink-sync-session'
const META_KEY = 'pink-sync-meta'
const TABLE_NAME = 'village_sync'

function isSyncableLocalKey(key) {
  if (!key) return false
  if (key === 'pink-shelf-clean-slate-v1') return false
  return (
    key.startsWith('pink-shelf-') ||
    key.startsWith('pink-reader-') ||
    key.startsWith('pink-lists-')
  )
}

function normalizeSupabaseUrl(raw) {
  const trimmed = (raw || '').trim()
  if (!trimmed) return ''
  // Auto-convert dashboard URLs like https://supabase.com/dashboard/project/<ref>/...
  const dashMatch = trimmed.match(/supabase\.com\/dashboard\/project\/([a-z0-9]+)/i)
  if (dashMatch) {
    return `https://${dashMatch[1]}.supabase.co`
  }
  try {
    const parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`)
    return parsed.origin
  } catch {
    return trimmed.replace(/\/+(rest|auth)\/v1.*$/i, '').replace(/\/+$/, '')
  }
}

export function getEnvSupabaseConfig() {
  const url = normalizeSupabaseUrl(import.meta.env.VITE_SUPABASE_URL)
  const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim()
  return { url, anonKey, fromEnv: Boolean(url && anonKey) }
}

export function loadSupabaseConfig() {
  const env = getEnvSupabaseConfig()
  if (env.fromEnv) return env
  try {
    const raw = localStorage.getItem(CONFIG_KEY)
    const parsed = raw ? JSON.parse(raw) : {}
    const url = normalizeSupabaseUrl(parsed?.url)
    const anonKey = (parsed?.anonKey || '').trim()
    return { url, anonKey, fromEnv: false }
  } catch {
    return { url: '', anonKey: '', fromEnv: false }
  }
}

export function saveSupabaseConfig(url, anonKey) {
  const cleanUrl = normalizeSupabaseUrl(url)
  const cleanKey = (anonKey || '').trim()
  try {
    if (cleanUrl && cleanKey) {
      localStorage.setItem(CONFIG_KEY, JSON.stringify({ url: cleanUrl, anonKey: cleanKey }))
    } else {
      localStorage.removeItem(CONFIG_KEY)
    }
  } catch {
    /* Ignore storage restrictions. */
  }
  return { url: cleanUrl, anonKey: cleanKey, fromEnv: false }
}

export function isCloudConfigured() {
  const cfg = loadSupabaseConfig()
  return Boolean(cfg.url && cfg.anonKey)
}

export function loadSyncSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    const parsed = raw ? JSON.parse(raw) : null
    if (parsed?.access_token && parsed?.user?.id) return parsed
  } catch {
    /* Ignore invalid session. */
  }
  return null
}

function saveSyncSession(session) {
  try {
    if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session))
    else localStorage.removeItem(SESSION_KEY)
  } catch {
    /* Ignore storage restrictions. */
  }
}

export function loadSyncMeta() {
  try {
    const raw = localStorage.getItem(META_KEY)
    const parsed = raw ? JSON.parse(raw) : {}
    return {
      lastSyncedAt: Number(parsed?.lastSyncedAt) || 0,
      lastFingerprint: typeof parsed?.lastFingerprint === 'string' ? parsed.lastFingerprint : '',
      pendingPush: Boolean(parsed?.pendingPush),
    }
  } catch {
    return { lastSyncedAt: 0, lastFingerprint: '', pendingPush: false }
  }
}

function saveSyncMeta(patch) {
  const next = { ...loadSyncMeta(), ...patch }
  try {
    localStorage.setItem(META_KEY, JSON.stringify(next))
  } catch {
    /* Ignore storage restrictions. */
  }
  return next
}

function readSyncableLocalData() {
  const data = {}
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i)
    if (isSyncableLocalKey(key)) {
      data[key] = localStorage.getItem(key)
    }
  }
  return data
}

export async function collectCloudSnapshot() {
  const idbData = await idbGetAll()
  const data = readSyncableLocalData()
  return {
    app: 'hidden-book-village',
    version: 2,
    data,
    idbData,
  }
}

function simpleHash(str) {
  let h = 2166136261
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return (h >>> 0).toString(36)
}

export async function computeLocalFingerprint() {
  const snap = await collectCloudSnapshot()
  return simpleHash(JSON.stringify(snap))
}

async function applyCloudSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== 'object') return false
  if (snapshot.data && typeof snapshot.data === 'object') {
    // Clear old syncable local keys before applying remote snapshot
    const existing = []
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i)
      if (isSyncableLocalKey(k)) existing.push(k)
    }
    existing.forEach((k) => {
      if (!(k in snapshot.data)) localStorage.removeItem(k)
    })

    for (const [key, value] of Object.entries(snapshot.data)) {
      if (!isSyncableLocalKey(key) || typeof value !== 'string') continue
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
  }

  if (snapshot.idbData && typeof snapshot.idbData === 'object') {
    for (const [key, value] of Object.entries(snapshot.idbData)) {
      if (isSyncableLocalKey(key)) {
        await idbSet(key, value)
      }
    }
  }

  try {
    localStorage.setItem('pink-shelf-clean-slate-v1', 'done')
  } catch {
    /* Ignore. */
  }
  return true
}

async function supabaseFetch(path, options = {}) {
  const cfg = loadSupabaseConfig()
  if (!cfg.url || !cfg.anonKey) {
    throw new Error('Supabase URL and key are not configured yet.')
  }
  const headers = {
    apikey: cfg.anonKey,
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  }
  const res = await fetch(`${cfg.url}${path}`, { ...options, headers })
  const text = await res.text()
  let json = null
  try {
    json = text ? JSON.parse(text) : null
  } catch {
    json = null
  }
  if (!res.ok) {
    const msg =
      json?.error_description ||
      json?.msg ||
      json?.message ||
      json?.hint ||
      `Request failed (${res.status})`
    throw new Error(msg)
  }
  return json
}

async function ensureFreshSession() {
  const session = loadSyncSession()
  if (!session) return null
  const nowSec = Math.floor(Date.now() / 1000)
  if (session.expires_at && session.expires_at - nowSec > 60) {
    return session
  }
  if (!session.refresh_token) return session
  try {
    const refreshed = await supabaseFetch('/auth/v1/token?grant_type=refresh_token', {
      method: 'POST',
      body: JSON.stringify({ refresh_token: session.refresh_token }),
    })
    const next = {
      access_token: refreshed.access_token,
      refresh_token: refreshed.refresh_token,
      expires_at: refreshed.expires_at ?? nowSec + (refreshed.expires_in || 3600),
      user: { id: refreshed.user.id, email: refreshed.user.email },
    }
    saveSyncSession(next)
    return next
  } catch {
    return session
  }
}

export async function cloudSignUp(email, password) {
  const res = await supabaseFetch('/auth/v1/signup', {
    method: 'POST',
    body: JSON.stringify({ email: email.trim(), password }),
  })
  if (res?.access_token && res?.user?.id) {
    const session = {
      access_token: res.access_token,
      refresh_token: res.refresh_token,
      expires_at: res.expires_at ?? Math.floor(Date.now() / 1000) + (res.expires_in || 3600),
      user: { id: res.user.id, email: res.user.email },
    }
    saveSyncSession(session)
    return { session, needsConfirmation: false }
  }
  return { session: null, needsConfirmation: true }
}

export async function cloudSignIn(email, password) {
  const res = await supabaseFetch('/auth/v1/token?grant_type=password', {
    method: 'POST',
    body: JSON.stringify({ email: email.trim(), password }),
  })
  const session = {
    access_token: res.access_token,
    refresh_token: res.refresh_token,
    expires_at: res.expires_at ?? Math.floor(Date.now() / 1000) + (res.expires_in || 3600),
    user: { id: res.user.id, email: res.user.email },
  }
  saveSyncSession(session)
  return session
}

export async function cloudSignOut() {
  const session = loadSyncSession()
  saveSyncSession(null)
  if (session?.access_token && navigator.onLine && isCloudConfigured()) {
    try {
      await supabaseFetch('/auth/v1/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.access_token}` },
      })
    } catch {
      /* Local sign-out already succeeded. */
    }
  }
}

async function pushRemote(session, snapshot, timestamp) {
  await supabaseFetch(`/rest/v1/${TABLE_NAME}?on_conflict=user_id`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${session.access_token}`,
      Prefer: 'resolution=merge-duplicates,return=minimal',
    },
    body: JSON.stringify({
      user_id: session.user.id,
      payload: snapshot,
      updated_at: new Date(timestamp).toISOString(),
    }),
  })
}

async function fetchRemote(session) {
  const rows = await supabaseFetch(
    `/rest/v1/${TABLE_NAME}?user_id=eq.${encodeURIComponent(session.user.id)}&select=payload,updated_at&limit=1`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${session.access_token}`,
      },
    },
  )
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null
}

/**
 * Bidirectional smart sync:
 * - If offline, marks pendingPush so changes upload automatically when back online.
 * - Compares remote updated_at vs local changes & lastSyncedAt:
 *   - Remote newer & local unchanged -> pulls remote snapshot (returns { action: 'pulled' }).
 *   - Local changed or no remote record yet -> pushes local snapshot (returns { action: 'pushed' }).
 *   - Already in sync -> returns { action: 'up-to-date' }.
 */
export async function runCloudSync({ forcePush = false } = {}) {
  const session = await ensureFreshSession()
  if (!session) return { action: 'signed-out' }
  if (!navigator.onLine) {
    saveSyncMeta({ pendingPush: true })
    return { action: 'offline' }
  }

  const meta = loadSyncMeta()
  const snapshot = await collectCloudSnapshot()
  const localFp = simpleHash(JSON.stringify(snapshot))
  const localDirty = forcePush || meta.pendingPush || (meta.lastFingerprint && localFp !== meta.lastFingerprint)

  const remote = await fetchRemote(session)
  const remoteTime = remote?.updated_at ? Date.parse(remote.updated_at) : 0

  if (remote?.payload && remoteTime > meta.lastSyncedAt && !localDirty) {
    await applyCloudSnapshot(remote.payload)
    const freshFp = await computeLocalFingerprint()
    saveSyncMeta({ lastSyncedAt: remoteTime, lastFingerprint: freshFp, pendingPush: false })
    return { action: 'pulled', syncedAt: remoteTime }
  }

  if (!remote || localDirty || meta.lastSyncedAt === 0) {
    const now = Date.now()
    await pushRemote(session, snapshot, now)
    saveSyncMeta({ lastSyncedAt: now, lastFingerprint: localFp, pendingPush: false })
    return { action: 'pushed', syncedAt: now }
  }

  return { action: 'up-to-date', syncedAt: meta.lastSyncedAt }
}
