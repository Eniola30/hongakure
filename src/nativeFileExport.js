/**
 * Cross-platform file export & backup saving helper for Hongakure.
 *
 * - Web & Electron: triggers a standard synchronous browser `<a download>` blob
 *   download so existing web download & File System Access flows stay untouched.
 * - Android Capacitor: writes the file to Capacitor's `Directory.Cache` using
 *   `@capacitor/filesystem` and opens Android's native Share/Save sheet via
 *   `@capacitor/share` (with a `Directory.Documents` fallback if sharing is unavailable).
 *
 * Uses static imports only (no dynamic import()).
 */

import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { isCapacitorAndroid } from './platform.js'

const EXPORT_CACHE_SUBDIR = 'hongakure-exports'
const EXPORT_DOCUMENTS_SUBDIR = 'Hongakure'

export function sanitizeExportFilename(filename, fallback = 'hongakure-export') {
  const base = String(filename || '')
    .split(/[\\/]/)
    .pop()
    ?.replace(/[<>:"/\\|?*\x00-\x1f]+/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
  return base || fallback
}

function bytesToBase64Chunked(bytes) {
  const chunkSize = 0x4000
  const chunks = []
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize)
    chunks.push(String.fromCharCode.apply(null, slice))
  }
  return btoa(chunks.join(''))
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    if (typeof FileReader !== 'undefined') {
      const reader = new FileReader()
      reader.onerror = () => reject(new Error('Could not encode exported file for Android sharing.'))
      reader.onload = () => {
        const result = typeof reader.result === 'string' ? reader.result : ''
        const commaIdx = result.indexOf(',')
        resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result)
      }
      reader.readAsDataURL(blob)
      return
    }
    blob
      .arrayBuffer()
      .then((buf) => resolve(bytesToBase64Chunked(new Uint8Array(buf))))
      .catch(reject)
  })
}

async function toCapacitorPayload(data, mimeType) {
  if (typeof data === 'string') {
    return { data, isUtf8Text: true }
  }
  if (data instanceof Uint8Array) {
    const blob = new Blob([data], { type: mimeType || 'application/octet-stream' })
    return { data: await blobToBase64(blob), isUtf8Text: false }
  }
  if (data instanceof ArrayBuffer) {
    const blob = new Blob([new Uint8Array(data)], { type: mimeType || 'application/octet-stream' })
    return { data: await blobToBase64(blob), isUtf8Text: false }
  }
  if (typeof Blob !== 'undefined' && data instanceof Blob) {
    return { data: await blobToBase64(data), isUtf8Text: false }
  }
  return { data: String(data ?? ''), isUtf8Text: true }
}

function toDownloadBlob(data, mimeType) {
  if (typeof Blob !== 'undefined' && data instanceof Blob) {
    return data
  }
  return new Blob([data], { type: mimeType || 'application/octet-stream' })
}

function triggerBrowserAnchorDownload(blob, safeName) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = safeName
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1500)
}

function isShareCancelError(err) {
  const msg = String(err?.message || err || '').toLowerCase()
  return msg.includes('cancel') || msg.includes('dismiss') || err?.code === 'USER_CANCELLED'
}

async function saveAndShareOnAndroid(data, safeName, { mimeType = '', dialogTitle = '' } = {}) {
  const { data: payload, isUtf8Text } = await toCapacitorPayload(data, mimeType)
  const cachePath = `${EXPORT_CACHE_SUBDIR}/${safeName}`

  const writeOptions = {
    path: cachePath,
    data: payload,
    directory: Directory.Cache,
    recursive: true,
  }
  if (isUtf8Text) {
    writeOptions.encoding = Encoding.UTF8
  }

  const writeResult = await Filesystem.writeFile(writeOptions)
  let fileUri = writeResult?.uri || ''
  if (!fileUri) {
    const uriRes = await Filesystem.getUri({
      directory: Directory.Cache,
      path: cachePath,
    })
    fileUri = uriRes?.uri || ''
  }

  if (!fileUri) {
    throw new Error(`Could not resolve exported file path for "${safeName}".`)
  }

  let canShare = true
  try {
    const check = await Share.canShare()
    canShare = Boolean(check?.value ?? true)
  } catch {
    canShare = true
  }

  if (canShare) {
    try {
      await Share.share({
        title: safeName,
        files: [fileUri],
        dialogTitle: dialogTitle || `Save or share ${safeName}`,
      })
      return {
        method: 'capacitor-share',
        filename: safeName,
        uri: fileUri,
        cancelled: false,
      }
    } catch (err) {
      if (isShareCancelError(err)) {
        return {
          method: 'capacitor-share',
          filename: safeName,
          uri: fileUri,
          cancelled: true,
        }
      }
      // Fall through to Documents save fallback if share intent failed unexpectedly
    }
  }

  // Fallback: persist into Documents/Hongakure if share sheet is unavailable
  const docsPath = `${EXPORT_DOCUMENTS_SUBDIR}/${safeName}`
  const docsOptions = {
    path: docsPath,
    data: payload,
    directory: Directory.Documents,
    recursive: true,
  }
  if (isUtf8Text) {
    docsOptions.encoding = Encoding.UTF8
  }
  const saved = await Filesystem.writeFile(docsOptions)
  return {
    method: 'capacitor-documents',
    filename: safeName,
    uri: saved?.uri || '',
    path: docsPath,
    cancelled: false,
  }
}

/**
 * Exports a Blob, Uint8Array, ArrayBuffer, or UTF-8 string across all platforms.
 *
 * - On Web & Electron: triggers the anchor download synchronously inside the
 *   calling turn (preserving browser user-gesture activation) and returns a
 *   resolved Promise.
 * - On Android Capacitor: writes via `@capacitor/filesystem` (`Directory.Cache`)
 *   and opens the Android share/save sheet via `@capacitor/share`.
 */
export function exportFileToDevice(data, filename, { mimeType = '', dialogTitle = '' } = {}) {
  const safeName = sanitizeExportFilename(filename)

  if (isCapacitorAndroid()) {
    return saveAndShareOnAndroid(data, safeName, { mimeType, dialogTitle })
  }

  const blob = toDownloadBlob(data, mimeType)
  triggerBrowserAnchorDownload(blob, safeName)
  return Promise.resolve({
    method: 'download',
    filename: safeName,
    cancelled: false,
  })
}
