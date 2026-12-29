/**
 * Electron preload bridge factory for `window.electronAPI.googleAuth`.
 *
 * Usage inside Electron's `preload.cjs`:
 *   const { contextBridge, ipcRenderer } = require('electron')
 *   const { createGoogleAuthBridge } = require('./googleAuthPreload.cjs')
 *   contextBridge.exposeInMainWorld('electronAPI', {
 *     isElectron: true,
 *     platform: 'electron',
 *     googleAuth: createGoogleAuthBridge(ipcRenderer),
 *   })
 */

'use strict'

const GOOGLE_AUTH_IPC_CHANNELS = Object.freeze({
  SIGN_IN: 'hongakure:google-auth:sign-in',
  REFRESH_TOKEN: 'hongakure:google-auth:refresh-token',
  GET_STATUS: 'hongakure:google-auth:get-status',
  SIGN_OUT: 'hongakure:google-auth:sign-out',
})

function createGoogleAuthBridge(ipcRenderer) {
  if (!ipcRenderer || typeof ipcRenderer.invoke !== 'function') {
    throw new Error('createGoogleAuthBridge requires Electron ipcRenderer.')
  }
  return Object.freeze({
    signIn: (options = {}) => ipcRenderer.invoke(GOOGLE_AUTH_IPC_CHANNELS.SIGN_IN, options),
    refreshToken: (options = {}) =>
      ipcRenderer.invoke(GOOGLE_AUTH_IPC_CHANNELS.REFRESH_TOKEN, options),
    getStatus: () => ipcRenderer.invoke(GOOGLE_AUTH_IPC_CHANNELS.GET_STATUS),
    signOut: (options = {}) => ipcRenderer.invoke(GOOGLE_AUTH_IPC_CHANNELS.SIGN_OUT, options),
  })
}

module.exports = {
  GOOGLE_AUTH_IPC_CHANNELS,
  createGoogleAuthBridge,
}
