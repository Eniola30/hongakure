/**
 * Cross-platform self-hosted app updater for Hongakure.
 *
 * - Web: complete no-op.
 * - Electron (Windows): subscribes to `window.electronAPI.updater` (`electron-updater`
 *   checking private GitHub Releases for `Eniola30/hongakure`).
 * - Capacitor (Android): uses `@capgo/capacitor-updater` in free self-hosted manual
 *   mode (`autoUpdate: false`), calling `notifyAppReady()` immediately on launch and
 *   fetching `update-manifest.json` + `dist.zip` from private GitHub Releases via the
 *   GitHub Release Assets API (`asset.url` + `Authorization: Bearer <token>` +
 *   `Accept: application/octet-stream`).
 *
 * Uses static imports only (no dynamic import()).
 */

import { CapacitorHttp } from '@capacitor/core'
import { CapacitorUpdater } from '@capgo/capacitor-updater'
import { isCapacitorAndroid, isElectronApp } from './platform.js'

const GITHUB_LATEST_RELEASE_URL =
  'https://api.github.com/repos/Eniola30/hongakure/releases/latest'
const MANIFEST_ASSET_NAME = 'update-manifest.json'
const BUNDLE_ASSET_NAME = 'dist.zip'

const BUILD_APP_VERSION =
  typeof __HONGAKURE_VERSION__ === 'string' && __HONGAKURE_VERSION__
    ? __HONGAKURE_VERSION__
    : '0.1.0'

let notifiedReady = false
let androidCheckInFlight = null

function readGithubReadToken() {
  try {
    if (
      typeof import.meta !== 'undefined' &&
      import.meta.env &&
      typeof import.meta.env.VITE_GH_READ_TOKEN === 'string'
    ) {
      return import.meta.env.VITE_GH_READ_TOKEN.trim()
    }
  } catch {
    /* Ignore env read errors. */
  }
  return ''
}

export function normalizeSemver(raw) {
  return String(raw || '')
    .trim()
    .replace(/^v/i, '')
}

export function compareSemver(a, b) {
  const partsA = normalizeSemver(a)
    .split('-')[0]
    .split('.')
    .map((n) => Number.parseInt(n, 10) || 0)
  const partsB = normalizeSemver(b)
    .split('-')[0]
    .split('.')
    .map((n) => Number.parseInt(n, 10) || 0)
  const len = Math.max(partsA.length, partsB.length, 3)
  for (let i = 0; i < len; i += 1) {
    const va = partsA[i] || 0
    const vb = partsB[i] || 0
    if (va > vb) return 1
    if (va < vb) return -1
  }
  return 0
}

function getHeaderCaseInsensitive(headers, targetName) {
  if (!headers || typeof headers !== 'object') return ''
  const lowerTarget = String(targetName || '').toLowerCase()
  for (const [key, value] of Object.entries(headers)) {
    if (String(key).toLowerCase() === lowerTarget && typeof value === 'string') {
      return value.trim()
    }
  }
  return ''
}

function parseJsonBody(data) {
  if (data && typeof data === 'object') return data
  if (typeof data === 'string' && data.trim()) {
    return JSON.parse(data)
  }
  return null
}

/**
 * MUST be called immediately on Android app startup so `@capgo/capacitor-updater`
 * marks the active bundle healthy and never rolls back a working OTA update.
 */
export function notifyNativeAppReady() {
  if (notifiedReady || !isCapacitorAndroid()) return
  notifiedReady = true
  try {
    CapacitorUpdater.notifyAppReady().catch(() => {
      /* notifyAppReady is best-effort on native startup. */
    })
  } catch {
    /* Ignore if native plugin is unavailable. */
  }
}

/**
 * Resolves a private GitHub Release asset download URL (`asset.url`) to its
 * short-lived pre-signed HTTPS URL (`Location` from HTTP 302) via native
 * `CapacitorHttp` using `Authorization: Bearer <token>` and
 * `Accept: application/octet-stream`.
 */
async function resolvePrivateGitHubAssetSignedUrl(assetUrl, token) {
  const res = await CapacitorHttp.get({
    url: assetUrl,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/octet-stream',
      'X-GitHub-Api-Version': '2022-11-28',
    },
    disableRedirects: true,
  })

  if (res.status >= 300 && res.status < 400) {
    const signedUrl = getHeaderCaseInsensitive(res.headers, 'location')
    if (signedUrl && /^https:\/\//i.test(signedUrl)) {
      return { signedUrl, directResponse: null }
    }
    throw new Error('GitHub Release asset redirect did not include a valid HTTPS Location header.')
  }

  if (res.status >= 200 && res.status < 300) {
    return { signedUrl: res.url || assetUrl, directResponse: res }
  }

  throw new Error(`GitHub Release asset request failed (HTTP ${res.status}).`)
}

async function fetchPrivateGitHubManifestJson(manifestAssetUrl, token) {
  const { signedUrl, directResponse } = await resolvePrivateGitHubAssetSignedUrl(
    manifestAssetUrl,
    token,
  )

  if (directResponse) {
    return parseJsonBody(directResponse.data)
  }

  // Fetch the pre-signed URL WITHOUT Authorization header (required by GitHub/Azure blob URLs)
  const fileRes = await CapacitorHttp.get({
    url: signedUrl,
    headers: { Accept: 'application/json, text/plain, */*' },
    responseType: 'text',
  })

  if (fileRes.status < 200 || fileRes.status >= 300) {
    throw new Error(`Could not fetch update-manifest.json (HTTP ${fileRes.status}).`)
  }
  return parseJsonBody(fileRes.data)
}

async function getCurrentAndroidBundleVersion() {
  try {
    const info = await CapacitorUpdater.current()
    const bundle = info?.bundle
    if (bundle && bundle.id && bundle.id !== 'builtin' && bundle.version) {
      return normalizeSemver(bundle.version)
    }
    if (info?.native) {
      return normalizeSemver(info.native)
    }
  } catch {
    /* Fall back to build-time package version. */
  }
  return normalizeSemver(BUILD_APP_VERSION)
}

/**
 * Checks `Eniola30/hongakure` latest GitHub Release on Android Capacitor and,
 * when a newer version exists, downloads `dist.zip` into `@capgo/capacitor-updater`
 * ready for the user to tap and reload.
 */
export function checkAndDownloadAndroidOtaUpdate() {
  if (!isCapacitorAndroid()) {
    return Promise.resolve({ ready: false })
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return Promise.resolve({ ready: false })
  }
  const token = readGithubReadToken()
  if (!token) {
    return Promise.resolve({ ready: false })
  }

  if (androidCheckInFlight) {
    return androidCheckInFlight
  }

  androidCheckInFlight = (async () => {
    try {
      const releaseRes = await CapacitorHttp.get({
        url: GITHUB_LATEST_RELEASE_URL,
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
        },
      })

      if (releaseRes.status < 200 || releaseRes.status >= 300) {
        return { ready: false }
      }

      const release = parseJsonBody(releaseRes.data)
      if (!release || release.draft || release.prerelease || !Array.isArray(release.assets)) {
        return { ready: false }
      }

      const manifestAsset = release.assets.find((a) => a?.name === MANIFEST_ASSET_NAME && a?.url)
      const distAsset = release.assets.find((a) => a?.name === BUNDLE_ASSET_NAME && a?.url)
      if (!manifestAsset || !distAsset) {
        return { ready: false }
      }

      const manifest = await fetchPrivateGitHubManifestJson(manifestAsset.url, token)
      const remoteVersion = normalizeSemver(manifest?.version || release.tag_name)
      if (!remoteVersion) {
        return { ready: false }
      }

      const currentVersion = await getCurrentAndroidBundleVersion()
      if (compareSemver(remoteVersion, currentVersion) <= 0) {
        return { ready: false, version: currentVersion }
      }

      // Reuse already-downloaded local bundle if this version was fetched earlier
      try {
        const listed = await CapacitorUpdater.list()
        const existing = Array.isArray(listed?.bundles)
          ? listed.bundles.find(
              (b) =>
                b?.id &&
                b.id !== 'builtin' &&
                normalizeSemver(b.version) === remoteVersion &&
                (b.status === 'success' || b.status === 'pending'),
            )
          : null
        if (existing) {
          return {
            ready: true,
            platform: 'capacitor-android',
            version: remoteVersion,
            bundle: existing,
          }
        }
      } catch {
        /* Continue with fresh download if list() fails. */
      }

      const { signedUrl } = await resolvePrivateGitHubAssetSignedUrl(distAsset.url, token)
      const downloaded = await CapacitorUpdater.download({
        url: signedUrl,
        version: remoteVersion,
      })

      if (!downloaded?.id) {
        return { ready: false }
      }

      return {
        ready: true,
        platform: 'capacitor-android',
        version: remoteVersion,
        bundle: downloaded,
      }
    } catch {
      return { ready: false }
    }
  })().finally(() => {
    androidCheckInFlight = null
  })

  return androidCheckInFlight
}

export async function applyAndroidOtaUpdate(bundle) {
  if (!isCapacitorAndroid() || !bundle?.id) return false
  await CapacitorUpdater.set({ id: bundle.id })
  return true
}

// ---- Electron Auto-Updater Bridge Helpers ----

export function subscribeElectronUpdates(onUpdateReady) {
  if (!isElectronApp() || typeof window === 'undefined') return () => {}
  const updater = window.electronAPI?.updater
  if (!updater || typeof updater.onStatus !== 'function') return () => {}

  const handleState = (state) => {
    if (state?.status === 'downloaded') {
      onUpdateReady({
        ready: true,
        platform: 'electron',
        version: normalizeSemver(state.version),
      })
    }
  }

  if (typeof updater.getState === 'function') {
    updater
      .getState()
      .then(handleState)
      .catch(() => {
        /* Ignore initial updater status errors. */
      })
  }

  return updater.onStatus(handleState)
}

export async function applyElectronUpdate() {
  if (!isElectronApp() || typeof window === 'undefined') return false
  const updater = window.electronAPI?.updater
  if (!updater || typeof updater.installAndRestart !== 'function') return false
  const res = await updater.installAndRestart()
  return Boolean(res?.ok)
}
