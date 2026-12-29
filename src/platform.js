/**
 * Runtime platform detection for Hongakure.
 *
 * Cleanly distinguishes:
 * - `'electron'`          — Windows/Desktop Electron wrapper (`window.electronAPI` or Electron UA)
 * - `'capacitor-android'` — Standalone Android Capacitor wrapper
 * - `'web'`               — Standard browser / PWA
 *
 * Uses static imports only (no dynamic import()).
 */

import { Capacitor } from '@capacitor/core'

export const RUNTIME_PLATFORMS = Object.freeze({
  WEB: 'web',
  ELECTRON: 'electron',
  CAPACITOR_ANDROID: 'capacitor-android',
})

function hasElectronGlobal() {
  if (typeof window !== 'undefined') {
    const api = window.electronAPI
    if (
      api &&
      typeof api === 'object' &&
      (api.isElectron === true ||
        api.platform === 'electron' ||
        Boolean(api.googleAuth && typeof api.googleAuth === 'object'))
    ) {
      return true
    }
  }
  if (typeof navigator !== 'undefined' && typeof navigator.userAgent === 'string') {
    if (/\bElectron\/\d/i.test(navigator.userAgent)) {
      return true
    }
  }
  if (typeof process !== 'undefined' && process?.versions?.electron) {
    return true
  }
  return false
}

export function isCapacitorNative() {
  try {
    if (Capacitor && typeof Capacitor.isNativePlatform === 'function' && Capacitor.isNativePlatform()) {
      return true
    }
  } catch {
    /* Fall through to window.Capacitor check. */
  }
  try {
    if (
      typeof window !== 'undefined' &&
      window.Capacitor &&
      typeof window.Capacitor.isNativePlatform === 'function' &&
      window.Capacitor.isNativePlatform()
    ) {
      return true
    }
  } catch {
    /* Ignore runtime detection errors. */
  }
  return false
}

export function getCapacitorPlatform() {
  try {
    if (Capacitor && typeof Capacitor.getPlatform === 'function') {
      return String(Capacitor.getPlatform() || 'web').toLowerCase()
    }
  } catch {
    /* Fall through to window.Capacitor check. */
  }
  try {
    if (
      typeof window !== 'undefined' &&
      window.Capacitor &&
      typeof window.Capacitor.getPlatform === 'function'
    ) {
      return String(window.Capacitor.getPlatform() || 'web').toLowerCase()
    }
  } catch {
    /* Ignore runtime detection errors. */
  }
  return 'web'
}

export function isElectronApp() {
  return hasElectronGlobal()
}

export function isCapacitorAndroid() {
  return isCapacitorNative() && getCapacitorPlatform() === 'android'
}

/**
 * Returns one of `'electron'`, `'capacitor-android'`, or `'web'`.
 */
export function getRuntimePlatform() {
  if (isElectronApp()) return RUNTIME_PLATFORMS.ELECTRON
  if (isCapacitorAndroid()) return RUNTIME_PLATFORMS.CAPACITOR_ANDROID
  return RUNTIME_PLATFORMS.WEB
}

/**
 * True whenever running inside Electron OR any native Capacitor shell (Android/iOS).
 */
export function isNativeWrapper() {
  return isElectronApp() || isCapacitorNative()
}
