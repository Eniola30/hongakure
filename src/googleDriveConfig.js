/**
 * Multi-platform Google OAuth & Drive configuration for Hongakure sync.
 *
 * - Web: Google Identity Services (`initTokenClient`) using `VITE_GOOGLE_WEB_CLIENT_ID`
 *   (falling back to the public Web Client ID constant; no Client Secret is ever used on Web).
 * - Electron (Windows): loopback OAuth PKCE in the system browser via `window.electronAPI.googleAuth`
 *   using `VITE_GOOGLE_DESKTOP_CLIENT_ID` and `VITE_GOOGLE_DESKTOP_CLIENT_SECRET`, with the refresh
 *   token encrypted via Electron `safeStorage`.
 * - Capacitor (Android): native Google sign-in & authorization via `@capgo/capacitor-social-login`
 *   configured with the Web Client ID and Android OAuth authorization.
 *
 * All three platforms share the exact same Drive layout (`Hongakure/hongakure-data.json` +
 * `Hongakure/files/`) and strictly request ONLY the narrow `drive.file` scope.
 *
 * Uses static imports only (no dynamic import()).
 */

import {
  RUNTIME_PLATFORMS,
  getRuntimePlatform,
  isCapacitorAndroid,
  isElectronApp,
} from './platform.js'

const DEFAULT_GOOGLE_WEB_CLIENT_ID =
  '838885628718-jaraaoiemetkl57f3cejbu7rs3e8igr6.apps.googleusercontent.com'

function readViteEnv(key) {
  try {
    if (typeof import.meta !== 'undefined' && import.meta.env && typeof import.meta.env[key] === 'string') {
      return import.meta.env[key].trim()
    }
  } catch {
    /* Ignore environment access errors. */
  }
  return ''
}

export const GOOGLE_DRIVE_WEB_CLIENT_ID =
  readViteEnv('VITE_GOOGLE_WEB_CLIENT_ID') || DEFAULT_GOOGLE_WEB_CLIENT_ID

/** Backwards-compatible export for the Web/Android OAuth Client ID. */
export const GOOGLE_DRIVE_CLIENT_ID = GOOGLE_DRIVE_WEB_CLIENT_ID

export const GOOGLE_DRIVE_DESKTOP_CLIENT_ID = readViteEnv('VITE_GOOGLE_DESKTOP_CLIENT_ID')
export const GOOGLE_DRIVE_DESKTOP_CLIENT_SECRET = readViteEnv('VITE_GOOGLE_DESKTOP_CLIENT_SECRET')

export const GOOGLE_DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file'

export const GOOGLE_DRIVE_FOLDER_NAME = 'Hongakure'
export const GOOGLE_DRIVE_FILES_SUBFOLDER = 'files'
export const GOOGLE_DRIVE_DATA_FILENAME = 'hongakure-data.json'

/** Files up to 5 MB use multipart upload; larger files use resumable upload. */
export const GOOGLE_DRIVE_MULTIPART_MAX_BYTES = 5 * 1024 * 1024

export const GOOGLE_DRIVE_PLATFORMS = RUNTIME_PLATFORMS

export function getGoogleDrivePlatform() {
  return getRuntimePlatform()
}

export function isElectronGoogleDrivePlatform() {
  return isElectronApp()
}

export function isCapacitorAndroidGoogleDrivePlatform() {
  return isCapacitorAndroid()
}

export function getGoogleDrivePlatformConfig(platform = getGoogleDrivePlatform()) {
  if (platform === GOOGLE_DRIVE_PLATFORMS.ELECTRON) {
    return {
      platform,
      clientId: GOOGLE_DRIVE_DESKTOP_CLIENT_ID,
      clientSecret: GOOGLE_DRIVE_DESKTOP_CLIENT_SECRET,
      scope: GOOGLE_DRIVE_SCOPE,
    }
  }
  return {
    platform,
    clientId: GOOGLE_DRIVE_WEB_CLIENT_ID,
    clientSecret: '',
    scope: GOOGLE_DRIVE_SCOPE,
  }
}
