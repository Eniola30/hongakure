/**
 * Lightweight zero-dependency IndexedDB key-value store for large app data
 * (imported EPUB/TXT books, uploaded cover images, notebooks, and reading lists).
 * Automatically migrates existing localStorage entries into IndexedDB on first read.
 */

const DB_NAME = 'hidden-book-village-db'
const DB_VERSION = 1
const STORE_NAME = 'kv'

export const STUDY_STORAGE_KEY = 'pink-shelf-study'
export const NOTEBOOKS_STORAGE_KEY = 'pink-shelf-notebooks'
export const WRITING_CATEGORIES_STORAGE_KEY = 'pink-shelf-writing-categories'
export const PDF_LIBRARY_KEY = 'pink-shelf-pdfs'
export const PDF_FILE_KEY_PREFIX = 'pink-shelf-pdf-file-'
export const EPUB_FILE_KEY_PREFIX = 'pink-shelf-epub-file-'
export const READER_ANNOTATIONS_KEY = 'pink-shelf-reader-annotations'
export const READER_POSITIONS_KEY = 'pink-shelf-reader-positions'
export const READER_POSITION_ANCHORS_KEY = 'pink-shelf-reader-position-anchors'

export const IDB_HEAVY_KEYS = [
  'pink-shelf-custom-books',
  'pink-shelf-book-covers',
  NOTEBOOKS_STORAGE_KEY,
  'pink-shelf-lists-v2',
  'pink-shelf-custom-fonts',
  STUDY_STORAGE_KEY,
  PDF_LIBRARY_KEY,
]

export function getPdfFileStorageKey(pdfId) {
  return `${PDF_FILE_KEY_PREFIX}${pdfId}`
}

export function getEpubFileStorageKey(bookId) {
  return `${EPUB_FILE_KEY_PREFIX}${bookId}`
}

export const WRITING_MOODS = [
  { id: '', name: 'No mood', label: 'No mood', icon: 'none' },
  { id: '✿ Cozy', name: 'Cozy', label: '✿ Cozy', icon: 'cozy' },
  { id: '✦ Inspired', name: 'Inspired', label: '✦ Inspired', icon: 'inspired' },
  { id: '♡ Grateful', name: 'Grateful', label: '♡ Grateful', icon: 'grateful' },
  { id: '☁ Calm', name: 'Calm', label: '☁ Calm', icon: 'calm' },
  { id: '⚡ Focused', name: 'Focused', label: '⚡ Focused', icon: 'focused' },
  { id: '❀ Peaceful', name: 'Peaceful', label: '❀ Peaceful', icon: 'peaceful' },
  { id: '☀ Hopeful', name: 'Hopeful', label: '☀ Hopeful', icon: 'hopeful' },
  { id: '☾ Nostalgic', name: 'Nostalgic', label: '☾ Nostalgic', icon: 'nostalgic' },
  { id: '☽ Tired', name: 'Tired', label: '☽ Tired', icon: 'tired' },
  { id: '◌ Lonely', name: 'Lonely', label: '◌ Lonely', icon: 'lonely' },
  { id: '~ Worried', name: 'Worried', label: '~ Worried', icon: 'worried' },
  { id: '! Scared', name: 'Scared', label: '! Scared', icon: 'scared' },
  { id: '※ Frustrated', name: 'Frustrated', label: '※ Frustrated', icon: 'frustrated' },
  { id: '◎ Overwhelmed', name: 'Overwhelmed', label: '◎ Overwhelmed', icon: 'overwhelmed' },
  { id: '✖ Angry', name: 'Angry', label: '✖ Angry', icon: 'angry' },
]

const WRITING_MOOD_LOOKUP = (() => {
  const map = new Map()
  WRITING_MOODS.forEach((mood) => {
    if (!mood.id) return
    map.set(mood.id.toLowerCase(), mood)
    map.set(mood.name.toLowerCase(), mood)
    map.set(mood.icon.toLowerCase(), mood)
  })
  return map
})()

export function findWritingMood(rawMood) {
  if (typeof rawMood !== 'string') return WRITING_MOODS[0]
  const trimmed = rawMood.trim()
  if (!trimmed) return WRITING_MOODS[0]
  const direct = WRITING_MOOD_LOOKUP.get(trimmed.toLowerCase())
  if (direct) return direct
  const stripped = trimmed.replace(/^[^\p{L}\p{N}]+/u, '').trim().toLowerCase()
  return WRITING_MOOD_LOOKUP.get(stripped) || null
}

export function normalizeWritingMood(rawMood) {
  if (typeof rawMood !== 'string') return ''
  const trimmed = rawMood.trim()
  if (!trimmed) return ''
  const matched = findWritingMood(trimmed)
  return matched ? matched.id : trimmed
}

export const PAGE_DECOR_STYLES = [
  { id: 'none', label: 'None', shortLabel: 'None' },
  { id: 'classic-filigree', label: 'Classic Filigree', shortLabel: 'Filigree' },
  { id: 'framed-scroll', label: 'Framed Scroll', shortLabel: 'Framed' },
  { id: 'gothic-thorns', label: 'Gothic Thorns', shortLabel: 'Thorns' },
  { id: 'coquette-hearts', label: 'Coquette Hearts & Sparkles', shortLabel: 'Coquette' },
  { id: 'celestial-stars', label: 'Celestial Star Chains', shortLabel: 'Celestial' },
  { id: 'whimsical-vine', label: 'Whimsical Vine & Blossom', shortLabel: 'Vine' },
  { id: 'ethereal-frame', label: 'Ethereal Fine-Line Frame', shortLabel: 'Ethereal' },
]

export const PAGE_DECOR_PLACEMENTS = [
  { id: 'corners', label: 'All 4 Corners', shortLabel: '4 Corners' },
  { id: 'diagonal', label: 'Diagonal Corners (TL & BR)', shortLabel: 'Diagonal' },
  { id: 'edges', label: 'Top & Bottom Edges', shortLabel: 'Top & Bottom' },
  { id: 'full', label: 'Full Frame', shortLabel: 'Full Frame' },
]

export const PAGE_DECOR_COLOR_PRESETS = [
  { id: 'theme', label: 'Theme Accent', swatch: 'var(--edge)' },
  { id: 'ink', label: 'Page Ink', swatch: 'var(--sheet-text, var(--ink))' },
  { id: '#231b26', label: 'Black', swatch: '#231b26' },
  { id: '#7a4e3a', label: 'Brown / Sepia', swatch: '#7a4e3a' },
  { id: '#c8963e', label: 'Gold', swatch: '#c8963e' },
  { id: '#fff9fc', label: 'White', swatch: '#fff9fc' },
  { id: '#d9789c', label: 'Rose', swatch: '#d9789c' },
]

export const DEFAULT_PAGE_DECOR = {
  pageDecorStyle: 'none',
  pageDecorPlacement: 'corners',
  pageDecorColor: 'theme',
  pageDecorOpacity: 0.65,
}

const VALID_DECOR_STYLE_IDS = new Set(PAGE_DECOR_STYLES.map((s) => s.id))
const VALID_DECOR_PLACEMENT_IDS = new Set(PAGE_DECOR_PLACEMENTS.map((p) => p.id))
const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i

export function normalizePageDecorStyle(raw) {
  return typeof raw === 'string' && VALID_DECOR_STYLE_IDS.has(raw) ? raw : 'none'
}

export function normalizePageDecorPlacement(raw) {
  return typeof raw === 'string' && VALID_DECOR_PLACEMENT_IDS.has(raw) ? raw : 'corners'
}

export function normalizePageDecorColor(raw) {
  if (raw === 'theme' || raw === 'ink') return raw
  if (typeof raw === 'string' && HEX_COLOR_RE.test(raw.trim())) return raw.trim().toLowerCase()
  return 'theme'
}

export function normalizePageDecorOpacity(raw) {
  const num = Number(raw)
  if (!Number.isFinite(num)) return DEFAULT_PAGE_DECOR.pageDecorOpacity
  return Math.round(Math.min(1, Math.max(0.2, num)) * 100) / 100
}

export function normalizePageDecor(nb) {
  return {
    pageDecorStyle: normalizePageDecorStyle(nb?.pageDecorStyle),
    pageDecorPlacement: normalizePageDecorPlacement(nb?.pageDecorPlacement),
    pageDecorColor: normalizePageDecorColor(nb?.pageDecorColor),
    pageDecorOpacity: normalizePageDecorOpacity(nb?.pageDecorOpacity),
  }
}

export const DEFAULT_WRITING_CATEGORIES = [
  'Journal',
  'Story',
  'Study Notes',
  'Worldbuilding',
  'Ideas',
]

const VALID_WRITING_CATEGORY_COLORS = new Set([
  'pink',
  'berry',
  'peach',
  'butter',
  'matcha',
  'sky',
  'periwinkle',
  'lavender',
])

const DEFAULT_WRITING_CATEGORY_LOWER = new Set(
  DEFAULT_WRITING_CATEGORIES.map((name) => name.toLowerCase()),
)

export function normalizeWritingCategory(raw) {
  if (!raw || typeof raw !== 'object') return null
  const name = typeof raw.name === 'string' ? raw.name.trim() : ''
  if (!name) return null
  const id =
    typeof raw.id === 'string' && raw.id.trim()
      ? raw.id.trim()
      : `wcat-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'custom'}`
  const icon = typeof raw.icon === 'string' && raw.icon.trim() ? raw.icon.trim() : 'none'
  const color = VALID_WRITING_CATEGORY_COLORS.has(raw.color) ? raw.color : 'pink'
  return { id, name, icon, color }
}

export function normalizeWritingCategories(raw) {
  if (!Array.isArray(raw)) return []
  const seenIds = new Set()
  const seenNames = new Set(DEFAULT_WRITING_CATEGORY_LOWER)
  const out = []
  for (const item of raw) {
    const clean = normalizeWritingCategory(item)
    if (!clean) continue
    const lowerName = clean.name.toLowerCase()
    if (seenIds.has(clean.id) || seenNames.has(lowerName)) continue
    seenIds.add(clean.id)
    seenNames.add(lowerName)
    out.push(clean)
  }
  return out
}

export function loadWritingCategories() {
  if (typeof localStorage === 'undefined') return []
  try {
    const raw = localStorage.getItem(WRITING_CATEGORIES_STORAGE_KEY)
    if (!raw) return []
    return normalizeWritingCategories(JSON.parse(raw))
  } catch {
    return []
  }
}

export function saveWritingCategories(categories) {
  const clean = normalizeWritingCategories(categories)
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(WRITING_CATEGORIES_STORAGE_KEY, JSON.stringify(clean))
    } catch {
      /* Ignore storage restrictions. */
    }
  }
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new Event('village-data-dirty'))
  }
  return clean
}

export function normalizeNotebooksData(raw) {
  if (!Array.isArray(raw)) return []
  return raw
    .filter((nb) => nb && typeof nb === 'object' && typeof nb.id === 'string')
    .map((nb) => ({
      ...nb,
      category:
        typeof nb.category === 'string' && nb.category.trim() ? nb.category.trim() : 'Journal',
      categoryId: typeof nb.categoryId === 'string' ? nb.categoryId : '',
      ...normalizePageDecor(nb),
      entries: Array.isArray(nb.entries)
        ? nb.entries
            .filter((entry) => entry && typeof entry === 'object' && typeof entry.id === 'string')
            .map((entry) => ({
              ...entry,
              mood: normalizeWritingMood(entry.mood),
            }))
        : [],
    }))
}

const VALID_PDF_STATUSES = new Set(['Unread', 'Reading', 'Finished'])

function normalizePdfStatus(raw) {
  return typeof raw === 'string' && VALID_PDF_STATUSES.has(raw) ? raw : 'Unread'
}

export function computePdfProgress(lastPage, totalPages) {
  const total = Math.max(0, Math.floor(Number(totalPages) || 0))
  if (total <= 0) return '0%'
  const page = Math.min(total, Math.max(0, Math.floor(Number(lastPage) || 0)))
  if (page <= 0) return '0%'
  if (total === 1) return page >= 1 ? '100%' : '0%'
  return `${Math.min(100, Math.max(0, Math.round((page / total) * 100)))}%`
}

export function normalizePdfRecord(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !raw.id) return null
  const totalPages = Math.max(0, Math.floor(Number(raw.totalPages) || 0))
  const rawLastPage = Math.max(0, Math.floor(Number(raw.lastPage) || 0))
  const lastPage = totalPages > 0 ? Math.min(totalPages, rawLastPage) : rawLastPage
  const bookmarks = Array.isArray(raw.bookmarks)
    ? raw.bookmarks
        .filter((b) => b && typeof b === 'object' && typeof b.id === 'string')
        .map((b) => ({
          ...b,
          page: Math.max(1, Math.floor(Number(b.page) || 1)),
          label: typeof b.label === 'string' ? b.label : '',
          createdAt: Number(b.createdAt) || Date.now(),
        }))
    : []
  const pageNotes = Array.isArray(raw.pageNotes)
    ? raw.pageNotes
        .filter((n) => n && typeof n === 'object' && typeof n.id === 'string')
        .map((n) => ({
          ...n,
          page: Math.max(0, Math.floor(Number(n.page) || 0)),
          text: typeof n.text === 'string' ? n.text : '',
          createdAt: Number(n.createdAt) || Date.now(),
          updatedAt: Number(n.updatedAt) || Number(n.createdAt) || Date.now(),
        }))
    : []
  const progress =
    totalPages > 0 && lastPage > 0
      ? computePdfProgress(lastPage, totalPages)
      : typeof raw.progress === 'string' && raw.progress.endsWith('%')
        ? raw.progress
        : '0%'
  return {
    ...raw,
    title: typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim() : 'Untitled PDF',
    author: typeof raw.author === 'string' ? raw.author : '',
    notes: typeof raw.notes === 'string' ? raw.notes : '',
    tags: typeof raw.tags === 'string' ? raw.tags : '',
    status: normalizePdfStatus(raw.status),
    rating: typeof raw.rating === 'string' && raw.rating.trim() ? raw.rating.trim() : '—',
    dateAdded:
      typeof raw.dateAdded === 'string' && raw.dateAdded
        ? raw.dateAdded
        : new Date().toISOString().slice(0, 10),
    lastRead: typeof raw.lastRead === 'string' ? raw.lastRead : '',
    lastPage,
    totalPages,
    progress,
    fileName: typeof raw.fileName === 'string' ? raw.fileName : '',
    fileSize: Math.max(0, Math.floor(Number(raw.fileSize) || 0)),
    thumbnail: typeof raw.thumbnail === 'string' ? raw.thumbnail : '',
    coverImage: typeof raw.coverImage === 'string' ? raw.coverImage : '',
    usePixelCover: Boolean(raw.usePixelCover),
    coverTone: typeof raw.coverTone === 'string' && raw.coverTone ? raw.coverTone : 'pink',
    coverFrame: typeof raw.coverFrame === 'string' && raw.coverFrame ? raw.coverFrame : 'classic',
    bookmarks,
    pageNotes,
  }
}

export function normalizePdfLibrary(raw) {
  if (!Array.isArray(raw)) return []
  return raw.map(normalizePdfRecord).filter(Boolean)
}

export function createEmptyStudyData() {
  return {
    classes: [],
    exams: [],
    studyItems: [],
    checklist: [],
    checklistOrder: [],
    notes: [],
    timetable: [],
  }
}

function filterValidRecords(list) {
  return Array.isArray(list)
    ? list.filter((item) => item && typeof item === 'object' && typeof item.id === 'string')
    : []
}

function filterStringIds(list) {
  return Array.isArray(list) ? list.filter((item) => typeof item === 'string' && item.length > 0) : []
}

function normalizeChecklistTaskStatus(task) {
  if (typeof task.status === 'string') {
    const lower = task.status.trim().toLowerCase()
    if (lower === 'complete' || lower === 'completed' || lower === 'done') return 'complete'
    if (lower === 'in_progress' || lower === 'in-progress' || lower === 'inprogress') {
      return 'in_progress'
    }
    if (lower === 'todo' || lower === 'unchecked' || lower === 'active') return 'todo'
  }
  return task.completed === true || task.done === true ? 'complete' : 'todo'
}

export function normalizeStudyData(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createEmptyStudyData()
  }
  return {
    ...raw,
    classes: filterValidRecords(raw.classes),
    exams: filterValidRecords(raw.exams),
    studyItems: filterValidRecords(raw.studyItems).map((item) => {
      const status = normalizeChecklistTaskStatus(item)
      return { ...item, status, done: status === 'complete' }
    }),
    checklist: filterValidRecords(raw.checklist).map((task) => {
      const status = normalizeChecklistTaskStatus(task)
      return { ...task, status, done: status === 'complete' }
    }),
    checklistOrder: filterStringIds(raw.checklistOrder),
    notes: filterValidRecords(raw.notes),
    timetable: filterValidRecords(raw.timetable),
  }
}

let dbPromise = null

function openDb() {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB unavailable'))
  }
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME)
        }
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
  }
  return dbPromise
}

export async function idbGet(key) {
  try {
    const db = await openDb()
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly')
      const req = tx.objectStore(STORE_NAME).get(key)
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
  } catch {
    return undefined
  }
}

export async function idbSet(key, value) {
  try {
    const db = await openDb()
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      tx.objectStore(STORE_NAME).put(value, key)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
    window.dispatchEvent(new Event('village-data-dirty'))
    return true
  } catch {
    // Fallback to localStorage if IndexedDB is blocked in private mode
    try {
      localStorage.setItem(key, JSON.stringify(value))
      window.dispatchEvent(new Event('village-data-dirty'))
    } catch {
      /* Ignore storage quota limits. */
    }
    return false
  }
}

export async function idbGetAll() {
  try {
    const db = await openDb()
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly')
      const store = tx.objectStore(STORE_NAME)
      const out = {}
      const req = store.openCursor()
      req.onsuccess = () => {
        const cursor = req.result
        if (cursor) {
          out[cursor.key] = cursor.value
          cursor.continue()
        } else {
          resolve(out)
        }
      }
      req.onerror = () => reject(req.error)
    })
  } catch {
    return {}
  }
}

export async function idbDelete(key) {
  try {
    const db = await openDb()
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      tx.objectStore(STORE_NAME).delete(key)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
    try {
      localStorage.removeItem(key)
    } catch {
      /* Ignore storage restrictions. */
    }
    window.dispatchEvent(new Event('village-data-dirty'))
    return true
  } catch {
    try {
      localStorage.removeItem(key)
      window.dispatchEvent(new Event('village-data-dirty'))
    } catch {
      /* Ignore storage restrictions. */
    }
    return false
  }
}

export async function idbClear() {
  try {
    const db = await openDb()
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      tx.objectStore(STORE_NAME).clear()
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  } catch {
    /* Ignore storage errors. */
  }
}

/**
 * Clears all app content from both localStorage and IndexedDB (preserving
 * theme & palette preferences unless includePrefs is true).
 */
export async function clearAllAppData(includePrefs = false) {
  const preserve = includePrefs
    ? new Set()
    : new Set([
        'pink-shelf-theme',
        'pink-shelf-palette',
        'pink-shelf-section-nav',
        'pink-shelf-time-format',
        'pink-shelf-checkbox-style',
        'pink-shelf-writing-check-mode',
        'pink-shelf-clean-slate-v1',
      ])
  try {
    const toRemove = []
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i)
      if (
        key &&
        !preserve.has(key) &&
        (key.startsWith('pink-shelf-') ||
          key.startsWith('pink-reader-') ||
          key.startsWith('pink-lists-'))
      ) {
        toRemove.push(key)
      }
    }
    toRemove.forEach((key) => localStorage.removeItem(key))
  } catch {
    /* Ignore storage errors. */
  }
  await idbClear()
}

/**
 * Loads a heavy key from IndexedDB, transparently migrating any legacy
 * localStorage value into IndexedDB and freeing localStorage quota.
 */
export async function loadHeavyKey(key, fallback) {
  const fromIdb = await idbGet(key)
  if (fromIdb !== undefined) return fromIdb

  try {
    const raw = localStorage.getItem(key)
    if (raw) {
      const parsed = JSON.parse(raw)
      const stored = await idbSet(key, parsed)
      if (stored) {
        try {
          localStorage.removeItem(key)
        } catch {
          /* Ignore removal failure. */
        }
      }
      return parsed
    }
  } catch {
    /* Fall back cleanly if localStorage is invalid or blocked. */
  }
  return fallback
}

export async function loadStudyData() {
  const saved = await loadHeavyKey(STUDY_STORAGE_KEY, null)
  return normalizeStudyData(saved)
}

export async function saveStudyData(data) {
  return idbSet(STUDY_STORAGE_KEY, normalizeStudyData(data))
}

export async function loadNotebooksData() {
  const saved = await loadHeavyKey(NOTEBOOKS_STORAGE_KEY, null)
  return Array.isArray(saved) ? normalizeNotebooksData(saved) : null
}

export async function saveNotebooksData(notebooks) {
  return idbSet(NOTEBOOKS_STORAGE_KEY, normalizeNotebooksData(notebooks))
}

export async function loadPdfLibrary() {
  const saved = await loadHeavyKey(PDF_LIBRARY_KEY, null)
  return Array.isArray(saved) ? normalizePdfLibrary(saved) : []
}

export async function savePdfLibrary(pdfs) {
  return idbSet(PDF_LIBRARY_KEY, normalizePdfLibrary(pdfs))
}

export async function loadPdfFileRecord(pdfId) {
  if (!pdfId) return null
  const record = await loadHeavyKey(getPdfFileStorageKey(pdfId), null)
  return record && typeof record === 'object' ? record : null
}

export async function savePdfFileRecord(pdfId, record) {
  if (!pdfId || !record || typeof record !== 'object') return false
  return idbSet(getPdfFileStorageKey(pdfId), {
    id: pdfId,
    fileName: typeof record.fileName === 'string' ? record.fileName : 'document.pdf',
    mimeType: 'application/pdf',
    size: Math.max(0, Math.floor(Number(record.size) || 0)),
    pdfData: record.pdfData || '',
  })
}

export async function deletePdfFileRecord(pdfId) {
  if (!pdfId) return false
  return idbDelete(getPdfFileStorageKey(pdfId))
}

/* ==========================================================================
 * EPUB Binary File Storage, Reader Cache Clearing & Annotation Remapping
 * ========================================================================== */

const activeBookBlobUrls = new Map()

export function registerBookBlobUrl(bookId, blobUrl) {
  if (!bookId || !blobUrl) return
  const existing = activeBookBlobUrls.get(bookId) || new Set()
  existing.add(blobUrl)
  activeBookBlobUrls.set(bookId, existing)
}

export function clearBookReaderCache(bookId) {
  if (!bookId) return
  const urls = activeBookBlobUrls.get(bookId)
  if (urls) {
    for (const url of urls) {
      try {
        if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
          URL.revokeObjectURL(url)
        }
      } catch {
        /* Ignore revoke errors. */
      }
    }
    activeBookBlobUrls.delete(bookId)
  }
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent('hongakure-book-updated', { detail: { bookId } }))
    }
  } catch {
    /* Non-fatal in non-DOM environments. */
  }
}

export async function blobToEpubDataUrl(blobOrFile) {
  if (!blobOrFile) return ''
  if (typeof blobOrFile === 'string') return blobOrFile
  const buf = await blobOrFile.arrayBuffer()
  const bytes = new Uint8Array(buf)
  const chunkSize = 0x4000
  const chunks = []
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize)
    chunks.push(String.fromCharCode.apply(null, slice))
  }
  return `data:application/epub+zip;base64,${btoa(chunks.join(''))}`
}

export function epubDataUrlToFile(epubData, fileName = 'book.epub') {
  if (typeof epubData !== 'string' || !epubData.includes(',')) return null
  const base64 = epubData.slice(epubData.indexOf(',') + 1).replace(/\s+/g, '')
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  const safeName = fileName && fileName.toLowerCase().endsWith('.epub') ? fileName : `${fileName || 'book'}.epub`
  if (typeof File !== 'undefined') {
    return new File([bytes], safeName, { type: 'application/epub+zip' })
  }
  const blob = new Blob([bytes], { type: 'application/epub+zip' })
  blob.name = safeName
  return blob
}

export async function loadEpubFileRecord(bookId) {
  if (!bookId) return null
  const record = await loadHeavyKey(getEpubFileStorageKey(bookId), null)
  return record && typeof record === 'object' ? record : null
}

export async function saveEpubFileRecord(bookId, record) {
  if (!bookId || !record || typeof record !== 'object') return false
  let epubData = typeof record.epubData === 'string' ? record.epubData : ''
  if (!epubData && record.blob) {
    epubData = await blobToEpubDataUrl(record.blob)
  }
  if (!epubData) return false
  clearBookReaderCache(bookId)
  return idbSet(getEpubFileStorageKey(bookId), {
    id: bookId,
    title: typeof record.title === 'string' ? record.title : '',
    fileName: typeof record.fileName === 'string' && record.fileName ? record.fileName : `${bookId}.epub`,
    mimeType: 'application/epub+zip',
    size: Math.max(0, Math.floor(Number(record.size) || 0)),
    updatedAt: Number(record.updatedAt) || Date.now(),
    epubData,
  })
}

export async function deleteEpubFileRecord(bookId) {
  if (!bookId) return false
  clearBookReaderCache(bookId)
  return idbDelete(getEpubFileStorageKey(bookId))
}

function normalizeCharForMatch(ch) {
  if (ch === '\u201c' || ch === '\u201d') return '"'
  if (ch === '\u2018' || ch === '\u2019') return "'"
  if (ch === '\u2013' || ch === '\u2014') return '-'
  return ch
}

function normalizeWithIndexMap(raw) {
  const str = String(raw || '')
  let norm = ''
  const normToOrig = []
  let inSpace = true
  for (let i = 0; i < str.length; i += 1) {
    const ch = str[i]
    const isWs = /\s|\u00a0/.test(ch)
    if (isWs) {
      if (!inSpace) {
        norm += ' '
        normToOrig.push(i)
        inSpace = true
      }
    } else {
      norm += normalizeCharForMatch(ch)
      normToOrig.push(i)
      inSpace = false
    }
  }
  if (norm.endsWith(' ')) {
    norm = norm.slice(0, -1)
    normToOrig.pop()
  }
  return { norm, normToOrig }
}

function normalizePlainText(raw) {
  return normalizeWithIndexMap(raw).norm
}

function findNormalizedSubstringInText(haystack, needle) {
  const hay = String(haystack || '')
  const ndl = String(needle || '').trim()
  if (!hay || !ndl) return null
  if (hay.includes(ndl)) {
    return { matched: true, exactText: ndl }
  }
  const { norm: normHay, normToOrig } = normalizeWithIndexMap(hay)
  const normNdl = normalizePlainText(ndl)
  if (!normNdl || !normHay) return null

  let pos = normHay.indexOf(normNdl)
  if (pos < 0) {
    pos = normHay.toLowerCase().indexOf(normNdl.toLowerCase())
  }
  if (pos < 0) return null

  const origStart = normToOrig[pos]
  const lastNormIdx = pos + normNdl.length - 1
  const origEnd = (normToOrig[lastNormIdx] ?? origStart) + 1
  const exactText = hay.slice(origStart, origEnd).trim()
  return { matched: true, exactText: exactText || ndl }
}

function extractChapterTextEntries(ch) {
  const entries = []
  const walk = (items, topBlockIdx = -1) => {
    for (let i = 0; i < (items || []).length; i += 1) {
      const blk = items[i]
      const bIdx = topBlockIdx >= 0 ? topBlockIdx : i
      if (typeof blk === 'string') {
        const clean = blk.trim()
        if (clean) entries.push({ text: clean, blockIdx: bIdx })
      } else if (blk && typeof blk === 'object') {
        if ((blk.type === 'rich-text' || blk.type === 'heading') && String(blk.text || '').trim()) {
          entries.push({ text: String(blk.text).trim(), blockIdx: bIdx })
        } else if (blk.type === 'single-page' && Array.isArray(blk.items)) {
          walk(blk.items, bIdx)
        }
      }
    }
  }
  walk(ch?.paragraphs || [])
  return entries
}

/**
 * Estimates Reader auto-pagination page indices for a chapter list (mirroring
 * ReaderView's `paginateChapterAuto` at 1400 chars/page) so remapped bookmarks
 * and saved reading positions land accurately on the updated chapter/page.
 */
function estimateAutoPagesForChapters(chapters, charsPerPage = 1400) {
  const pages = []
  const chapterStarts = []

  ;(chapters || []).forEach((ch, ci) => {
    chapterStarts[ci] = pages.length
    const paragraphs = ch?.paragraphs || []
    if (ch?.fitSinglePage) {
      pages.push({ chapter: ci, blockIndices: paragraphs.map((_, idx) => idx), firstText: extractChapterTextEntries(ch)[0]?.text || '' })
      return
    }
    let curBlocks = []
    let curFirstText = ''
    let length = 0
    const flush = () => {
      if (curBlocks.length > 0) {
        pages.push({ chapter: ci, blockIndices: curBlocks, firstText: curFirstText })
        curBlocks = []
        curFirstText = ''
        length = 0
      }
    }
    paragraphs.forEach((blk, bIdx) => {
      if (blk && typeof blk === 'object' && blk.type === 'page-break') {
        flush()
        return
      }
      if (blk && typeof blk === 'object' && blk.type === 'anchor') {
        return
      }
      if (blk && typeof blk === 'object' && blk.type === 'single-page') {
        flush()
        const innerFirst = extractChapterTextEntries({ paragraphs: blk.items || [] })[0]?.text || ''
        pages.push({ chapter: ci, blockIndices: [bIdx], firstText: innerFirst })
        return
      }
      if (blk && typeof blk === 'object' && blk.type === 'image' && blk.isFullPage) {
        flush()
        pages.push({ chapter: ci, blockIndices: [bIdx], firstText: '' })
        return
      }
      const textVal =
        typeof blk === 'string'
          ? blk
          : blk && typeof blk === 'object' && (blk.type === 'rich-text' || blk.type === 'heading')
            ? String(blk.text || '')
            : ''
      const weight = textVal ? textVal.length : 220
      if (curBlocks.length > 0 && length + weight > charsPerPage) {
        flush()
      }
      if (!curFirstText && textVal.trim()) curFirstText = textVal.trim()
      curBlocks.push(bIdx)
      length += weight
    })
    flush()
    if (pages.length === chapterStarts[ci]) {
      pages.push({ chapter: ci, blockIndices: [], firstText: '' })
    }
  })

  return { pages, chapterStarts }
}

/**
 * Normalizes a `chapterOriginMap` (either a Map, plain object, or array of
 * `{ newIndex, originIndices }`) into `Map<oldChapterIndex, number[]>` mapping
 * each original chapter index to ordered candidate new chapter indices.
 */
function normalizeChapterOriginTargets(chapterOriginMap, newChapters) {
  const map = new Map()
  const addTarget = (oldIdx, newIdx) => {
    if (!Number.isInteger(oldIdx) || oldIdx < 0) return
    if (!Number.isInteger(newIdx) || newIdx < 0 || newIdx >= (newChapters?.length || 0)) return
    const list = map.get(oldIdx) || []
    if (!list.includes(newIdx)) list.push(newIdx)
    map.set(oldIdx, list)
  }

  if (chapterOriginMap instanceof Map) {
    for (const [k, v] of chapterOriginMap.entries()) {
      const oldIdx = Number(k)
      if (Array.isArray(v)) v.forEach((n) => addTarget(oldIdx, Number(n)))
      else addTarget(oldIdx, Number(v))
    }
  } else if (Array.isArray(chapterOriginMap)) {
    chapterOriginMap.forEach((entry, idx) => {
      if (entry && typeof entry === 'object' && Array.isArray(entry.originIndices)) {
        const targetIdx = Number.isInteger(entry.newIndex) ? entry.newIndex : idx
        entry.originIndices.forEach((oldIdx) => addTarget(Number(oldIdx), targetIdx))
      }
    })
  } else if (chapterOriginMap && typeof chapterOriginMap === 'object') {
    for (const [k, v] of Object.entries(chapterOriginMap)) {
      const oldIdx = Number(k)
      if (Array.isArray(v)) v.forEach((n) => addTarget(oldIdx, Number(n)))
      else addTarget(oldIdx, Number(v))
    }
  }
  return map
}

/**
 * Pure smart remapping helper for highlights, notes, bookmarks, and reading
 * position when updating an existing Library book in-place after EPUB edits.
 *
 * - Never drops or deletes any highlight, note, or bookmark.
 * - Matches quoted text via normalized whitespace search across the newly saved
 *   chapters (preferring chapters mapped from the original chapter first).
 * - Remaps non-quoted entries and bookmarks using `chapterOriginMap` (e.g. if
 *   Chapter B was merged into Chapter A, bookmarks point to Chapter A).
 * - Marks entries whose passage was deleted or heavily rewritten as
 *   `unpinned: true` so they remain safely visible in All Notes / All Highlights.
 */
export function remapAnnotationsAndPositionForChapters({
  annotations,
  savedPageIndex = 0,
  oldChapters = [],
  newChapters = [],
  chapterOriginMap = null,
}) {
  const safeNotes = Array.isArray(annotations?.notes) ? annotations.notes : []
  const safeHighlights = Array.isArray(annotations?.highlights) ? annotations.highlights : []
  const safeBookmarks = Array.isArray(annotations?.bookmarks) ? annotations.bookmarks : []
  const safeNew = Array.isArray(newChapters) ? newChapters : []
  const safeOld = Array.isArray(oldChapters) ? oldChapters : []

  const originTargets = normalizeChapterOriginTargets(chapterOriginMap, safeNew)
  const chapterEntries = safeNew.map((ch) => extractChapterTextEntries(ch))
  const chapterJoinedNorm = chapterEntries.map((entries) =>
    normalizePlainText(entries.map((e) => e.text).join(' ')),
  )
  const { pages: newPages, chapterStarts: newChapterStarts } = estimateAutoPagesForChapters(safeNew)
  const totalNewPages = Math.max(1, newPages.length)

  const buildSearchOrder = (oldChIdx) => {
    const preferred = originTargets.get(oldChIdx) || []
    const seen = new Set(preferred)
    const order = [...preferred]
    if (Number.isInteger(oldChIdx) && oldChIdx >= 0 && oldChIdx < safeNew.length && !seen.has(oldChIdx)) {
      order.push(oldChIdx)
      seen.add(oldChIdx)
    }
    for (let i = 0; i < safeNew.length; i += 1) {
      if (!seen.has(i)) order.push(i)
    }
    return order
  }

  const findQuoteLocation = (quote, oldChIdx) => {
    const cleanQuote = String(quote || '').trim()
    if (!cleanQuote) return null
    const order = buildSearchOrder(oldChIdx)
    for (const ci of order) {
      for (const entry of chapterEntries[ci] || []) {
        const hit = findNormalizedSubstringInText(entry.text, cleanQuote)
        if (hit?.matched) {
          return {
            chapterIdx: ci,
            blockIdx: entry.blockIdx,
            exactText: hit.exactText,
          }
        }
      }
    }
    // Cross-paragraph fallback (e.g., if a quote was split across two paragraphs)
    const normQuote = normalizePlainText(cleanQuote)
    if (normQuote.length >= 6) {
      const lowerQuote = normQuote.toLowerCase()
      for (const ci of order) {
        if (chapterJoinedNorm[ci]?.toLowerCase().includes(lowerQuote)) {
          return {
            chapterIdx: ci,
            blockIdx: 0,
            exactText: cleanQuote,
          }
        }
      }
    }
    return null
  }

  const findPageIndexForBlock = (chapterIdx, blockIdx) => {
    const exact = newPages.findIndex(
      (pg) => pg.chapter === chapterIdx && pg.blockIndices.includes(blockIdx),
    )
    if (exact >= 0) return exact
    return Math.max(0, newChapterStarts[chapterIdx] ?? 0)
  }

  let unpinnedHighlights = 0
  const nextHighlights = safeHighlights.map((h) => {
    if (!h || typeof h !== 'object') return h
    const oldChIdx = Number(h.chapter)
    const fallbackTitle = h.originalChapterTitle || safeOld[oldChIdx]?.title || ''
    if (h.quote && String(h.quote).trim()) {
      const found = findQuoteLocation(h.quote, oldChIdx)
      if (found) {
        const next = {
          ...h,
          chapter: found.chapterIdx,
          quote: found.exactText || h.quote,
        }
        if (safeNew[found.chapterIdx]?.sourcePath) {
          next.chapterPath = safeNew[found.chapterIdx].sourcePath
        }
        delete next.unpinned
        delete next.unpinnedReason
        return next
      }
      unpinnedHighlights += 1
      const mappedTargets = originTargets.get(oldChIdx)
      const fallbackCh = mappedTargets && mappedTargets.length > 0 ? mappedTargets[0] : -1
      return {
        ...h,
        chapter: fallbackCh,
        ...(fallbackTitle ? { originalChapterTitle: fallbackTitle } : {}),
        unpinned: true,
        unpinnedReason: 'text-edited',
      }
    }
    const mappedTargets = originTargets.get(oldChIdx)
    if (mappedTargets && mappedTargets.length > 0) {
      const destIdx = mappedTargets[0]
      const next = { ...h, chapter: destIdx }
      if (safeNew[destIdx]?.sourcePath) next.chapterPath = safeNew[destIdx].sourcePath
      delete next.unpinned
      delete next.unpinnedReason
      return next
    }
    unpinnedHighlights += 1
    return {
      ...h,
      chapter: -1,
      ...(fallbackTitle ? { originalChapterTitle: fallbackTitle } : {}),
      unpinned: true,
      unpinnedReason: 'text-edited',
    }
  })

  let unpinnedNotes = 0
  const nextNotes = safeNotes.map((n) => {
    if (!n || typeof n !== 'object') return n
    const oldChIdx = Number(n.chapter)
    const fallbackTitle = n.originalChapterTitle || safeOld[oldChIdx]?.title || ''
    if (n.quote && String(n.quote).trim()) {
      const found = findQuoteLocation(n.quote, oldChIdx)
      if (found) {
        const next = {
          ...n,
          chapter: found.chapterIdx,
          quote: found.exactText || n.quote,
        }
        if (safeNew[found.chapterIdx]?.sourcePath) {
          next.chapterPath = safeNew[found.chapterIdx].sourcePath
        }
        delete next.unpinned
        delete next.unpinnedReason
        return next
      }
      unpinnedNotes += 1
      const mappedTargets = originTargets.get(oldChIdx)
      const fallbackCh = mappedTargets && mappedTargets.length > 0 ? mappedTargets[0] : -1
      return {
        ...n,
        chapter: fallbackCh,
        ...(fallbackTitle ? { originalChapterTitle: fallbackTitle } : {}),
        unpinned: true,
        unpinnedReason: 'text-edited',
      }
    }
    const mappedTargets = originTargets.get(oldChIdx)
    if (mappedTargets && mappedTargets.length > 0) {
      const destIdx = mappedTargets[0]
      const next = { ...n, chapter: destIdx }
      if (safeNew[destIdx]?.sourcePath) next.chapterPath = safeNew[destIdx].sourcePath
      delete next.unpinned
      delete next.unpinnedReason
      return next
    }
    unpinnedNotes += 1
    return {
      ...n,
      chapter: -1,
      ...(fallbackTitle ? { originalChapterTitle: fallbackTitle } : {}),
      unpinned: true,
      unpinnedReason: 'text-edited',
    }
  })

  let unpinnedBookmarks = 0
  const nextBookmarks = safeBookmarks.map((bm) => {
    if (!bm || typeof bm !== 'object') return bm
    const oldChIdx = Number.isInteger(bm.chapterIndex) ? bm.chapterIndex : Number(bm.chapter)
    const cleanAnchor = String(bm.anchorSnippet || bm.snippet || '').trim()
    // 1. Try matching bookmark anchorSnippet/snippet directly in new chapters (preferring mapped origin first)
    if (cleanAnchor.length >= 6 && cleanAnchor !== bm.chapterTitle) {
      const found = findQuoteLocation(cleanAnchor, oldChIdx)
      if (found) {
        const newCh = safeNew[found.chapterIdx]
        const nextPage = findPageIndexForBlock(found.chapterIdx, found.blockIdx)
        const chHref = newCh?.sourcePath || ''
        const next = {
          ...bm,
          chapter: found.chapterIdx,
          chapterIndex: found.chapterIdx,
          chapterTitle: newCh?.title || bm.chapterTitle || `Chapter ${found.chapterIdx + 1}`,
          page: nextPage,
          pageIndex: nextPage,
          ...(found.exactText ? { anchorSnippet: normalizeBookmarkSnippet(found.exactText, 100) } : {}),
        }
        if (chHref) {
          next.chapterPath = chHref
          next.chapterHref = chHref
        }
        delete next.unpinned
        delete next.unpinnedReason
        return next
      }
    }
    // 2. Remap via chapter-origin map (e.g., Chapter B merged into Chapter A -> points to Chapter A)
    const mappedTargets = originTargets.get(oldChIdx)
    if (mappedTargets && mappedTargets.length > 0) {
      const destIdx = mappedTargets[0]
      const newCh = safeNew[destIdx]
      const startPage = Math.max(0, newChapterStarts[destIdx] ?? 0)
      const chHref = newCh?.sourcePath || ''
      const next = {
        ...bm,
        chapter: destIdx,
        chapterIndex: destIdx,
        chapterTitle: newCh?.title || bm.chapterTitle || `Chapter ${destIdx + 1}`,
        page: startPage,
        pageIndex: startPage,
      }
      if (chHref) {
        next.chapterPath = chHref
        next.chapterHref = chHref
      }
      delete next.unpinned
      delete next.unpinnedReason
      return next
    }
    // 3. Fallback: keep bookmark safely if chapter was deleted
    unpinnedBookmarks += 1
    const safePage = Math.min(Math.max(0, Number(bm.page ?? bm.pageIndex) || 0), totalNewPages - 1)
    return {
      ...bm,
      chapter: -1,
      chapterIndex: -1,
      page: safePage,
      pageIndex: safePage,
      unpinned: true,
      unpinnedReason: 'text-edited',
    }
  })

  // Remap saved reading position cleanly
  let nextSavedPageIndex = Math.max(0, Math.floor(Number(savedPageIndex) || 0))
  if (nextSavedPageIndex > 0 && safeOld.length > 0) {
    const { pages: oldPages } = estimateAutoPagesForChapters(safeOld)
    const oldPg = oldPages[Math.min(nextSavedPageIndex, Math.max(0, oldPages.length - 1))]
    if (oldPg) {
      let remappedPos = -1
      if (oldPg.firstText && oldPg.firstText.length >= 10) {
        const hit = findQuoteLocation(oldPg.firstText.slice(0, 72), oldPg.chapter)
        if (hit) remappedPos = findPageIndexForBlock(hit.chapterIdx, hit.blockIdx)
      }
      if (remappedPos < 0) {
        const mapped = originTargets.get(oldPg.chapter)
        if (mapped && mapped.length > 0) {
          remappedPos = Math.max(0, newChapterStarts[mapped[0]] ?? 0)
        }
      }
      nextSavedPageIndex =
        remappedPos >= 0 ? remappedPos : Math.min(nextSavedPageIndex, totalNewPages - 1)
    } else {
      nextSavedPageIndex = Math.min(nextSavedPageIndex, totalNewPages - 1)
    }
  } else {
    nextSavedPageIndex = Math.min(nextSavedPageIndex, totalNewPages - 1)
  }

  return {
    annotations: {
      notes: nextNotes,
      highlights: nextHighlights,
      bookmarks: nextBookmarks,
    },
    savedPageIndex: nextSavedPageIndex,
    stats: {
      highlightsCount: nextHighlights.length,
      notesCount: nextNotes.length,
      bookmarksCount: nextBookmarks.length,
      unpinnedHighlights,
      unpinnedNotes,
      unpinnedBookmarks,
      totalUnpinned: unpinnedHighlights + unpinnedNotes + unpinnedBookmarks,
    },
  }
}

export function remapBookAnnotationsInStorage(
  bookId,
  { oldChapters = [], newChapters = [], chapterOriginMap = null } = {},
) {
  const emptyStats = {
    highlightsCount: 0,
    notesCount: 0,
    bookmarksCount: 0,
    unpinnedHighlights: 0,
    unpinnedNotes: 0,
    unpinnedBookmarks: 0,
    totalUnpinned: 0,
  }
  if (!bookId || typeof localStorage === 'undefined') return emptyStats

  try {
    const rawAnnots = localStorage.getItem(READER_ANNOTATIONS_KEY)
    const allAnnots = rawAnnots ? JSON.parse(rawAnnots) : {}
    const bookAnnots = allAnnots?.[bookId] || { notes: [], highlights: [], bookmarks: [] }

    const rawPositions = localStorage.getItem(READER_POSITIONS_KEY)
    const allPositions = rawPositions ? JSON.parse(rawPositions) : {}
    const savedPos = Number(allPositions?.[bookId]) || 0

    const hasAnyAnnots =
      (Array.isArray(bookAnnots.notes) && bookAnnots.notes.length > 0) ||
      (Array.isArray(bookAnnots.highlights) && bookAnnots.highlights.length > 0) ||
      (Array.isArray(bookAnnots.bookmarks) && bookAnnots.bookmarks.length > 0)

    if (!hasAnyAnnots && savedPos <= 0) {
      return emptyStats
    }

    const remapped = remapAnnotationsAndPositionForChapters({
      annotations: bookAnnots,
      savedPageIndex: savedPos,
      oldChapters,
      newChapters,
      chapterOriginMap,
    })

    if (hasAnyAnnots) {
      allAnnots[bookId] = remapped.annotations
      localStorage.setItem(READER_ANNOTATIONS_KEY, JSON.stringify(allAnnots))
    }
    if (savedPos > 0) {
      allPositions[bookId] = remapped.savedPageIndex
      localStorage.setItem(READER_POSITIONS_KEY, JSON.stringify(allPositions))
    }
    // Clear stale position anchor on structural EPUB update so remapped page index takes effect
    try {
      const rawAnchors = localStorage.getItem(READER_POSITION_ANCHORS_KEY)
      if (rawAnchors) {
        const allAnchors = JSON.parse(rawAnchors)
        if (allAnchors && typeof allAnchors === 'object' && bookId in allAnchors) {
          delete allAnchors[bookId]
          localStorage.setItem(READER_POSITION_ANCHORS_KEY, JSON.stringify(allAnchors))
        }
      }
    } catch {
      /* Ignore storage restrictions. */
    }
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new Event('village-data-dirty'))
    }
    return remapped.stats
  } catch {
    return emptyStats
  }
}

/* ==========================================================================
 * Content-Anchored Bookmarks & Reading Position Resolution
 * ========================================================================== */

const pageNormTextCache = new WeakMap()

export function normalizeBookmarkSnippet(raw, maxLen = 100) {
  const norm = normalizePlainText(raw)
  if (!norm) return ''
  return maxLen > 0 && norm.length > maxLen ? norm.slice(0, maxLen).trim() : norm
}

export function extractPagePlainText(page) {
  if (!page || !Array.isArray(page.paragraphs)) return ''
  const parts = []
  const walk = (items) => {
    for (const blk of items || []) {
      if (typeof blk === 'string') {
        const clean = blk.trim()
        if (clean) parts.push(clean)
      } else if (blk && typeof blk === 'object') {
        if ((blk.type === 'rich-text' || blk.type === 'heading') && String(blk.text || '').trim()) {
          parts.push(String(blk.text).trim())
        } else if (blk.type === 'single-page' && Array.isArray(blk.items)) {
          walk(blk.items)
        }
      }
    }
  }
  walk(page.paragraphs)
  return parts.join(' ')
}

function getPageNormalizedText(page) {
  if (!page || typeof page !== 'object') return ''
  if (typeof page._normText === 'string') return page._normText
  const cached = pageNormTextCache.get(page)
  if (cached !== undefined) return cached
  const norm = normalizePlainText(extractPagePlainText(page))
  pageNormTextCache.set(page, norm)
  return norm
}

function normalizeChapterTitleForMatch(title) {
  return normalizePlainText(title)
    .toLowerCase()
    .replace(/^(?:chapter|ch\.?)\s*\d+\s*[:.\-–—]?\s*/i, '')
    .trim()
}

/**
 * Builds a stable, content-anchored bookmark record (JSON-serializable for
 * localStorage, manual Export/Import backups, and Google Drive sync).
 */
export function buildBookmarkAnchorRecord({
  id,
  pageIndex = 0,
  chapterIndex = 0,
  chapter = null,
  page = null,
  createdAt = Date.now(),
}) {
  const safePageIdx = Math.max(0, Math.floor(Number(pageIndex) || 0))
  const safeChIdx = Math.max(0, Math.floor(Number(chapterIndex) || 0))
  const chapterHref = String(chapter?.sourcePath || '').trim()
  const chapterTitle = String(chapter?.title || `Chapter ${safeChIdx + 1}`).trim()
  const pageText =
    typeof page?.topSnippet === 'string' && page.topSnippet
      ? page.topSnippet
      : extractPagePlainText(page)
  const anchorSnippet = normalizeBookmarkSnippet(pageText, 100)
  const displaySnippet = (pageText || chapterTitle).replace(/\s+/g, ' ').trim().slice(0, 72)
  const charOffset = Number.isFinite(Number(page?.charOffset))
    ? Math.max(0, Math.floor(Number(page.charOffset)))
    : 0
  const chapterProgress = Number.isFinite(Number(page?.chapterProgress))
    ? Math.min(1, Math.max(0, Math.round(Number(page.chapterProgress) * 10000) / 10000))
    : 0

  return {
    id,
    chapterIndex: safeChIdx,
    ...(chapterHref ? { chapterHref, chapterPath: chapterHref } : {}),
    chapterTitle,
    anchorSnippet,
    charOffset,
    chapterProgress,
    page: safePageIdx,
    pageIndex: safePageIdx,
    chapter: safeChIdx,
    snippet: displaySnippet,
    createdAt,
  }
}

/**
 * Dynamically resolves a content-anchored bookmark (or reading position anchor,
 * or legacy page-only bookmark) to its exact current 0-based page index inside
 * the active `bookPages` layout.
 *
 * Resolution order:
 *  1. Resolve target chapter(s) via `chapterHref`, `chapterIndex`/`chapter`,
 *     and `chapterTitle` (supporting backward compatibility for old bookmarks).
 *  2. Match `anchorSnippet` (or legacy `snippet`) inside the chapter's pages
 *     (trying full normalized snippet, then leading 48/28-char prefix in case a
 *     page break splits the snippet after resizing/font changes).
 *  3. Fall back to `charOffset` within the resolved chapter.
 *  4. Fall back to `chapterProgress` (0..1) within the resolved chapter.
 *  5. Fall back to the start page of the matched chapter, and finally to the
 *     clamped fallback `page` / `pageIndex` hint.
 */
export function resolveBookmarkToPageIndex(bookmark, { chapters = [], bookPages = [], chapterStarts = [] } = {}) {
  if (!bookmark || bookmark.unpinned || !Array.isArray(bookPages) || bookPages.length === 0) {
    return -1
  }

  const totalChapters = Array.isArray(chapters) ? chapters.length : 0
  const safeStarts = Array.isArray(chapterStarts) ? chapterStarts : []

  const getChapterPageRange = (ci) => {
    if (!Number.isInteger(ci) || ci < 0 || ci >= totalChapters) return null
    let start = typeof safeStarts[ci] === 'number' ? safeStarts[ci] : -1
    if (start < 0 || bookPages[start]?.chapter !== ci) {
      start = bookPages.findIndex((pg) => pg.chapter === ci)
    }
    if (start < 0) return null
    let end = start
    while (end < bookPages.length && bookPages[end]?.chapter === ci) {
      end += 1
    }
    return { start, end }
  }

  // Step 1: Collect candidate chapters in priority order
  const candidateChapters = []
  const addCandidate = (ci) => {
    if (Number.isInteger(ci) && ci >= 0 && ci < totalChapters && !candidateChapters.includes(ci)) {
      candidateChapters.push(ci)
    }
  }

  const rawHref = String(bookmark.chapterHref || bookmark.chapterPath || '').trim().toLowerCase()
  if (rawHref) {
    chapters.forEach((ch, ci) => {
      if (String(ch?.sourcePath || '').trim().toLowerCase() === rawHref) {
        addCandidate(ci)
      }
    })
  }

  const rawTitle = String(bookmark.chapterTitle || '').trim()
  const normRawTitle = normalizePlainText(rawTitle).toLowerCase()
  const strippedRawTitle = normalizeChapterTitleForMatch(rawTitle)

  const rawChIdx = Number.isInteger(bookmark.chapterIndex)
    ? bookmark.chapterIndex
    : Number.isInteger(bookmark.chapter)
      ? bookmark.chapter
      : -1

  if (rawChIdx >= 0 && rawChIdx < totalChapters) {
    const chAtIdxTitle = normalizePlainText(chapters[rawChIdx]?.title || '').toLowerCase()
    // If chapterTitle is present and matches chapter at rawChIdx (or no title mismatch), prioritize rawChIdx
    if (!normRawTitle || !chAtIdxTitle || chAtIdxTitle === normRawTitle) {
      addCandidate(rawChIdx)
    }
  }

  // Match chapters by exact chapterTitle (essential for legacy bookmarks after layout/chapter shifts)
  if (normRawTitle) {
    chapters.forEach((ch, ci) => {
      const chTitleNorm = normalizePlainText(ch?.title || '').toLowerCase()
      if (chTitleNorm && chTitleNorm === normRawTitle) {
        addCandidate(ci)
      }
    })
    if (strippedRawTitle && strippedRawTitle.length >= 2) {
      chapters.forEach((ch, ci) => {
        if (normalizeChapterTitleForMatch(ch?.title || '') === strippedRawTitle) {
          addCandidate(ci)
        }
      })
    }
  }

  // Still include rawChIdx as a fallback candidate even if chapter was renamed
  if (rawChIdx >= 0 && rawChIdx < totalChapters) {
    addCandidate(rawChIdx)
  }

  // Step 2: Match anchorSnippet / legacy snippet within candidate chapters
  const rawAnchor = String(bookmark.anchorSnippet || bookmark.snippet || '').trim()
  const normAnchor = normalizePlainText(rawAnchor)
  const lowerAnchor = normAnchor.toLowerCase()
  const anchorIsUsable =
    lowerAnchor.length >= 6 && lowerAnchor !== normRawTitle

  const findSnippetInChapter = (ci) => {
    const range = getChapterPageRange(ci)
    if (!range) return -1
    if (range.end - range.start === 1) return range.start

    const needles = [lowerAnchor]
    if (lowerAnchor.length > 52) needles.push(lowerAnchor.slice(0, 48).trim())
    if (lowerAnchor.length > 30) needles.push(lowerAnchor.slice(0, 28).trim())

    for (const needle of needles) {
      if (!needle || needle.length < 6) continue
      for (let p = range.start; p < range.end; p += 1) {
        const pageNormLower = getPageNormalizedText(bookPages[p]).toLowerCase()
        if (pageNormLower && pageNormLower.includes(needle)) {
          return p
        }
      }
    }
    return -1
  }

  if (anchorIsUsable && candidateChapters.length > 0) {
    for (const ci of candidateChapters) {
      const foundPage = findSnippetInChapter(ci)
      if (foundPage >= 0) return foundPage
    }
  }

  const primaryCi = candidateChapters.length > 0 ? candidateChapters[0] : -1
  const primaryRange = primaryCi >= 0 ? getChapterPageRange(primaryCi) : null

  // Step 3: Fall back to charOffset within the matched chapter
  const hasCharOffset =
    bookmark.charOffset !== undefined &&
    bookmark.charOffset !== null &&
    Number.isFinite(Number(bookmark.charOffset)) &&
    Number(bookmark.charOffset) >= 0

  if (primaryRange && hasCharOffset) {
    const targetOffset = Math.floor(Number(bookmark.charOffset))
    let bestPage = primaryRange.start
    for (let p = primaryRange.start; p < primaryRange.end; p += 1) {
      const pg = bookPages[p]
      const startOff = Number(pg?.charOffset)
      const endOff = Number(pg?.charEndOffset)
      if (Number.isFinite(startOff) && Number.isFinite(endOff)) {
        if (targetOffset >= startOff && targetOffset < endOff) {
          return p
        }
        if (startOff <= targetOffset) {
          bestPage = p
        }
      }
    }
    if (Number.isFinite(Number(bookPages[bestPage]?.charOffset))) {
      return bestPage
    }
  }

  // Step 4: Fall back to chapterProgress (0..1) within the matched chapter
  const hasProgress =
    bookmark.chapterProgress !== undefined &&
    bookmark.chapterProgress !== null &&
    Number.isFinite(Number(bookmark.chapterProgress)) &&
    Number(bookmark.chapterProgress) >= 0

  if (primaryRange && hasProgress) {
    const span = primaryRange.end - primaryRange.start
    if (span <= 1) return primaryRange.start
    const clampedProg = Math.min(1, Math.max(0, Number(bookmark.chapterProgress)))
    return primaryRange.start + Math.min(span - 1, Math.round(clampedProg * (span - 1)))
  }

  // Step 5: Legacy fallback — if no candidate chapter matched yet, try fuzzy title substring + snippet
  if (candidateChapters.length === 0 && normRawTitle) {
    for (let ci = 0; ci < totalChapters; ci += 1) {
      const chTitleNorm = normalizePlainText(chapters[ci]?.title || '').toLowerCase()
      if (chTitleNorm && (chTitleNorm.includes(normRawTitle) || normRawTitle.includes(chTitleNorm))) {
        if (anchorIsUsable) {
          const hit = findSnippetInChapter(ci)
          if (hit >= 0) return hit
        }
        const range = getChapterPageRange(ci)
        if (range) return range.start
      }
    }
  }

  // Step 6: Start of primary matched chapter
  if (primaryRange) {
    return primaryRange.start
  }

  // Step 7: Final fallback to stored page / pageIndex hint (clamped)
  const hint = Number.isInteger(bookmark.page)
    ? bookmark.page
    : Number.isInteger(bookmark.pageIndex)
      ? bookmark.pageIndex
      : -1
  if (hint >= 0) {
    return Math.min(hint, bookPages.length - 1)
  }
  return -1
}

export function loadSavedPositionAnchor(bookId) {
  if (!bookId || typeof localStorage === 'undefined') return null
  try {
    const raw = localStorage.getItem(READER_POSITION_ANCHORS_KEY)
    const all = raw ? JSON.parse(raw) : {}
    const entry = all?.[bookId]
    return entry && typeof entry === 'object' ? entry : null
  } catch {
    return null
  }
}

export function saveBookPositionAnchor(bookId, anchor) {
  if (!bookId || !anchor || typeof anchor !== 'object' || typeof localStorage === 'undefined') return
  try {
    const raw = localStorage.getItem(READER_POSITION_ANCHORS_KEY)
    const all = raw ? JSON.parse(raw) : {}
    all[bookId] = {
      chapterIndex: Number.isInteger(anchor.chapterIndex) ? anchor.chapterIndex : 0,
      ...(anchor.chapterHref ? { chapterHref: anchor.chapterHref } : {}),
      chapterTitle: String(anchor.chapterTitle || ''),
      anchorSnippet: normalizeBookmarkSnippet(anchor.anchorSnippet || '', 100),
      charOffset: Math.max(0, Math.floor(Number(anchor.charOffset) || 0)),
      chapterProgress: Math.min(1, Math.max(0, Math.round((Number(anchor.chapterProgress) || 0) * 10000) / 10000)),
      page: Math.max(0, Math.floor(Number(anchor.page) || 0)),
    }
    localStorage.setItem(READER_POSITION_ANCHORS_KEY, JSON.stringify(all))
  } catch {
    /* Ignore storage restrictions. */
  }
}
