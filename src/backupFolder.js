/**
 * Device-local Backup Folder manager powered by the File System Access API.
 *
 * - Persists the chosen `FileSystemDirectoryHandle` inside a dedicated,
 *   device-only IndexedDB database (`hongakure-device-local-db`) so it is NEVER
 *   stored in `localStorage` and NEVER included in `idbGetAll()`, manual backup
 *   JSON exports, or Google Drive sync (`hongakure-data.json`).
 * - Handles `queryPermission` / `requestPermission` cleanly from user gestures,
 *   flushes files with `await writable.close()`, and falls back gracefully to
 *   standard browser downloads when the browser does not support directory pickers.
 */

import { exportFileToDevice } from './nativeFileExport.js'
import { isCapacitorAndroid } from './platform.js'

const DEVICE_DB_NAME = 'hongakure-device-local-db'
const DEVICE_DB_VERSION = 1
const DEVICE_STORE_NAME = 'handles'
const BACKUP_DIR_KEY = 'backup-directory-handle'
const BACKUP_NAMING_MODE_KEY = 'hongakure-backup-naming-mode'

let deviceDbPromise = null

function openDeviceLocalDb() {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB unavailable'))
  }
  if (!deviceDbPromise) {
    deviceDbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DEVICE_DB_NAME, DEVICE_DB_VERSION)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(DEVICE_STORE_NAME)) {
          db.createObjectStore(DEVICE_STORE_NAME)
        }
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
  }
  return deviceDbPromise
}

export function isDirectoryPickerSupported() {
  if (isCapacitorAndroid()) return false
  return typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function'
}

export function isSaveFilePickerSupported() {
  if (isCapacitorAndroid()) return false
  return typeof window !== 'undefined' && typeof window.showSaveFilePicker === 'function'
}

export function loadBackupNamingMode() {
  try {
    const saved = localStorage.getItem(BACKUP_NAMING_MODE_KEY)
    if (saved === 'overwrite' || saved === 'dated') return saved
  } catch {
    /* Fall back cleanly to dated backups. */
  }
  return 'dated'
}

export function saveBackupNamingMode(mode) {
  const normalized = mode === 'overwrite' ? 'overwrite' : 'dated'
  try {
    localStorage.setItem(BACKUP_NAMING_MODE_KEY, normalized)
  } catch {
    /* Ignore storage restrictions. */
  }
  return normalized
}

export function formatBackupFilename(mode = 'dated', now = new Date()) {
  if (mode === 'overwrite') {
    return 'hongakure-backup.json'
  }
  const d = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date()
  const pad = (n) => String(n).padStart(2, '0')
  const yyyy = d.getFullYear()
  const mm = pad(d.getMonth() + 1)
  const dd = pad(d.getDate())
  const hh = pad(d.getHours())
  const min = pad(d.getMinutes())
  return `hongakure-backup-${yyyy}-${mm}-${dd}-${hh}${min}.json`
}

function isValidDirectoryHandle(handle) {
  return Boolean(
    handle &&
      typeof handle === 'object' &&
      handle.kind === 'directory' &&
      typeof handle.getFileHandle === 'function',
  )
}

export async function loadSavedBackupFolderHandle() {
  try {
    const db = await openDeviceLocalDb()
    const handle = await new Promise((resolve, reject) => {
      const tx = db.transaction(DEVICE_STORE_NAME, 'readonly')
      const req = tx.objectStore(DEVICE_STORE_NAME).get(BACKUP_DIR_KEY)
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    return isValidDirectoryHandle(handle) ? handle : null
  } catch {
    return null
  }
}

export async function saveBackupFolderHandle(dirHandle) {
  if (!isValidDirectoryHandle(dirHandle)) return false
  try {
    const db = await openDeviceLocalDb()
    await new Promise((resolve, reject) => {
      const tx = db.transaction(DEVICE_STORE_NAME, 'readwrite')
      tx.objectStore(DEVICE_STORE_NAME).put(dirHandle, BACKUP_DIR_KEY)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
    return true
  } catch {
    return false
  }
}

export async function clearBackupFolderHandle() {
  try {
    const db = await openDeviceLocalDb()
    await new Promise((resolve, reject) => {
      const tx = db.transaction(DEVICE_STORE_NAME, 'readwrite')
      tx.objectStore(DEVICE_STORE_NAME).delete(BACKUP_DIR_KEY)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
    return true
  } catch {
    return false
  }
}

export async function pickBackupFolder() {
  if (!isDirectoryPickerSupported()) {
    throw new Error('Folder picker is not supported in this browser.')
  }
  try {
    const dirHandle = await window.showDirectoryPicker({
      id: 'hongakure-backups',
      mode: 'readwrite',
      startIn: 'documents',
    })
    if (!isValidDirectoryHandle(dirHandle)) {
      throw new Error('Selected item is not a writable folder.')
    }
    await saveBackupFolderHandle(dirHandle)
    return { handle: dirHandle, cancelled: false }
  } catch (err) {
    if (err?.name === 'AbortError') {
      return { handle: null, cancelled: true }
    }
    throw err
  }
}

/**
 * Checks and (if needed) requests readwrite permission for a saved folder handle.
 * MUST be invoked directly inside a user click gesture before slow async work so
 * browsers do not expire transient user activation.
 */
export async function ensureDirectoryWritePermission(dirHandle) {
  if (!isValidDirectoryHandle(dirHandle)) {
    return { granted: false, code: 'missing' }
  }
  const opts = { mode: 'readwrite' }
  if (typeof dirHandle.queryPermission === 'function') {
    const existing = await dirHandle.queryPermission(opts)
    if (existing === 'granted') {
      return { granted: true, code: 'granted' }
    }
  }
  if (typeof dirHandle.requestPermission === 'function') {
    const requested = await dirHandle.requestPermission(opts)
    if (requested === 'granted') {
      return { granted: true, code: 'granted' }
    }
    return { granted: false, code: 'denied' }
  }
  return { granted: true, code: 'granted' }
}

export async function writeBackupToDirectory(dirHandle, filename, jsonText) {
  const fileHandle = await dirHandle.getFileHandle(filename, { create: true })
  await writeBackupToFileHandle(fileHandle, jsonText)
  return { filename, folderName: dirHandle.name || 'Selected folder' }
}

export async function pickSaveAsFileHandle(suggestedName) {
  if (!isSaveFilePickerSupported()) {
    throw new Error('Save As dialog is not supported in this browser.')
  }
  try {
    const fileHandle = await window.showSaveFilePicker({
      id: 'hongakure-backup-save-as',
      suggestedName,
      startIn: 'documents',
      types: [
        {
          description: 'Hongakure Backup JSON',
          accept: { 'application/json': ['.json'] },
        },
      ],
    })
    return { handle: fileHandle, cancelled: false }
  } catch (err) {
    if (err?.name === 'AbortError') {
      return { handle: null, cancelled: true }
    }
    throw err
  }
}

export async function writeBackupToFileHandle(fileHandle, jsonText) {
  const writable = await fileHandle.createWritable()
  try {
    const blob = new Blob([jsonText], { type: 'application/json' })
    await writable.write(blob)
    await writable.close()
  } catch (err) {
    try {
      await writable.abort?.()
    } catch {
      /* Ignore abort cleanup error. */
    }
    throw err
  }
}

export function triggerStandardBackupDownload(filename, jsonText) {
  return exportFileToDevice(jsonText, filename, {
    mimeType: 'application/json',
    dialogTitle: 'Save or share Hongakure backup',
  })
}

export function classifyBackupFsError(err, folderName = '') {
  if (err?.name === 'AbortError') {
    return { cancelled: true, message: '', canRepick: false }
  }
  const label = folderName ? `"${folderName}"` : 'your chosen backup folder'
  if (err?.name === 'NotFoundError') {
    return {
      cancelled: false,
      code: 'missing',
      message: `Could not find ${label} — it may have been moved or deleted. Pick a new folder or use standard download.`,
      canRepick: true,
    }
  }
  if (err?.name === 'NotAllowedError' || err?.name === 'SecurityError') {
    return {
      cancelled: false,
      code: 'denied',
      message: `Write access to ${label} was denied by your browser. Try again and allow permission, or pick a new folder.`,
      canRepick: true,
    }
  }
  return {
    cancelled: false,
    code: 'error',
    message:
      err?.message ||
      `Could not write the backup file into ${label}. Try choosing a new folder or using standard download.`,
    canRepick: true,
  }
}
