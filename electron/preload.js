/**
 * Electron preload script for Hongakure.
 *
 * Self-contained (requires only `electron`) so it runs cleanly with
 * `contextIsolation: true`, `nodeIntegration: false`, and `sandbox: true`.
 * Exposes tightly scoped IPC bridges under `window.electronAPI`:
 * - `window.electronAPI.googleAuth` (loopback OAuth PKCE + safeStorage)
 * - `window.electronAPI.updater`    (electron-updater private GitHub auto-updates)
 */

'use strict'

const { contextBridge, ipcRenderer } = require('electron')

const GOOGLE_AUTH_IPC_CHANNELS = Object.freeze({
  SIGN_IN: 'hongakure:google-auth:sign-in',
  REFRESH_TOKEN: 'hongakure:google-auth:refresh-token',
  GET_STATUS: 'hongakure:google-auth:get-status',
  SIGN_OUT: 'hongakure:google-auth:sign-out',
})

const UPDATER_IPC_CHANNELS = Object.freeze({
  GET_STATE: 'hongakure:updater:get-state',
  CHECK: 'hongakure:updater:check',
  INSTALL: 'hongakure:updater:install',
  STATUS_EVENT: 'hongakure:updater:status',
})

const googleAuthBridge = Object.freeze({
  signIn: (options = {}) => ipcRenderer.invoke(GOOGLE_AUTH_IPC_CHANNELS.SIGN_IN, options),
  refreshToken: (options = {}) =>
    ipcRenderer.invoke(GOOGLE_AUTH_IPC_CHANNELS.REFRESH_TOKEN, options),
  getStatus: () => ipcRenderer.invoke(GOOGLE_AUTH_IPC_CHANNELS.GET_STATUS),
  signOut: (options = {}) => ipcRenderer.invoke(GOOGLE_AUTH_IPC_CHANNELS.SIGN_OUT, options),
})

const updaterBridge = Object.freeze({
  getState: () => ipcRenderer.invoke(UPDATER_IPC_CHANNELS.GET_STATE),
  checkForUpdates: () => ipcRenderer.invoke(UPDATER_IPC_CHANNELS.CHECK),
  installAndRestart: () => ipcRenderer.invoke(UPDATER_IPC_CHANNELS.INSTALL),
  onStatus: (callback) => {
    if (typeof callback !== 'function') return () => {}
    const listener = (_event, state) => {
      callback(state)
    }
    ipcRenderer.on(UPDATER_IPC_CHANNELS.STATUS_EVENT, listener)
    return () => {
      ipcRenderer.removeListener(UPDATER_IPC_CHANNELS.STATUS_EVENT, listener)
    }
  },
})

contextBridge.exposeInMainWorld(
  'electronAPI',
  Object.freeze({
    isElectron: true,
    platform: 'electron',
    googleAuth: googleAuthBridge,
    updater: updaterBridge,
  }),
)
