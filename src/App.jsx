import { useCallback, useEffect, useRef, useState } from 'react'
import {
  classifyBackupFsError,
  clearBackupFolderHandle,
  ensureDirectoryWritePermission,
  formatBackupFilename,
  isDirectoryPickerSupported,
  isSaveFilePickerSupported,
  loadBackupNamingMode,
  loadSavedBackupFolderHandle,
  pickBackupFolder,
  pickSaveAsFileHandle,
  saveBackupNamingMode,
  triggerStandardBackupDownload,
  writeBackupToDirectory,
  writeBackupToFileHandle,
} from './backupFolder.js'
import { importBookFile } from './bookImport.js'
import {
  canSilentlyRefreshGoogleDrive,
  disconnectGoogleDrive,
  formatGoogleDriveError,
  getGoogleDriveAuthState,
  isGoogleDriveTokenValid,
  markLocalDataDirty,
  requestGoogleDriveToken,
  restoreGoogleDriveSession,
  syncWithGoogleDrive,
} from './googleDriveSync.js'
import { isCapacitorAndroid } from './platform.js'
import { UpdateBanner } from './UpdateBanner.jsx'
import {
  IDB_HEAVY_KEYS,
  clearAllAppData,
  clearBookReaderCache,
  idbGetAll,
  idbSet,
  loadHeavyKey,
  loadPdfLibrary,
  normalizePdfRecord,
  remapBookAnnotationsInStorage,
  saveEpubFileRecord,
  savePdfLibrary,
} from './storage.js'
import {
  books,
  defaultShelves,
  normalizeGenres,
  parseGenres,
  shelfLabel,
  sortBooks,
  sortOptions,
  views,
} from './books.js'
import { CoverArt, CoverPicker, coverFrameClass } from './CoverArt.jsx'
import { ExportMenu } from './ExportMenu.jsx'
import {
  BOOK_EXPORT_FORMATS,
  LIST_DATA_EXPORT_FORMATS,
  allShelvesToExportData,
  exportDocument,
  exportStructuredList,
  libraryBookToExportDoc,
  shelfToExportData,
} from './exporters.js'
import { FontPicker, PixelPicker } from './FontPicker.jsx'
import {
  BrandBook,
  PixelAlert,
  PixelArrow,
  PixelBin,
  PixelBook,
  PixelCheck,
  PixelGear,
  PixelHourglass,
  PixelMoon,
  PixelPencil,
  PixelSun,
  PixelSync,
} from './icons.jsx'
import { ConvertEditView } from './ConvertEditView.jsx'
import { PdfLibraryView } from './PdfLibraryView.jsx'
import { PixelCheckboxIcon, saveCheckboxStyle, useCheckboxStyle } from './PixelCheckbox.jsx'
import {
  ContextDeleteItem,
  PixelContextMenu,
  useItemContextTrigger,
} from './PixelContextMenu.jsx'
import { PixelWindow } from './PixelWindow.jsx'
import {
  ReaderView,
  READER_FONTS,
  READER_PAPERS,
  loadReaderPrefs,
  saveReaderPrefs,
} from './ReaderView.jsx'
import { ReadingListsView } from './ReadingListsView.jsx'
import { StudyView } from './StudyView.jsx'
import {
  formatTimestamp,
  loadTimeFormat,
  saveTimeFormat,
  useTimeFormat,
} from './timeFormat.js'
import { TrackerView, loadDailyGoal, saveDailyGoal } from './TrackerView.jsx'
import { WritingView } from './WritingView.jsx'

const TABS = [
  { id: 'shelves', label: 'Bookshelves' },
  { id: 'lists', label: 'Reading Lists' },
  { id: 'tracker', label: 'Tracker' },
  { id: 'reader', label: 'Reader' },
  { id: 'writing', label: 'Writing' },
  { id: 'study', label: 'Study' },
  { id: 'convert', label: 'Convert & Edit' },
]

const SHELVES_KEY = 'pink-shelf-shelves'
const ACTIVE_SHELF_KEY = 'pink-shelf-active'
const LIBRARY_SECTION_KEY = 'pink-shelf-library-section'
const SECTION_NAV_KEY = 'pink-shelf-section-nav'
const SORT_KEY = 'pink-shelf-sort'
const CUSTOM_ORDER_KEY = 'pink-shelf-custom-order'
const BOOK_COVERS_KEY = 'pink-shelf-book-covers'
const BOOK_EDITS_KEY = 'pink-shelf-book-edits'
const BOOK_DELETED_KEY = 'pink-shelf-book-deleted'
const CUSTOM_BOOKS_KEY = 'pink-shelf-custom-books'
const PALETTE_KEY = 'pink-shelf-palette'

const PALETTES = [
  { id: 'sakura', label: 'Sakura Pink', swatch: '#e8acc4' },
  { id: 'berry', label: 'Dusty Rose', swatch: '#dca0b2' },
  { id: 'peach', label: 'Peach Cream', swatch: '#f2b99b' },
  { id: 'butter', label: 'Honey Butter', swatch: '#f3de9c' },
  { id: 'matcha', label: 'Matcha Mint', swatch: '#9ad4b8' },
  { id: 'sky', label: 'Cloud Blue', swatch: '#add7f5' },
  { id: 'periwinkle', label: 'Periwinkle Mist', swatch: '#ced4f2' },
  { id: 'lavender', label: 'Lavender Dusk', swatch: '#c6a8eb' },
]

function loadCustomBooks() {
  try {
    const raw = localStorage.getItem(CUSTOM_BOOKS_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function loadPalette() {
  try {
    const saved = localStorage.getItem(PALETTE_KEY)
    if (PALETTES.some((item) => item.id === saved)) return saved
  } catch {
    /* Fall back to default palette. */
  }
  return 'sakura'
}

function loadSectionNav() {
  try {
    const saved = localStorage.getItem(SECTION_NAV_KEY)
    if (saved === 'default' || saved === 'remember') return saved
  } catch {
    /* Fall back to staying on last opened item. */
  }
  return 'remember'
}

function loadLibrarySection() {
  try {
    const saved = localStorage.getItem(LIBRARY_SECTION_KEY)
    if (saved === 'pdfs' || saved === 'books') return saved
  } catch {
    /* Fall back to books overview. */
  }
  return 'books'
}

function loadActiveShelf(shelvesList) {
  try {
    const saved = localStorage.getItem(ACTIVE_SHELF_KEY)
    if (!saved) return null
    if (saved === 'all' || shelvesList.some((item) => item.id === saved)) {
      return saved
    }
  } catch {
    /* Fall back to overview. */
  }
  return null
}

const SHELF_TONES = [
  'pink',
  'berry',
  'rosewood',
  'red',
  'orange',
  'peach',
  'cream',
  'yellow',
  'butter',
  'sage',
  'green',
  'mint',
  'sky',
  'blue',
  'periwinkle',
  'purple',
  'tan',
  'brown',
  'white',
  'charcoal',
  'black',
]
const ORDERED_BOOK_STATUSES = ['Unread', 'Reading', 'Finished']
const BOOK_EDIT_STATUSES = ['Unread', 'Reading', 'Finished']
const CLEAN_SLATE_KEY = 'pink-shelf-clean-slate-v1'
const RATING_OPTIONS = [
  '—',
  ...Array.from({ length: 41 }, (_, i) => (1 + i * 0.1).toFixed(1)),
]

function loadBookCovers() {
  try {
    const raw = localStorage.getItem(BOOK_COVERS_KEY)
    const parsed = raw ? JSON.parse(raw) : {}
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function loadBookEdits() {
  try {
    const raw = localStorage.getItem(BOOK_EDITS_KEY)
    const parsed = raw ? JSON.parse(raw) : {}
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function loadDeletedBooks() {
  try {
    const raw = localStorage.getItem(BOOK_DELETED_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function loadShelves() {
  try {
    const raw = localStorage.getItem(SHELVES_KEY)
    if (!raw) return defaultShelves
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) {
      return parsed.filter((item) => item && typeof item.id === 'string' && typeof item.label === 'string' && item.id !== 'all')
    }
  } catch {
    /* Fall back to default shelves. */
  }
  return defaultShelves
}

function loadSortState() {
  try {
    const raw = localStorage.getItem(SORT_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed.sortBy === 'string' && (parsed.sortDir === 'asc' || parsed.sortDir === 'desc')) {
        return parsed
      }
    }
  } catch {
    /* Fall back to default sort. */
  }
  return { sortBy: 'custom', sortDir: 'asc' }
}

function loadCustomOrder() {
  const defaultIds = [...books, ...loadCustomBooks()].map((book) => book.id)
  try {
    const raw = localStorage.getItem(CUSTOM_ORDER_KEY)
    if (!raw) return defaultIds
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) {
      const known = parsed.filter((id) => defaultIds.includes(id))
      const missing = defaultIds.filter((id) => !known.includes(id))
      return [...known, ...missing]
    }
  } catch {
    /* Fall back to default book order. */
  }
  return defaultIds
}

function formatSyncTimestamp(ts, timeFormat = loadTimeFormat()) {
  return formatTimestamp(ts, timeFormat, { todayPrefix: false, separator: ', ' })
}

function formatSyncBytes(bytes) {
  const n = Number(bytes) || 0
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`
  if (n >= 1024) return `${Math.round(n / 1024)} KB`
  return `${n} B`
}

function formatSyncProgress(event) {
  if (!event || typeof event !== 'object') return null
  if (event.stage === 'scanning-files') {
    return { label: event.message || 'Checking existing files in Google Drive…', percent: null }
  }
  if (event.stage === 'uploading-asset') {
    const total = Math.max(1, Number(event.total) || 1)
    const index = Math.min(total, Math.max(1, Number(event.index) || 1))
    const name = event.fileName ? ` (${event.fileName})` : ''
    return {
      label: `Uploading file ${index} of ${total}${name}…`,
      percent: Math.round(((index - 1) / total) * 90),
    }
  }
  if (event.stage === 'upload-chunk') {
    const totalBytes = Math.max(1, Number(event.totalBytes) || 1)
    const loadedBytes = Math.min(totalBytes, Number(event.loadedBytes) || 0)
    const ratio = loadedBytes / totalBytes
    const fileLabel = event.fileName || 'large file'
    const byteLabel = `${formatSyncBytes(loadedBytes)} / ${formatSyncBytes(totalBytes)}`
    if (event.index && event.total) {
      const pct = Math.round((((event.index - 1) + ratio) / event.total) * 90)
      return {
        label: `Uploading file ${event.index} of ${event.total} (${fileLabel} · ${byteLabel})…`,
        percent: pct,
      }
    }
    return {
      label: `Uploading ${fileLabel} (${byteLabel})…`,
      percent: Math.round(ratio * 95),
    }
  }
  if (event.stage === 'uploading-data') {
    return { label: 'Saving hongakure-data.json…', percent: 95 }
  }
  if (event.stage === 'downloading-data') {
    return { label: 'Reading hongakure-data.json from Google Drive…', percent: 10 }
  }
  if (event.stage === 'downloading-assets') {
    return {
      label: event.message || `Downloading ${event.total || ''} files from Google Drive…`,
      percent: 15,
    }
  }
  if (event.stage === 'downloading-asset') {
    const total = Math.max(1, Number(event.total) || 1)
    const index = Math.min(total, Math.max(1, Number(event.index) || 1))
    const name = event.fileName ? ` (${event.fileName})` : ''
    return {
      label: `Downloading file ${index} of ${total}${name}…`,
      percent: Math.round(15 + (index / total) * 75),
    }
  }
  if (event.stage === 'applying') {
    return { label: event.message || 'Applying synced data to this device…', percent: 96 }
  }
  return { label: event.message || 'Syncing with Google Drive…', percent: null }
}

function formatConflictSummary(summary) {
  if (!summary || typeof summary !== 'object') return 'No data summary available'
  const parts = []
  if (summary.books > 0) parts.push(`${summary.books} ${summary.books === 1 ? 'book' : 'books'}`)
  if (summary.pdfs > 0) parts.push(`${summary.pdfs} ${summary.pdfs === 1 ? 'PDF' : 'PDFs'}`)
  if (summary.shelves > 0) parts.push(`${summary.shelves} ${summary.shelves === 1 ? 'shelf' : 'shelves'}`)
  if (summary.notebooks > 0) {
    parts.push(`${summary.notebooks} ${summary.notebooks === 1 ? 'notebook' : 'notebooks'}`)
  }
  if (summary.readingLists > 0) {
    parts.push(`${summary.readingLists} ${summary.readingLists === 1 ? 'reading list' : 'reading lists'}`)
  }
  if (summary.customFonts > 0) {
    parts.push(`${summary.customFonts} ${summary.customFonts === 1 ? 'font' : 'fonts'}`)
  }
  if (summary.studyExams > 0) {
    parts.push(`${summary.studyExams} ${summary.studyExams === 1 ? 'exam' : 'exams'}`)
  }
  const otherStudyCount =
    (summary.studyClasses || 0) +
    (summary.studyItems || 0) +
    (summary.studyTasks || 0) +
    (summary.studyNotes || 0) +
    (summary.studyBlocks || 0)
  if (otherStudyCount > 0) {
    parts.push(`${otherStudyCount} ${otherStudyCount === 1 ? 'study item' : 'study items'}`)
  }
  if (summary.assets > 0) {
    parts.push(`${summary.assets} ${summary.assets === 1 ? 'file' : 'files'}`)
  }
  return parts.length > 0 ? parts.join(' · ') : 'No books, shelves, or notebooks yet'
}

export default function App() {
  const [theme, setTheme] = useState(() =>
    document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
  )
  const [palette, setPalette] = useState(loadPalette)
  const timeFormat = useTimeFormat()
  const cbStyle = useCheckboxStyle()
  const [sectionNav, setSectionNav] = useState(loadSectionNav)
  const [sectionResetTick, setSectionResetTick] = useState(0)
  const [tab, setTab] = useState('shelves')
  const [librarySection, setLibrarySection] = useState(() =>
    loadSectionNav() === 'remember' ? loadLibrarySection() : 'books',
  )
  const [shelves, setShelves] = useState(loadShelves)
  const [activeShelf, setActiveShelf] = useState(() =>
    loadSectionNav() === 'remember' ? loadActiveShelf(loadShelves()) : null,
  )
  const [pdfLibrary, setPdfLibrary] = useState([])
  const [filterStatus, setFilterStatus] = useState('All')
  const [filterGenre, setFilterGenre] = useState('All')
  const [genreMenuOpen, setGenreMenuOpen] = useState(false)
  const [shelfSearch, setShelfSearch] = useState('')
  const [bookSearch, setBookSearch] = useState('')
  const [view, setView] = useState('medium')
  const [sortState, setSortState] = useState(loadSortState)
  const [customOrder, setCustomOrder] = useState(loadCustomOrder)
  const [selected, setSelected] = useState(null)
  const [activeBookId, setActiveBookId] = useState(() => books[0]?.id ?? null)
  const [contextMenu, setContextMenu] = useState(null)
  const [shelfDialog, setShelfDialog] = useState(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [resetStep, setResetStep] = useState(0)
  const [bookCovers, setBookCovers] = useState(loadBookCovers)
  const [bookEdits, setBookEdits] = useState(loadBookEdits)
  const [customBooks, setCustomBooks] = useState(loadCustomBooks)
  const idbHydrated = useRef(false)
  const [addBookDialog, setAddBookDialog] = useState(null)
  const [importStatus, setImportStatus] = useState('')
  const [importError, setImportError] = useState('')
  const [backupStatus, setBackupStatus] = useState('')
  const [backupError, setBackupError] = useState(null)
  const [backupBusy, setBackupBusy] = useState(false)
  const [backupFolderHandle, setBackupFolderHandle] = useState(null)
  const [backupNamingMode, setBackupNamingMode] = useState(loadBackupNamingMode)
  const dirPickerSupported = isDirectoryPickerSupported()
  const savePickerSupported = isSaveFilePickerSupported()
  const [dailyGoal, setDailyGoal] = useState(loadDailyGoal)
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  )
  const [driveAuth, setDriveAuth] = useState(getGoogleDriveAuthState)
  const [syncBusy, setSyncBusy] = useState(false)
  const [syncStatus, setSyncStatus] = useState('')
  const [syncError, setSyncError] = useState('')
  const [syncProgress, setSyncProgress] = useState(null)
  const [syncConflict, setSyncConflict] = useState(null)
  const [quickSyncBadge, setQuickSyncBadge] = useState('idle') // 'idle' | 'success' | 'error'
  const [quickSyncToast, setQuickSyncToast] = useState('')
  const quickSyncBadgeTimerRef = useRef(null)
  const quickSyncToastTimerRef = useRef(null)
  const [lastSyncedAt, setLastSyncedAt] = useState(() => getGoogleDriveAuthState().lastSyncedAt)
  const [installPrompt, setInstallPrompt] = useState(null)
  const syncTimerRef = useRef(null)
  const syncBusyRef = useRef(false)
  const syncConflictRef = useRef(null)
  const [editingCover, setEditingCover] = useState(false)
  const [bookEdit, setBookEdit] = useState(null)
  const [deletedBooks, setDeletedBooks] = useState(loadDeletedBooks)
  const [readerPrefs, setReaderPrefs] = useState(loadReaderPrefs)

  function updateReaderPref(patch) {
    setReaderPrefs((prev) => {
      const next = { ...prev, ...patch }
      saveReaderPrefs(next)
      return next
    })
  }

  useEffect(() => {
    let active = true
    async function initStorage() {
      // One-time clean slate wipe for pre-launch testing data
      try {
        if (localStorage.getItem(CLEAN_SLATE_KEY) !== 'done') {
          await clearAllAppData(false)
          localStorage.setItem(CLEAN_SLATE_KEY, 'done')
          if (!active) return
          setShelves([])
          setCustomBooks([])
          setPdfLibrary([])
          setBookCovers({})
          setBookEdits({})
          setDeletedBooks([])
          setCustomOrder([])
          setActiveShelf(null)
          setLibrarySection('books')
          setActiveBookId(null)
          idbHydrated.current = true
          return
        }
      } catch {
        /* Proceed with normal hydration. */
      }

      const [savedCovers, savedBooks, savedPdfs] = await Promise.all([
        loadHeavyKey(BOOK_COVERS_KEY, null),
        loadHeavyKey(CUSTOM_BOOKS_KEY, null),
        loadPdfLibrary(),
      ])
      if (!active) return
      if (savedCovers && typeof savedCovers === 'object') {
        setBookCovers(savedCovers)
      }
      if (Array.isArray(savedBooks)) {
        setCustomBooks(savedBooks)
        setCustomOrder((prev) => {
          const extra = savedBooks.map((b) => b.id).filter((id) => !prev.includes(id))
          return extra.length > 0 ? [...extra, ...prev] : prev
        })
      }
      if (Array.isArray(savedPdfs)) {
        setPdfLibrary(savedPdfs)
      }
      idbHydrated.current = true
    }
    initStorage()
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!idbHydrated.current) return
    idbSet(BOOK_COVERS_KEY, bookCovers)
  }, [bookCovers])

  useEffect(() => {
    try {
      localStorage.setItem(BOOK_EDITS_KEY, JSON.stringify(bookEdits))
    } catch {
      /* Ignore storage restrictions. */
    }
  }, [bookEdits])

  useEffect(() => {
    try {
      localStorage.setItem(BOOK_DELETED_KEY, JSON.stringify(deletedBooks))
    } catch {
      /* Ignore storage restrictions. */
    }
  }, [deletedBooks])

  useEffect(() => {
    if (!idbHydrated.current) return
    idbSet(CUSTOM_BOOKS_KEY, customBooks)
  }, [customBooks])

  useEffect(() => {
    if (!idbHydrated.current) return
    savePdfLibrary(pdfLibrary)
  }, [pdfLibrary])

  useEffect(() => {
    try {
      if (sectionNav === 'remember') {
        localStorage.setItem(LIBRARY_SECTION_KEY, librarySection)
      } else {
        localStorage.removeItem(LIBRARY_SECTION_KEY)
      }
    } catch {
      /* Ignore storage restrictions. */
    }
  }, [librarySection, sectionNav])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('pink-shelf-theme', theme)
  }, [theme])

  useEffect(() => {
    document.documentElement.dataset.palette = palette
    try {
      localStorage.setItem(PALETTE_KEY, palette)
    } catch {
      /* Ignore storage restrictions. */
    }
  }, [palette])

  useEffect(() => {
    try {
      localStorage.setItem(SECTION_NAV_KEY, sectionNav)
    } catch {
      /* Ignore storage restrictions. */
    }
  }, [sectionNav])

  useEffect(() => {
    try {
      if (
        activeShelf &&
        (activeShelf === 'all' || shelves.some((item) => item.id === activeShelf))
      ) {
        localStorage.setItem(ACTIVE_SHELF_KEY, activeShelf)
      } else if (
        sectionNav === 'remember' ||
        (activeShelf && activeShelf !== 'all' && !shelves.some((item) => item.id === activeShelf))
      ) {
        localStorage.removeItem(ACTIVE_SHELF_KEY)
      }
    } catch {
      /* Ignore storage restrictions. */
    }
  }, [activeShelf, shelves, sectionNav])

  useEffect(() => {
    const syncGoal = () => setDailyGoal(loadDailyGoal())
    window.addEventListener('pink-daily-goal-changed', syncGoal)
    return () => window.removeEventListener('pink-daily-goal-changed', syncGoal)
  }, [])

  useEffect(() => {
    const onBeforeInstall = (event) => {
      event.preventDefault()
      setInstallPrompt(event)
    }
    const onInstalled = () => setInstallPrompt(null)
    window.addEventListener('beforeinstallprompt', onBeforeInstall)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  const flashQuickSyncBadge = useCallback((kind, durationMs = 2000) => {
    clearTimeout(quickSyncBadgeTimerRef.current)
    setQuickSyncBadge(kind)
    if (kind !== 'idle' && durationMs > 0) {
      quickSyncBadgeTimerRef.current = setTimeout(() => {
        setQuickSyncBadge('idle')
      }, durationMs)
    }
  }, [])

  const showQuickSyncErrorToast = useCallback((message) => {
    clearTimeout(quickSyncToastTimerRef.current)
    const text = String(message || '').trim()
    setQuickSyncToast(text)
    if (text) {
      quickSyncToastTimerRef.current = setTimeout(() => {
        setQuickSyncToast('')
      }, 7500)
    }
  }, [])

  useEffect(() => {
    return () => {
      clearTimeout(quickSyncBadgeTimerRef.current)
      clearTimeout(quickSyncToastTimerRef.current)
    }
  }, [])

  const runDriveSync = useCallback(async ({ resolution = null, silent = true, showToast = false } = {}) => {
    if (syncBusyRef.current) return
    if (!navigator.onLine) {
      if (!silent) {
        setSyncError('')
        setSyncStatus('Offline · Saved locally')
        if (showToast) {
          flashQuickSyncBadge('error', 3000)
          showQuickSyncErrorToast('You are offline — changes are saved locally on this device.')
        }
      }
      return
    }
    if (!isGoogleDriveTokenValid() && !canSilentlyRefreshGoogleDrive()) {
      setDriveAuth(getGoogleDriveAuthState())
      if (!silent) {
        const msg = 'Your 1-hour Google Drive session expired — click Sync Now to reconnect.'
        setSyncStatus(msg)
        if (showToast) {
          flashQuickSyncBadge('error', 3500)
          showQuickSyncErrorToast(msg)
        }
      }
      return
    }

    syncBusyRef.current = true
    setSyncBusy(true)
    if (!silent) {
      setSyncError('')
      setSyncStatus('')
      setQuickSyncToast('')
      flashQuickSyncBadge('idle', 0)
      setSyncProgress({ label: 'Checking Google Drive…', percent: null })
    }

    try {
      const result = await syncWithGoogleDrive({
        resolution,
        onProgress: silent ? null : (ev) => setSyncProgress(formatSyncProgress(ev)),
      })
      setDriveAuth(getGoogleDriveAuthState())
      if (result.syncedAt) setLastSyncedAt(result.syncedAt)

      if (result.action === 'conflict') {
        syncConflictRef.current = result.conflict
        setSyncConflict(result.conflict)
        setSyncStatus('Sync paused — both this device and Google Drive have changes.')
        setQuickSyncToast('')
        flashQuickSyncBadge('idle', 0)
      } else if (result.action === 'pulled') {
        syncConflictRef.current = null
        setSyncConflict(null)
        if (!silent) flashQuickSyncBadge('success', 2000)
        const dlNote =
          result.downloadedAssets > 0
            ? ` (${result.downloadedAssets} ${result.downloadedAssets === 1 ? 'file' : 'files'} downloaded)`
            : ''
        setSyncStatus(`Updated from Google Drive${dlNote} — refreshing…`)
        setTimeout(() => window.location.reload(), 450)
      } else if (result.action === 'pushed') {
        syncConflictRef.current = null
        setSyncConflict(null)
        if (!silent) flashQuickSyncBadge('success', 2000)
        if (result.uploadedAssets > 0) {
          const skipNote = result.skippedAssets > 0 ? `, ${result.skippedAssets} unchanged` : ''
          setSyncStatus(
            `Synced ✓ (${result.uploadedAssets} ${result.uploadedAssets === 1 ? 'file' : 'files'} uploaded${skipNote})`,
          )
        } else {
          setSyncStatus('Synced to Google Drive ✓')
        }
      } else if (result.action === 'up-to-date') {
        syncConflictRef.current = null
        setSyncConflict(null)
        if (!silent) {
          setSyncStatus('Already up to date ✓')
          flashQuickSyncBadge('success', 2000)
        }
      } else if (result.action === 'auth-required') {
        if (!silent) {
          const msg = 'Your 1-hour Google Drive session expired — click Sync Now to reconnect.'
          setSyncStatus(msg)
          if (showToast) {
            flashQuickSyncBadge('error', 3500)
            showQuickSyncErrorToast(msg)
          }
        }
      } else if (result.action === 'offline') {
        setSyncStatus('Offline · Saved locally')
        if (showToast) {
          flashQuickSyncBadge('error', 3000)
          showQuickSyncErrorToast('You are offline — changes are saved locally on this device.')
        }
      }
    } catch (error) {
      setDriveAuth(getGoogleDriveAuthState())
      const readable = formatGoogleDriveError(error)
      if (error?.code === 'TOKEN_EXPIRED') {
        setSyncStatus('Your 1-hour Google Drive session expired — click Sync Now to reconnect.')
        if (!silent) setSyncError(readable)
      } else if (!silent) {
        setSyncError(readable)
      } else {
        setSyncError(readable)
      }
      if (!silent) {
        flashQuickSyncBadge('error', 3500)
        if (showToast) showQuickSyncErrorToast(readable)
      }
    } finally {
      syncBusyRef.current = false
      setSyncBusy(false)
      setSyncProgress(null)
    }
  }, [flashQuickSyncBadge, showQuickSyncErrorToast])

  useEffect(() => {
    let active = true
    restoreGoogleDriveSession()
      .then((restored) => {
        if (!active) return
        setDriveAuth(getGoogleDriveAuthState())
        if (restored && navigator.onLine && !syncConflictRef.current) {
          runDriveSync({ silent: true })
        }
      })
      .catch(() => {
        /* Ignore startup session restore errors. */
      })
    return () => {
      active = false
    }
  }, [runDriveSync])

  useEffect(() => {
    const canSyncNow = () => isGoogleDriveTokenValid() || canSilentlyRefreshGoogleDrive()
    const onOnline = () => {
      setIsOnline(true)
      setDriveAuth(getGoogleDriveAuthState())
      if (canSyncNow() && !syncConflictRef.current) {
        runDriveSync({ silent: true })
      }
    }
    const onOffline = () => {
      setIsOnline(false)
      setSyncStatus('Offline · Saved locally')
    }
    const onDirty = () => {
      markLocalDataDirty()
      if (!canSyncNow() || !navigator.onLine || syncConflictRef.current) return
      clearTimeout(syncTimerRef.current)
      syncTimerRef.current = setTimeout(() => {
        if (canSyncNow() && !syncConflictRef.current) {
          runDriveSync({ silent: true })
        }
      }, 2500)
    }
    const onVisible = () => {
      setDriveAuth(getGoogleDriveAuthState())
      if (
        document.visibilityState === 'visible' &&
        canSyncNow() &&
        navigator.onLine &&
        !syncConflictRef.current
      ) {
        runDriveSync({ silent: true })
      }
    }
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    window.addEventListener('village-data-dirty', onDirty)
    document.addEventListener('visibilitychange', onVisible)

    // Lightweight background sync every 30s while signed in (or able to silently refresh on Electron)
    const interval = setInterval(() => {
      setDriveAuth(getGoogleDriveAuthState())
      if (
        document.visibilityState === 'visible' &&
        canSyncNow() &&
        navigator.onLine &&
        !syncConflictRef.current
      ) {
        runDriveSync({ silent: true })
      }
    }, 30000)

    return () => {
      clearTimeout(syncTimerRef.current)
      clearInterval(interval)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
      window.removeEventListener('village-data-dirty', onDirty)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [runDriveSync])

  useEffect(() => {
    let active = true
    if (!isDirectoryPickerSupported()) return undefined
    loadSavedBackupFolderHandle().then((handle) => {
      if (active && handle) setBackupFolderHandle(handle)
    })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem(SHELVES_KEY, JSON.stringify(shelves))
    } catch {
      /* Ignore storage restrictions. */
    }
  }, [shelves])

  useEffect(() => {
    try {
      localStorage.setItem(SORT_KEY, JSON.stringify(sortState))
    } catch {
      /* Ignore storage restrictions. */
    }
  }, [sortState])

  useEffect(() => {
    try {
      localStorage.setItem(CUSTOM_ORDER_KEY, JSON.stringify(customOrder))
    } catch {
      /* Ignore storage restrictions. */
    }
  }, [customOrder])

  useEffect(() => {
    if (!selected && !shelfDialog && !settingsOpen && !bookEdit && !addBookDialog && !syncConflict) {
      return undefined
    }
    const onKey = (event) => {
      if (event.key === 'Escape') {
        if (syncConflict) {
          if (!syncBusyRef.current) {
            syncConflictRef.current = null
            setSyncConflict(null)
          }
          return
        }
        setSelected(null)
        setShelfDialog(null)
        setSettingsOpen(false)
        setBookEdit(null)
        setAddBookDialog(null)
      }
    }
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = ''
      window.removeEventListener('keydown', onKey)
    }
  }, [selected, shelfDialog, settingsOpen, bookEdit, addBookDialog, syncConflict])

  useEffect(() => {
    if (!genreMenuOpen) return undefined
    const closeMenus = () => {
      setGenreMenuOpen(false)
    }
    const onKey = (event) => {
      if (event.key === 'Escape') closeMenus()
    }
    const onScroll = (event) => {
      if (event.target?.closest?.('.context-menu, .export-menu-pop, .genre-popover')) return
      closeMenus()
    }
    window.addEventListener('click', closeMenus)
    window.addEventListener('keydown', onKey)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      window.removeEventListener('click', closeMenus)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', onScroll, true)
    }
  }, [genreMenuOpen])

  const shelfContextTrigger = useItemContextTrigger((x, y, targetShelf) => {
    setContextMenu({
      x,
      y,
      openedAt: Date.now(),
      targetShelf,
      targetBook: null,
      shelfPicker: false,
      exportPicker: false,
      exportShelfPicker: false,
    })
  })

  const bookContextTrigger = useItemContextTrigger((x, y, targetBook) => {
    setContextMenu({
      x,
      y,
      openedAt: Date.now(),
      targetBook,
      targetShelf: null,
      shelfPicker: false,
      exportPicker: false,
      exportShelfPicker: false,
    })
  })

  const allBooks = [...books, ...customBooks]
    .filter((book) => !deletedBooks.includes(book.id))
    .map((book) => ({ ...book, ...(bookEdits[book.id] ?? {}) }))

  const continueBook =
    [...allBooks]
      .filter((book) => book.lastRead || book.status === 'Reading')
      .sort((a, b) => {
        if (a.status === 'Reading' && b.status !== 'Reading') return -1
        if (b.status === 'Reading' && a.status !== 'Reading') return 1
        return (Date.parse(b.lastRead || 0) || 0) - (Date.parse(a.lastRead || 0) || 0)
      })[0] ?? null

  const shelfBooks = allBooks.filter(
    (book) => activeShelf === 'all' || book.shelf === activeShelf,
  )
  const statusBooks =
    filterStatus === 'All'
      ? shelfBooks
      : shelfBooks.filter((book) => book.status === filterStatus)
  const shelfGenres = Array.from(
    new Set(shelfBooks.flatMap((book) => parseGenres(book.genre))),
  ).sort((a, b) => a.localeCompare(b))

  const bookQuery = bookSearch.trim().toLowerCase()
  const filteredBooks = statusBooks.filter((book) => {
    const matchesGenre =
      filterGenre === 'All' || parseGenres(book.genre).includes(filterGenre)
    if (!matchesGenre) return false
    if (!bookQuery) return true
    return (
      book.title.toLowerCase().includes(bookQuery) ||
      book.author.toLowerCase().includes(bookQuery)
    )
  })
  const visible = sortBooks(filteredBooks, sortState.sortBy, sortState.sortDir, customOrder)

  const shelfQuery = shelfSearch.trim().toLowerCase()
  const visibleShelves = shelves.filter((item) => {
    if (!shelfQuery) return true
    if (item.label.toLowerCase().includes(shelfQuery)) return true
    return allBooks.some(
      (book) =>
        book.shelf === item.id &&
        (book.title.toLowerCase().includes(shelfQuery) ||
          book.author.toLowerCase().includes(shelfQuery)),
    )
  })
  const activeBook = allBooks.find((book) => book.id === activeBookId) ?? allBooks[0]
  const selectedBook = selected
    ? (allBooks.find((book) => book.id === selected.id) ?? selected)
    : null

  function openBookInReader(book) {
    setActiveBookId(book.id)
    setSelected(null)
    setEditingCover(false)
    setTab('reader')
  }

  const handleReaderProgress = useCallback((bookId, patch) => {
    setBookEdits((prev) => {
      const current = prev[bookId] ?? {}
      if (
        current.progress === patch.progress &&
        current.lastRead === patch.lastRead &&
        current.status === patch.status
      ) {
        return prev
      }
      return {
        ...prev,
        [bookId]: { ...current, ...patch },
      }
    })
  }, [])

  function openAddBookDialog(defaultShelfId = null) {
    setContextMenu(null)
    setImportError('')
    setImportStatus('')
    const chosenShelf =
      defaultShelfId && defaultShelfId !== 'all'
        ? defaultShelfId
        : (shelves[0]?.id ?? '')
    setAddBookDialog({
      title: '',
      author: '',
      shelf: chosenShelf,
      genre: '',
      status: 'Unread',
      tone: 'pink',
      coverImage: '',
      frame: 'classic',
      description: '',
      manualText: '',
      chapters: null,
    })
  }

  async function handleImportBookFile(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setImportError('')
    setImportStatus('Importing file...')
    try {
      const parsed = await importBookFile(file)
      const isEpub = (file.name || '').toLowerCase().endsWith('.epub') || file.type === 'application/epub+zip'
      setAddBookDialog((prev) => ({
        ...prev,
        title: parsed.title || prev.title,
        author: parsed.author || prev.author,
        description: parsed.description || prev.description,
        coverImage: parsed.coverImage || prev.coverImage,
        chapters: parsed.chapters,
        epubFile: isEpub ? file : null,
      }))
      const parts = [
        `${parsed.chapters.length} ${parsed.chapters.length === 1 ? 'chapter' : 'chapters'}`,
      ]
      if (parsed.imageCount > 0) {
        parts.push(`${parsed.imageCount} ${parsed.imageCount === 1 ? 'image' : 'images'}`)
      }
      if (parsed.coverImage) {
        parts.push('cover auto-applied')
      }
      setImportStatus(`Loaded “${parsed.title}” (${parts.join(' · ')})`)
    } catch (error) {
      setImportStatus('')
      setImportError(error?.message || 'Could not import that file.')
    }
  }

  function handleSaveNewBook(event) {
    event.preventDefault()
    if (!addBookDialog) return
    const cleanTitle = addBookDialog.title.trim()
    if (!cleanTitle) return

    const id = `book-${Date.now().toString(36)}`
    const manualParagraphs = addBookDialog.manualText
      .replace(/\r\n?/g, '\n')
      .split(/\n{2,}/)
      .map((p) => p.replace(/\s+/g, ' ').trim())
      .filter(Boolean)

    const chapters =
      Array.isArray(addBookDialog.chapters) && addBookDialog.chapters.length > 0
        ? addBookDialog.chapters
        : [
            {
              title: 'Chapter 1',
              paragraphs:
                manualParagraphs.length > 0
                  ? manualParagraphs
                  : ['Your newly added book is ready to read.'],
            },
          ]

    const today = new Date().toISOString().slice(0, 10)
    const created = {
      id,
      title: cleanTitle,
      author: addBookDialog.author.trim() || 'Unknown Author',
      shelf: addBookDialog.shelf || '',
      genre: normalizeGenres(addBookDialog.genre),
      status: addBookDialog.status || 'Unread',
      rating: '—',
      progress: addBookDialog.status === 'Finished' ? '100%' : '0%',
      lastRead: null,
      dateAdded: today,
      tone: addBookDialog.tone || 'pink',
      coverFrame: addBookDialog.frame || 'classic',
      description: addBookDialog.description.trim() || 'Added to Hidden Book Village.',
      chapters,
    }

    setCustomBooks((prev) => [created, ...prev])
    setCustomOrder((prev) => [id, ...prev])
    if (addBookDialog.epubFile) {
      saveEpubFileRecord(id, {
        title: cleanTitle,
        fileName: addBookDialog.epubFile.name || `${id}.epub`,
        size: addBookDialog.epubFile.size || 0,
        blob: addBookDialog.epubFile,
      }).catch(() => {
        /* Keep book readable even if raw EPUB binary storage fails. */
      })
    }
    if (
      addBookDialog.coverImage ||
      addBookDialog.tone !== 'pink' ||
      (addBookDialog.frame && addBookDialog.frame !== 'classic')
    ) {
      updateBookCover(id, {
        tone: addBookDialog.tone || 'pink',
        coverImage: addBookDialog.coverImage || '',
        frame: addBookDialog.frame || 'classic',
      })
    }
    setAddBookDialog(null)
  }

  function handleDriveSyncClick(options) {
    const fromTitlebar = Boolean(options && options.fromTitlebar === true)
    if (syncBusyRef.current) return
    if (!navigator.onLine) {
      setSyncError('')
      setSyncStatus('Offline · Saved locally')
      if (fromTitlebar) {
        flashQuickSyncBadge('error', 3000)
        showQuickSyncErrorToast('You are offline — changes are saved locally on this device.')
      }
      return
    }
    setSyncError('')
    setQuickSyncToast('')
    flashQuickSyncBadge('idle', 0)

    // Synchronously check if the 1-hour OAuth access token expired and call
    // requestAccessToken({ prompt: '' }) directly from the button click so
    // browsers allow the popup and returning users don't re-enter their password.
    const auth = getGoogleDriveAuthState()
    let tokenPromise = null
    if (!isGoogleDriveTokenValid()) {
      syncBusyRef.current = true
      setSyncBusy(true)
      setSyncProgress({
        label: auth.hasGranted
          ? 'Renewing Google Drive session…'
          : 'Waiting for Google Drive sign-in…',
        percent: null,
      })
      setSyncStatus('')
      try {
        tokenPromise = requestGoogleDriveToken(
          auth.hasGranted ? { prompt: '' } : { prompt: 'consent' },
        )
      } catch (error) {
        syncBusyRef.current = false
        setDriveAuth(getGoogleDriveAuthState())
        setSyncBusy(false)
        setSyncProgress(null)
        const readable = formatGoogleDriveError(error)
        setSyncError(readable)
        flashQuickSyncBadge('error', 3500)
        if (fromTitlebar) showQuickSyncErrorToast(readable)
        return
      }
    }

    ;(async () => {
      try {
        if (tokenPromise) {
          await tokenPromise
          syncBusyRef.current = false
          setDriveAuth(getGoogleDriveAuthState())
        }
      } catch (error) {
        syncBusyRef.current = false
        setDriveAuth(getGoogleDriveAuthState())
        setSyncBusy(false)
        setSyncProgress(null)
        let readable = ''
        if (
          error?.code === 'consent_required' ||
          error?.code === 'interaction_required' ||
          error?.code === 'login_required'
        ) {
          readable =
            'Google asked for permission again. Click "Connect Google Drive" to re-authorize.'
        } else {
          readable = formatGoogleDriveError(error)
        }
        setSyncError(readable)
        flashQuickSyncBadge('error', 3500)
        if (fromTitlebar) showQuickSyncErrorToast(readable)
        return
      }
      await runDriveSync({ silent: false, showToast: fromTitlebar })
      // Refresh once more in case Drive user profile finished loading
      setDriveAuth(getGoogleDriveAuthState())
    })()
  }

  function handleResolveSyncConflict(resolution) {
    if (syncBusyRef.current) return
    if (!navigator.onLine) {
      setSyncError('You are offline. Reconnect to the internet to resolve this conflict.')
      return
    }
    setSyncError('')

    const auth = getGoogleDriveAuthState()
    let tokenPromise = null
    if (!isGoogleDriveTokenValid()) {
      syncBusyRef.current = true
      setSyncBusy(true)
      setSyncProgress({ label: 'Renewing Google Drive session…', percent: null })
      try {
        tokenPromise = requestGoogleDriveToken(
          auth.hasGranted ? { prompt: '' } : { prompt: 'consent' },
        )
      } catch (error) {
        syncBusyRef.current = false
        setDriveAuth(getGoogleDriveAuthState())
        setSyncBusy(false)
        setSyncProgress(null)
        setSyncError(formatGoogleDriveError(error))
        return
      }
    }

    ;(async () => {
      try {
        if (tokenPromise) {
          await tokenPromise
          syncBusyRef.current = false
          setDriveAuth(getGoogleDriveAuthState())
        }
      } catch (error) {
        syncBusyRef.current = false
        setDriveAuth(getGoogleDriveAuthState())
        setSyncBusy(false)
        setSyncProgress(null)
        setSyncError(formatGoogleDriveError(error))
        return
      }
      await runDriveSync({ resolution, silent: false })
      setDriveAuth(getGoogleDriveAuthState())
    })()
  }

  async function handleDriveDisconnect() {
    if (syncBusyRef.current) return
    clearTimeout(syncTimerRef.current)
    await disconnectGoogleDrive({ revoke: true })
    setDriveAuth(getGoogleDriveAuthState())
    syncConflictRef.current = null
    setSyncConflict(null)
    setSyncError('')
    setSyncProgress(null)
    setSyncStatus('Disconnected from Google Drive (local data kept safely on this device).')
  }

  async function buildManualBackupJson() {
    const idbData = await idbGetAll()
    const payload = {
      app: 'hidden-book-village',
      version: 2,
      exportedAt: new Date().toISOString(),
      data: {},
      idbData,
    }
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i)
      if (
        key &&
        (key.startsWith('pink-shelf-') ||
          key.startsWith('pink-reader-') ||
          key.startsWith('pink-lists-'))
      ) {
        payload.data[key] = localStorage.getItem(key)
      }
    }
    return JSON.stringify(payload, null, 2)
  }

  async function handleChooseBackupFolder() {
    if (!dirPickerSupported || backupBusy) return
    setBackupError(null)
    setBackupStatus('')
    try {
      const { handle, cancelled } = await pickBackupFolder()
      if (cancelled || !handle) return
      setBackupFolderHandle(handle)
      setBackupStatus(`Backup folder set to "${handle.name}"!`)
    } catch (err) {
      const info = classifyBackupFsError(err)
      if (!info.cancelled) {
        setBackupError({ message: info.message, canRepick: false })
      }
    }
  }

  async function handleResetBackupFolder() {
    if (backupBusy) return
    await clearBackupFolderHandle()
    setBackupFolderHandle(null)
    setBackupError(null)
    setBackupStatus('Reset to default browser download.')
  }

  function handleChangeBackupNamingMode(nextMode) {
    setBackupNamingMode(saveBackupNamingMode(nextMode))
  }

  async function handleExportBackup({ forceStandardDownload = false } = {}) {
    if (backupBusy) return
    setBackupError(null)
    setBackupStatus('')
    const filename = formatBackupFilename(backupNamingMode)
    setBackupBusy(true)
    try {
      if (!forceStandardDownload && dirPickerSupported && backupFolderHandle) {
        // Verify / request readwrite permission immediately inside the click gesture
        const perm = await ensureDirectoryWritePermission(backupFolderHandle)
        if (!perm.granted) {
          const folderLabel = backupFolderHandle.name || 'your backup folder'
          setBackupError({
            message:
              perm.code === 'missing'
                ? `Could not access "${folderLabel}". Please choose a new folder or use standard download.`
                : `Write permission for "${folderLabel}" was not granted. Click Save again and allow access, or pick a new folder.`,
            canRepick: true,
          })
          return
        }
        const jsonText = await buildManualBackupJson()
        const saved = await writeBackupToDirectory(backupFolderHandle, filename, jsonText)
        setBackupStatus(`Saved "${saved.filename}" to folder "${saved.folderName}"!`)
      } else {
        const jsonText = await buildManualBackupJson()
        const exported = await triggerStandardBackupDownload(filename, jsonText)
        if (exported?.method === 'capacitor-documents') {
          setBackupStatus(`Backup saved to Documents/${exported.path || filename}!`)
        } else if (exported?.method === 'capacitor-share') {
          setBackupStatus(
            exported.cancelled
              ? ''
              : `Backup ready to save or share as "${filename}"!`,
          )
        } else {
          setBackupStatus(`Backup downloaded as "${filename}"!`)
        }
      }
    } catch (err) {
      const info = classifyBackupFsError(err, backupFolderHandle?.name || '')
      if (!info.cancelled) {
        setBackupError({
          message: info.message || 'Could not export backup.',
          canRepick: Boolean(backupFolderHandle && !forceStandardDownload && info.canRepick),
        })
      }
    } finally {
      setBackupBusy(false)
    }
  }

  async function handleSaveBackupAs() {
    if (!savePickerSupported || backupBusy) return
    setBackupError(null)
    setBackupStatus('')
    const suggestedName = formatBackupFilename(backupNamingMode)
    setBackupBusy(true)
    try {
      // Open Save As picker immediately inside the click gesture
      const picked = await pickSaveAsFileHandle(suggestedName)
      if (picked.cancelled || !picked.handle) return
      const jsonText = await buildManualBackupJson()
      await writeBackupToFileHandle(picked.handle, jsonText)
      setBackupStatus(`Saved backup as "${picked.handle.name || suggestedName}"!`)
    } catch (err) {
      const info = classifyBackupFsError(err)
      if (!info.cancelled) {
        setBackupError({ message: info.message || 'Could not save backup file.', canRepick: false })
      }
    } finally {
      setBackupBusy(false)
    }
  }

  async function handleImportBackup(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setBackupError(null)
    try {
      const parsed = JSON.parse(await file.text())
      if (!parsed || typeof parsed !== 'object' || (!parsed.data && !parsed.idbData)) {
        setBackupStatus('Invalid backup file format.')
        return
      }
      let restored = 0
      if (parsed.data && typeof parsed.data === 'object') {
        for (const [key, value] of Object.entries(parsed.data)) {
          if (
            typeof value === 'string' &&
            (key.startsWith('pink-shelf-') || key.startsWith('pink-reader-') || key.startsWith('pink-lists-'))
          ) {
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
            restored += 1
          }
        }
      }
      if (parsed.idbData && typeof parsed.idbData === 'object') {
        for (const [key, value] of Object.entries(parsed.idbData)) {
          if (key.startsWith('pink-shelf-') || key.startsWith('pink-reader-') || key.startsWith('pink-lists-')) {
            await idbSet(key, value)
            restored += 1
          }
        }
      }
      setBackupStatus(`Restored ${restored} items — reloading...`)
      setTimeout(() => window.location.reload(), 600)
    } catch {
      setBackupStatus('Could not read backup JSON file.')
    }
  }

  function updateBookCover(bookId, patch) {
    setBookCovers((prev) => {
      const current = prev[bookId] ?? {}
      return { ...prev, [bookId]: { ...current, ...patch } }
    })
  }

  function getBookCover(book) {
    const custom = bookCovers[book.id]
    return {
      tone: custom?.tone ?? book.tone,
      coverImage: custom?.coverImage ?? '',
      frame: custom?.frame ?? book.coverFrame ?? 'classic',
    }
  }

  function openBookEdit(book) {
    setBookEdit({
      bookId: book.id,
      title: book.title,
      author: book.author,
      shelf: book.shelf,
      genre: book.genre || '',
      status: book.status,
      rating: book.rating === '—' ? '—' : book.rating,
      progress: String(parseInt(book.progress, 10) || 0),
      description: book.description || '',
    })
  }

  function handleSaveBookEdit(event) {
    event.preventDefault()
    if (!bookEdit) return
    const progressNum = Math.min(100, Math.max(0, Math.round(Number(bookEdit.progress) || 0)))
    setBookEdits((prev) => ({
      ...prev,
      [bookEdit.bookId]: {
        title: bookEdit.title.trim() || 'Untitled',
        author: bookEdit.author.trim(),
        shelf: bookEdit.shelf,
        genre: normalizeGenres(bookEdit.genre),
        status: bookEdit.status,
        rating: bookEdit.rating,
        progress: `${progressNum}%`,
        description: bookEdit.description,
      },
    }))
    setBookEdit(null)
  }

  function openShelfContextMenu(event, targetShelf = null) {
    event.preventDefault()
    event.stopPropagation()
    setContextMenu({
      x: event.clientX,
      y: event.clientY,
      openedAt: Date.now(),
      targetShelf,
      targetBook: null,
      shelfPicker: false,
      exportPicker: false,
      exportShelfPicker: false,
    })
  }

  function openBookContextMenu(event, book) {
    event.preventDefault()
    event.stopPropagation()
    const menuWidth = 176
    const menuHeight = 176
    const x = Math.min(event.clientX, Math.max(8, window.innerWidth - menuWidth - 8))
    const y = Math.min(event.clientY, Math.max(8, window.innerHeight - menuHeight - 8))
    setContextMenu({ x, y, targetBook: book, shelfPicker: false })
  }

  function handleDeleteBook(book) {
    setContextMenu(null)
    setSelected(null)
    setDeletedBooks((prev) => (prev.includes(book.id) ? prev : [...prev, book.id]))
  }

  function moveBookToShelf(book, shelfId) {
    setContextMenu(null)
    setBookEdits((prev) => ({
      ...prev,
      [book.id]: { ...(prev[book.id] ?? {}), shelf: shelfId },
    }))
  }

  function startNewShelf() {
    setContextMenu(null)
    setShelfDialog({ mode: 'new', value: '' })
  }

  function startRenameShelf(target) {
    setContextMenu(null)
    setShelfDialog({ mode: 'rename', shelfId: target.id, value: target.label })
  }

  function closeActiveShelf(clearStored = true) {
    setActiveShelf(null)
    setFilterStatus('All')
    setFilterGenre('All')
    setGenreMenuOpen(false)
    setBookSearch('')
    setSelected(null)
    setEditingCover(false)
    if (clearStored) {
      try {
        localStorage.removeItem(ACTIVE_SHELF_KEY)
      } catch {
        /* Ignore storage restrictions. */
      }
    }
  }

  function handleAddPdfs(createdList) {
    if (!Array.isArray(createdList) || createdList.length === 0) return
    setPdfLibrary((prev) => [...createdList, ...prev])
  }

  function handleUpdatePdf(pdfId, patch) {
    setPdfLibrary((prev) =>
      prev.map((item) =>
        item.id === pdfId ? normalizePdfRecord({ ...item, ...patch }) || item : item,
      ),
    )
  }

  function handleDeletePdf(pdfId) {
    setPdfLibrary((prev) => prev.filter((item) => item.id !== pdfId))
  }

  async function handleSaveConvertedBook(bookDraft, epubMeta = null) {
    if (!bookDraft) return null
    const id = `book-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`
    const today = new Date().toISOString().slice(0, 10)
    const created = {
      id,
      title: (bookDraft.title || 'Converted Book').trim(),
      author: (bookDraft.author || 'Unknown Author').trim(),
      shelf: shelves[0]?.id ?? '',
      genre: bookDraft.genre || 'Converted',
      status: 'Unread',
      rating: '—',
      progress: '0%',
      lastRead: null,
      dateAdded: today,
      tone: 'pink',
      coverFrame: 'classic',
      description: bookDraft.description || 'Converted from PDF in Hongakure.',
      epubUpdatedAt: Date.now(),
      contentVersion: 1,
      chapters:
        Array.isArray(bookDraft.chapters) && bookDraft.chapters.length > 0
          ? bookDraft.chapters
          : [{ title: 'Page 1', paragraphs: ['Converted book is ready to read.'] }],
    }
    setCustomBooks((prev) => [created, ...prev])
    setCustomOrder((prev) => [id, ...prev])
    if (bookDraft.coverImage) {
      updateBookCover(id, {
        tone: 'pink',
        coverImage: bookDraft.coverImage,
        frame: 'classic',
      })
    }
    if (epubMeta?.epubBlob) {
      await saveEpubFileRecord(id, {
        title: created.title,
        fileName: epubMeta.epubFileName || `${id}.epub`,
        size: epubMeta.epubSize || epubMeta.epubBlob.size || 0,
        blob: epubMeta.epubBlob,
      })
    }
    return { id, title: created.title }
  }

  async function handleOverwriteLibraryBook(bookId, payload) {
    if (!bookId || !payload) return null
    const isRichPayload = Boolean(payload && typeof payload === 'object' && payload.libraryBookDraft)
    const bookDraft = isRichPayload ? payload.libraryBookDraft : payload
    const epubBlob = isRichPayload ? payload.epubBlob : null
    const epubFileName = isRichPayload ? payload.epubFileName : ''
    const epubSize = isRichPayload ? payload.epubSize : 0
    const chapterOriginMap = isRichPayload ? payload.chapterOriginMap : null
    const metaChanges =
      isRichPayload && payload.metaChanges
        ? payload.metaChanges
        : { titleEdited: true, authorEdited: true, descriptionEdited: true, coverEdited: bookDraft.coverImage !== undefined }

    const existingBook = allBooks.find((b) => b.id === bookId) || null
    const oldChapters = Array.isArray(existingBook?.chapters) ? existingBook.chapters : []

    const nextChapters =
      Array.isArray(bookDraft.chapters) && bookDraft.chapters.length > 0
        ? bookDraft.chapters
        : [{ title: 'Chapter 1', paragraphs: [''] }]

    const nowTs = Date.now()
    const nextVersion = (Number(existingBook?.contentVersion) || 0) + 1
    const selectivePatch = {
      chapters: nextChapters,
      epubUpdatedAt: nowTs,
      contentVersion: nextVersion,
    }
    if (metaChanges.titleEdited) {
      selectivePatch.title = (bookDraft.title || existingBook?.title || 'Untitled Book').trim()
    }
    if (metaChanges.authorEdited) {
      selectivePatch.author = (bookDraft.author || 'Unknown Author').trim()
    }
    if (metaChanges.descriptionEdited) {
      selectivePatch.description = bookDraft.description ?? ''
    }

    const finalTitle = selectivePatch.title || existingBook?.title || bookDraft.title || 'Untitled Book'

    // 1. Remap annotations, bookmarks, and reading position safely BEFORE triggering reader refresh
    const stats = remapBookAnnotationsInStorage(bookId, {
      oldChapters,
      newChapters: nextChapters,
      chapterOriginMap,
    })

    // 2. Replace binary .epub file in IndexedDB & clear cached reader/blob URLs for Google Drive sync
    if (epubBlob) {
      await saveEpubFileRecord(bookId, {
        title: finalTitle,
        fileName: epubFileName || `${bookId}.epub`,
        size: epubSize || epubBlob.size || 0,
        updatedAt: nowTs,
        blob: epubBlob,
      })
    } else {
      clearBookReaderCache(bookId)
    }

    // 3. Update the existing Library book record in place, preserving ID, shelves, status, rating,
    //    comments, dates, tracker sessions, and untouched metadata fields
    const isCustom = customBooks.some((b) => b.id === bookId)
    if (isCustom) {
      setCustomBooks((prev) =>
        prev.map((b) => (b.id === bookId ? { ...b, ...selectivePatch } : b)),
      )
      setBookEdits((prev) => {
        if (!prev[bookId]) return prev
        const nextEntry = { ...prev[bookId] }
        delete nextEntry.chapters
        delete nextEntry.epubUpdatedAt
        delete nextEntry.contentVersion
        if (metaChanges.titleEdited) delete nextEntry.title
        if (metaChanges.authorEdited) delete nextEntry.author
        if (metaChanges.descriptionEdited) delete nextEntry.description
        return { ...prev, [bookId]: nextEntry }
      })
    } else {
      setBookEdits((prev) => ({
        ...prev,
        [bookId]: {
          ...(prev[bookId] ?? {}),
          ...selectivePatch,
        },
      }))
    }

    if (metaChanges.coverEdited && bookDraft.coverImage !== undefined) {
      updateBookCover(bookId, { coverImage: bookDraft.coverImage || '' })
    }

    markLocalDataDirty()
    return { bookId, title: finalTitle, stats }
  }

  function handleOpenLibrarySection(section) {
    setLibrarySection(section === 'pdfs' ? 'pdfs' : 'books')
    if (section !== 'pdfs') {
      closeActiveShelf(false)
    }
    setTab('shelves')
  }

  function navigateToTab(nextTab) {
    if (sectionNav === 'default') {
      if (nextTab === 'shelves') {
        closeActiveShelf(false)
        setLibrarySection('books')
      }
      setSectionResetTick((n) => n + 1)
    }
    setTab(nextTab)
  }

  function openShelf(shelfId) {
    setActiveShelf(shelfId)
    setFilterStatus('All')
    setFilterGenre('All')
    setGenreMenuOpen(false)
    setBookSearch('')
    setSelected(null)
    setEditingCover(false)
  }

  function handleDeleteShelf(target) {
    setContextMenu(null)
    setShelves((prev) => prev.filter((item) => item.id !== target.id))
    if (activeShelf === target.id) {
      closeActiveShelf(true)
    }
  }

  function handleShelfDialogSubmit(event) {
    event.preventDefault()
    if (!shelfDialog) return
    const cleanName = shelfDialog.value.trim()
    if (!cleanName) return

    if (shelfDialog.mode === 'new') {
      const id = `shelf-${Date.now()}`
      setShelves((prev) => [...prev, { id, label: cleanName }])
    } else if (shelfDialog.mode === 'rename') {
      setShelves((prev) =>
        prev.map((item) => (item.id === shelfDialog.shelfId ? { ...item, label: cleanName } : item)),
      )
    }
    setShelfDialog(null)
  }

  function moveInCustomOrder(bookId, offset) {
    const idx = visible.findIndex((item) => item.id === bookId)
    const swapIdx = idx + offset
    if (idx < 0 || swapIdx < 0 || swapIdx >= visible.length) return

    const otherId = visible[swapIdx].id
    setCustomOrder((prev) => {
      const next = [...prev]
      const aPos = next.indexOf(bookId)
      const bPos = next.indexOf(otherId)
      if (aPos === -1 || bPos === -1) return prev
      ;[next[aPos], next[bPos]] = [next[bPos], next[aPos]]
      return next
    })
  }

  const quickSyncTooltip = syncBusy
    ? 'Syncing…'
    : !isOnline
      ? lastSyncedAt > 0
        ? `Offline — Last synced: ${formatSyncTimestamp(lastSyncedAt, timeFormat)}`
        : 'Offline · Saved locally'
      : driveAuth.connected || driveAuth.hasGranted
        ? lastSyncedAt > 0
          ? `Sync Now — Last synced: ${formatSyncTimestamp(lastSyncedAt, timeFormat)}`
          : 'Sync Now — Google Drive'
        : 'Connect & Sync Google Drive'

  return (
    <div className="app">
      <UpdateBanner />
      <header className="frame">
        <PixelWindow
          title="pink_reader.exe"
          titleAction={
            <div className="titlebar-actions">
              <button
                type="button"
                className={`pixel-btn titlebar-sync${syncBusy ? ' is-syncing' : ''}${quickSyncBadge === 'success' ? ' is-success' : ''}${quickSyncBadge === 'error' ? ' is-error' : ''}`}
                aria-label={quickSyncTooltip}
                title={quickSyncTooltip}
                disabled={syncBusy}
                onClick={() => handleDriveSyncClick({ fromTitlebar: true })}
              >
                {syncBusy ? (
                  <PixelSync className="sync-icon is-spinning" />
                ) : quickSyncBadge === 'success' ? (
                  <PixelCheck />
                ) : quickSyncBadge === 'error' ? (
                  <PixelAlert />
                ) : (
                  <PixelSync />
                )}
              </button>
              <button
                type="button"
                className="pixel-btn settings-btn titlebar-settings"
                aria-label="Settings"
                title="Settings"
                aria-expanded={settingsOpen}
                onClick={() => setSettingsOpen((open) => !open)}
              >
                <PixelGear />
              </button>
            </div>
          }
        >
          <div className="topbar">
            <div className="brand">
              <BrandBook />
              <div className="brand-text">
                <h1>Hidden Book Village</h1>
                <p className="muted">Focus your chakra, Book-Kage!</p>
                <nav className="tool-group" aria-label="App sections">
                  {TABS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className="pixel-btn"
                      aria-pressed={tab === item.id}
                      onClick={() => navigateToTab(item.id)}
                    >
                      {item.label}
                    </button>
                  ))}
                </nav>
              </div>
            </div>
          </div>
        </PixelWindow>
      </header>

      <main className="frame">
        {tab === 'shelves' && librarySection === 'pdfs' && (
          <PdfLibraryView
            pdfs={pdfLibrary}
            onAddPdfs={handleAddPdfs}
            onUpdatePdf={handleUpdatePdf}
            onDeletePdf={handleDeletePdf}
            rememberLastOpen={sectionNav === 'remember'}
            resetTick={sectionResetTick}
            headerSubnav={
              <div className="library-subtabs-bar">
                <div className="btn-segment library-subtabs" role="tablist" aria-label="Library sections">
                  <button
                    type="button"
                    role="tab"
                    className="pixel-btn"
                    aria-selected={false}
                    aria-pressed={false}
                    onClick={() => setLibrarySection('books')}
                  >
                    Books &amp; Shelves ({allBooks.length})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    className="pixel-btn"
                    aria-selected={true}
                    aria-pressed={true}
                    onClick={() => setLibrarySection('pdfs')}
                  >
                    PDFs ({pdfLibrary.length})
                  </button>
                </div>
              </div>
            }
          />
        )}

        {tab === 'shelves' && librarySection === 'books' && activeShelf === null && (
          <PixelWindow title="shelves.dir">
            <div className="library-subtabs-bar">
              <div className="btn-segment library-subtabs" role="tablist" aria-label="Library sections">
                <button
                  type="button"
                  role="tab"
                  className="pixel-btn"
                  aria-selected={true}
                  aria-pressed={true}
                  onClick={() => setLibrarySection('books')}
                >
                  Books &amp; Shelves ({allBooks.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  className="pixel-btn"
                  aria-selected={false}
                  aria-pressed={false}
                  onClick={() => setLibrarySection('pdfs')}
                >
                  PDFs ({pdfLibrary.length})
                </button>
              </div>
            </div>
            <div className="lists-header">
              <div>
                <h2>Your Bookshelves</h2>
                <p className="muted">
                  Open a shelf to browse its books, sort them, and filter by status.
                </p>
              </div>
              <div className="tool-group">
                <ExportMenu
                  label="↓ Export Lists"
                  formats={LIST_DATA_EXPORT_FORMATS}
                  disabled={allBooks.length === 0}
                  onSelect={(fmt) =>
                    exportStructuredList(allShelvesToExportData(shelves, allBooks), fmt, 'bookshelves')
                  }
                  title="Export bookshelf lists as PDF, XML, TXT, or JSON"
                />
                <button
                  type="button"
                  className="pixel-btn"
                  onClick={() => openAddBookDialog()}
                >
                  + Add Book
                </button>
                <button type="button" className="pixel-btn" onClick={startNewShelf}>
                  + New Shelf
                </button>
              </div>
            </div>

            {continueBook && (
              <div className="continue-card">
                <div
                  className={`cover-slot continue-cover${coverFrameClass(getBookCover(continueBook).frame)}`}
                >
                  <CoverArt
                    tone={getBookCover(continueBook).tone}
                    coverImage={getBookCover(continueBook).coverImage}
                    title={continueBook.title}
                  />
                </div>
                <div className="continue-copy">
                  <span className="muted continue-eyebrow">Continue Reading</span>
                  <h3>{continueBook.title}</h3>
                  <p className="muted">
                    {continueBook.author} · {continueBook.progress}
                    {continueBook.lastRead ? ` · Last read ${continueBook.lastRead}` : ''}
                  </p>
                  <div className="goal-track continue-track">
                    <div
                      className="goal-fill"
                      style={{ width: `${parseInt(continueBook.progress, 10) || 0}%` }}
                    />
                  </div>
                </div>
                <button
                  type="button"
                  className="pixel-btn continue-btn"
                  onClick={() => openBookInReader(continueBook)}
                >
                  Resume →
                </button>
              </div>
            )}

            <div className="tracker-stats">
              <div className="stat-box">
                <span className="muted">Total Shelves</span>
                <strong>{shelves.length}</strong>
              </div>
              <div className="stat-box">
                <span className="muted">Total Books</span>
                <strong>{allBooks.length}</strong>
              </div>
              <div className="stat-box">
                <span className="muted">Reading</span>
                <strong>{allBooks.filter((book) => book.status === 'Reading').length}</strong>
              </div>
              <div className="stat-box">
                <span className="muted">Finished</span>
                <strong>{allBooks.filter((book) => book.status === 'Finished').length}</strong>
              </div>
            </div>

            <div className="lists-search-bar">
              <input
                type="search"
                className="pixel-input"
                aria-label="Search shelves or titles"
                placeholder="Search shelves or titles..."
                value={shelfSearch}
                onChange={(event) => setShelfSearch(event.target.value)}
              />
            </div>

            <div
              className="lists-overview-grid shelves-overview"
              onContextMenu={(event) => openShelfContextMenu(event, null)}
            >
              <article
                role="button"
                tabIndex={0}
                aria-label="Open All Books shelf"
                className="list-overview-card nb-card-clickable"
                onClick={() => openShelf('all')}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    openShelf('all')
                  }
                }}
              >
                <div className="list-overview-top">
                  <div className="cover-slot list-cover">
                    <PixelBook tone="pink" />
                  </div>
                  <div className="list-overview-copy">
                    <h3>All Books</h3>
                    <p className="muted">Every book across every shelf</p>
                    <div className="list-badges">
                      <span className="tag">
                        {allBooks.length} {allBooks.length === 1 ? 'book' : 'books'}
                      </span>
                    </div>
                  </div>
                </div>
              </article>

              {visibleShelves.length === 0 && shelfQuery && (
                <p className="muted">No shelves matched your search.</p>
              )}
              {visibleShelves.map((item, idx) => {
                const shelfItems = allBooks.filter((book) => book.shelf === item.id)

                return (
                  <article
                    key={item.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`Open ${item.label} shelf`}
                    className="list-overview-card nb-card-clickable"
                    {...shelfContextTrigger.getHandlers(item)}
                    onClick={() => {
                      if (shelfContextTrigger.wasLongPress()) return
                      openShelf(item.id)
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault()
                        openShelf(item.id)
                      }
                    }}
                  >
                    <div className="list-overview-top">
                      <div className="cover-slot list-cover">
                        <PixelBook tone={SHELF_TONES[idx % SHELF_TONES.length]} />
                      </div>
                      <div className="list-overview-copy">
                        <h3>{item.label}</h3>
                        <p className="muted">
                          {shelfItems.length}{' '}
                          {shelfItems.length === 1 ? 'book' : 'books'} on this shelf
                        </p>
                        <div className="list-badges">
                          <span className="tag">
                            {shelfItems.length}{' '}
                            {shelfItems.length === 1 ? 'book' : 'books'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>

            <p className="muted shelves-hint">
              Tip: Click any shelf to open it. Right-click (or press and hold on touch) a shelf to
              rename, export, or delete it.
            </p>
          </PixelWindow>
        )}

        {tab === 'shelves' && librarySection === 'books' && activeShelf !== null && (
          <>
            <PixelWindow
              title={`${(
                activeShelf === 'all' ? 'all books' : shelfLabel(activeShelf, shelves)
              )
                .toLowerCase()
                .replace(/\s+/g, '_')}.shelf`}
            >
              <div className="library-subtabs-bar">
                <div className="btn-segment library-subtabs" role="tablist" aria-label="Library sections">
                  <button
                    type="button"
                    role="tab"
                    className="pixel-btn"
                    aria-selected={true}
                    aria-pressed={true}
                    onClick={() => setLibrarySection('books')}
                  >
                    Books &amp; Shelves ({allBooks.length})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    className="pixel-btn"
                    aria-selected={false}
                    aria-pressed={false}
                    onClick={() => setLibrarySection('pdfs')}
                  >
                    PDFs ({pdfLibrary.length})
                  </button>
                </div>
              </div>
              <div className="shelves-toolbar-stack">
                <div className="shelf-header">
                  <div className="list-breadcrumb">
                    <button
                      type="button"
                      className="pixel-btn"
                      onClick={() => closeActiveShelf(true)}
                    >
                      ← Bookshelves
                    </button>
                    <h2>
                      {activeShelf === 'all' ? 'All Books' : shelfLabel(activeShelf, shelves)}
                    </h2>
                  </div>
                  <div className="tool-group">
                    <span className="tag shelf-count-tag">
                      {visible.length === shelfBooks.length
                        ? `${visible.length} ${visible.length === 1 ? 'book' : 'books'}`
                        : `${visible.length} of ${shelfBooks.length} books`}
                    </span>
                    <ExportMenu
                      label="↓ Export List"
                      buttonClassName="pixel-btn shelf-compact-btn"
                      formats={LIST_DATA_EXPORT_FORMATS}
                      disabled={visible.length === 0}
                      onSelect={(fmt) => {
                        const shelfTitle =
                          activeShelf === 'all' ? 'All Books' : shelfLabel(activeShelf, shelves)
                        return exportStructuredList(
                          shelfToExportData(shelfTitle, visible),
                          fmt,
                          shelfTitle,
                        )
                      }}
                      title="Export this shelf list as PDF, XML, TXT, or JSON"
                    />
                    <button
                      type="button"
                      className="pixel-btn shelf-compact-btn"
                      onClick={() => openAddBookDialog(activeShelf)}
                    >
                      + Add Book
                    </button>
                  </div>
                </div>

                <div className="shelf-controls-panel">
                  <div className="shelf-control-row shelf-filter-row">
                    <div className="shelf-search-bar">
                      <input
                        type="search"
                        className="pixel-input"
                        aria-label="Search titles on this shelf"
                        placeholder="Search titles or authors..."
                        value={bookSearch}
                        onChange={(event) => setBookSearch(event.target.value)}
                      />
                    </div>

                    <div className="shelf-filter-controls">
                      <div className="btn-segment" role="group" aria-label="Filter by status">
                        <button
                          type="button"
                          className="pixel-btn"
                          aria-pressed={filterStatus === 'All'}
                          onClick={() => setFilterStatus('All')}
                        >
                          All ({shelfBooks.length})
                        </button>
                        {ORDERED_BOOK_STATUSES.map((status) => (
                          <button
                            key={status}
                            type="button"
                            className="pixel-btn"
                            aria-pressed={filterStatus === status}
                            onClick={() => setFilterStatus(status)}
                          >
                            {status} (
                            {shelfBooks.filter((book) => book.status === status).length})
                          </button>
                        ))}
                      </div>

                      <div
                        className="genre-filter-wrap"
                        onClick={(event) => event.stopPropagation()}
                      >
                        <button
                          type="button"
                          className="pixel-btn shelf-compact-btn"
                          aria-expanded={genreMenuOpen}
                          aria-haspopup="menu"
                          aria-pressed={filterGenre !== 'All'}
                          onClick={() => setGenreMenuOpen((open) => !open)}
                        >
                          {filterGenre === 'All' ? 'Genre ▾' : `Genre: ${filterGenre} ▾`}
                        </button>

                        {genreMenuOpen && (
                          <div className="genre-popover" role="menu" aria-label="Filter by genre">
                            <button
                              type="button"
                              role="menuitemradio"
                              aria-checked={filterGenre === 'All'}
                              className={`context-item${filterGenre === 'All' ? ' active' : ''}`}
                              onClick={() => {
                                setFilterGenre('All')
                                setGenreMenuOpen(false)
                              }}
                            >
                              All Genres
                            </button>
                            {shelfGenres.length === 0 ? (
                              <p className="muted genre-empty">No genres yet</p>
                            ) : (
                              shelfGenres.map((genre) => (
                                <button
                                  key={genre}
                                  type="button"
                                  role="menuitemradio"
                                  aria-checked={filterGenre === genre}
                                  className={`context-item${filterGenre === genre ? ' active' : ''}`}
                                  onClick={() => {
                                    setFilterGenre(genre)
                                    setGenreMenuOpen(false)
                                  }}
                                >
                                  {genre}
                                </button>
                              ))
                            )}
                          </div>
                        )}
                      </div>

                      {(filterStatus !== 'All' || filterGenre !== 'All' || bookSearch.trim() !== '') && (
                        <button
                          type="button"
                          className="pixel-btn shelf-compact-btn"
                          onClick={() => {
                            setFilterStatus('All')
                            setFilterGenre('All')
                            setBookSearch('')
                            setGenreMenuOpen(false)
                          }}
                        >
                          × Reset
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="shelf-control-row shelf-display-row">
                    <div className="shelf-control-group" role="group" aria-label="Sort books">
                      <label className="sort-label">
                        <span className="muted control-caption">Sort</span>
                        <select
                          className="pixel-select"
                          aria-label="Sort books by"
                          value={sortState.sortBy}
                          onChange={(event) =>
                            setSortState((prev) => ({ ...prev, sortBy: event.target.value }))
                          }
                        >
                          {sortOptions.map((option) => (
                            <option key={option.id} value={option.id}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <button
                        type="button"
                        className="pixel-btn shelf-compact-btn sort-dir-btn"
                        aria-label={
                          sortState.sortDir === 'asc'
                            ? 'Sort ascending — click for descending'
                            : 'Sort descending — click for ascending'
                        }
                        title={sortState.sortDir === 'asc' ? 'Ascending' : 'Descending'}
                        onClick={() =>
                          setSortState((prev) => ({
                            ...prev,
                            sortDir: prev.sortDir === 'asc' ? 'desc' : 'asc',
                          }))
                        }
                      >
                        {sortState.sortDir === 'asc' ? '↑' : '↓'}
                      </button>
                    </div>

                    <div className="shelf-control-group" role="group" aria-label="View size">
                      <span className="muted control-caption">View</span>
                      <div className="btn-segment">
                        {views.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            className="pixel-btn"
                            aria-pressed={view === item.id}
                            onClick={() => setView(item.id)}
                          >
                            {item.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                <p className="muted shelves-hint">
                  Tip: Right-click (or press and hold on touch) any book to read, edit, move
                  shelves, export, or delete it.
                </p>
              </div>

              {visible.length === 0 && (
                <p className="muted count">
                  {shelfBooks.length === 0
                    ? 'No books on this shelf yet.'
                    : 'No books match the current filters.'}
                </p>
              )}

              <div className={`books view-${view}`}>
                {visible.map((book, idx) => {
                  const cover = getBookCover(book)
                  return (
                    <article
                      key={book.id}
                      className="book-card"
                      {...bookContextTrigger.getHandlers(book, {
                        allowInteractive: true,
                        ignoreSelector: '.custom-order-btns button',
                      })}
                    >
                      <div className="book-layout">
                        <div className={`cover-slot${coverFrameClass(cover.frame)}`}>
                          <CoverArt
                            tone={cover.tone}
                            coverImage={cover.coverImage}
                            title={book.title}
                          />
                        </div>
                        <div className="book-copy">
                          <h2>
                            <button
                              type="button"
                              className="book-open"
                              onClick={() => {
                                if (bookContextTrigger.wasLongPress()) return
                                setEditingCover(false)
                                setSelected(book)
                              }}
                            >
                              {book.title}
                            </button>
                          </h2>
                          <p className="muted">
                            {book.author}
                            {book.genre ? ` · ${book.genre}` : ''}
                          </p>
                          <p className="muted">★ {book.rating} · {book.progress}</p>
                        </div>
                        <span className="tag">{book.status}</span>
                        {sortState.sortBy === 'custom' && (
                          <div className="custom-order-bar">
                            <span className="muted custom-order-label">Order</span>
                            <div className="custom-order-btns">
                              <button
                                type="button"
                                className="pixel-btn mini-btn"
                                disabled={idx === 0}
                                aria-label={`Move ${book.title} earlier`}
                                onClick={() => moveInCustomOrder(book.id, -1)}
                              >
                                ←
                              </button>
                              <button
                                type="button"
                                className="pixel-btn mini-btn"
                                disabled={idx === visible.length - 1}
                                aria-label={`Move ${book.title} later`}
                                onClick={() => moveInCustomOrder(book.id, 1)}
                              >
                                →
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    </article>
                  )
                })}
              </div>
            </PixelWindow>
          </>
        )}

        {tab === 'reader' &&
          (activeBook ? (
            <ReaderView
              key={`${activeBook.id}-v${activeBook.contentVersion || 0}`}
              book={activeBook}
              onBack={() => navigateToTab('shelves')}
              onProgressChange={handleReaderProgress}
            />
          ) : (
            <PixelWindow title="reader.epub">
              <div className="coming-next">
                <h2>No Book Open Yet</h2>
                <p className="muted">
                  Import an .epub, .txt, or .md file — or add a book to your shelves — to start
                  reading here.
                </p>
                <div className="tool-group">
                  <button
                    type="button"
                    className="pixel-btn"
                    onClick={() => openAddBookDialog()}
                  >
                    + Add or Import Book
                  </button>
                  <button
                    type="button"
                    className="pixel-btn"
                    onClick={() => navigateToTab('shelves')}
                  >
                    ← Go to Bookshelves
                  </button>
                </div>
              </div>
            </PixelWindow>
          ))}

        {tab === 'lists' && (
          <ReadingListsView
            rememberLastOpen={sectionNav === 'remember'}
            resetTick={sectionResetTick}
          />
        )}

        {tab === 'tracker' && <TrackerView libraryBooks={allBooks} />}

        {tab === 'writing' && (
          <WritingView
            rememberLastOpen={sectionNav === 'remember'}
            resetTick={sectionResetTick}
          />
        )}

        {tab === 'study' && (
          <StudyView
            rememberLastOpen={sectionNav === 'remember'}
            resetTick={sectionResetTick}
          />
        )}

        {tab === 'convert' && (
          <ConvertEditView
            libraryBooks={allBooks}
            bookCovers={bookCovers}
            pdfLibrary={pdfLibrary}
            onSaveConvertedPdf={handleAddPdfs}
            onOverwriteLibraryPdf={handleUpdatePdf}
            onSaveConvertedBook={handleSaveConvertedBook}
            onOverwriteLibraryBook={handleOverwriteLibraryBook}
            onOpenLibrarySection={handleOpenLibrarySection}
            rememberLastOpen={sectionNav === 'remember'}
            resetTick={sectionResetTick}
          />
        )}
      </main>

      {contextMenu && (
        <PixelContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          openedAt={contextMenu.openedAt}
          ariaLabel={contextMenu.targetBook ? 'Book actions' : 'Shelf actions'}
          onClose={() => setContextMenu(null)}
        >
          {contextMenu.targetBook ? (
            contextMenu.shelfPicker ? (
              <>
                <p className="context-label">Move to shelf</p>
                {shelves.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="menuitem"
                    className="context-item"
                    onClick={() => moveBookToShelf(contextMenu.targetBook, item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </>
            ) : contextMenu.exportPicker ? (
              <>
                <p className="context-label">Export book</p>
                {BOOK_EXPORT_FORMATS.map((fmt) => (
                  <button
                    key={fmt.id}
                    type="button"
                    role="menuitem"
                    className="context-item"
                    onClick={() => {
                      const target = contextMenu.targetBook
                      setContextMenu(null)
                      exportDocument(libraryBookToExportDoc(target), fmt.id, target.title)
                    }}
                  >
                    ↓ {fmt.label}
                  </button>
                ))}
              </>
            ) : (
              <>
                <button
                  type="button"
                  role="menuitem"
                  className="context-item"
                  onClick={() => {
                    const book = contextMenu.targetBook
                    setContextMenu(null)
                    openBookInReader(book)
                  }}
                >
                  <span className="ctx-heart">♥</span> Read
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="context-item"
                  onClick={() => {
                    const book = contextMenu.targetBook
                    setContextMenu(null)
                    openBookEdit(book)
                  }}
                >
                  <PixelPencil /> Edit
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="context-item"
                  onClick={() =>
                    setContextMenu({ ...contextMenu, shelfPicker: true })
                  }
                >
                  <PixelArrow /> Move shelf
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="context-item"
                  onClick={() =>
                    setContextMenu({ ...contextMenu, exportPicker: true })
                  }
                >
                  ↓ Export…
                </button>
                <ContextDeleteItem
                  label="Delete"
                  confirmLabel={`Delete “${contextMenu.targetBook.title}”?`}
                  onConfirm={() => handleDeleteBook(contextMenu.targetBook)}
                />
              </>
            )
          ) : contextMenu.targetShelf ? (
            contextMenu.exportShelfPicker ? (
              <>
                <p className="context-label">Export shelf list</p>
                {LIST_DATA_EXPORT_FORMATS.map((fmt) => (
                  <button
                    key={fmt.id}
                    type="button"
                    role="menuitem"
                    className="context-item"
                    onClick={() => {
                      const shelf = contextMenu.targetShelf
                      const booksOnShelf = allBooks.filter((b) => b.shelf === shelf.id)
                      setContextMenu(null)
                      exportStructuredList(
                        shelfToExportData(shelf.label, booksOnShelf),
                        fmt.id,
                        shelf.label,
                      )
                    }}
                  >
                    ↓ {fmt.label}
                  </button>
                ))}
              </>
            ) : (
              <>
                <button
                  type="button"
                  role="menuitem"
                  className="context-item"
                  onClick={() => {
                    const targetId = contextMenu.targetShelf.id
                    setContextMenu(null)
                    openShelf(targetId)
                  }}
                >
                  <span className="ctx-heart">♥</span> Open shelf
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="context-item"
                  onClick={startNewShelf}
                >
                  + New shelf
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="context-item"
                  onClick={() => startRenameShelf(contextMenu.targetShelf)}
                >
                  <PixelPencil /> Rename shelf
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="context-item"
                  onClick={() =>
                    setContextMenu({ ...contextMenu, exportShelfPicker: true })
                  }
                >
                  ↓ Export list…
                </button>
                <ContextDeleteItem
                  label="Delete shelf"
                  confirmLabel={`Delete “${contextMenu.targetShelf.label}”?`}
                  onConfirm={() => handleDeleteShelf(contextMenu.targetShelf)}
                />
              </>
            )
          ) : (
            <button
              type="button"
              role="menuitem"
              className="context-item"
              onClick={startNewShelf}
            >
              + New shelf
            </button>
          )}
        </PixelContextMenu>
      )}

      {shelfDialog && (
        <div className="modal-backdrop" onClick={() => setShelfDialog(null)}>
          <div
            className="modal-slot shelf-dialog-slot"
            role="dialog"
            aria-modal="true"
            aria-labelledby="shelf-dialog-title"
            onClick={(event) => event.stopPropagation()}
          >
            <PixelWindow
              title={shelfDialog.mode === 'new' ? 'new_shelf.dlg' : 'rename_shelf.dlg'}
              onClose={() => setShelfDialog(null)}
            >
              <form className="shelf-dialog-form" onSubmit={handleShelfDialogSubmit}>
                <h2 id="shelf-dialog-title">
                  {shelfDialog.mode === 'new' ? 'Name your new shelf' : 'Rename shelf'}
                </h2>
                <input
                  type="text"
                  className="pixel-input"
                  placeholder="e.g. Cozy Mystery"
                  value={shelfDialog.value}
                  onChange={(event) =>
                    setShelfDialog((prev) => ({ ...prev, value: event.target.value }))
                  }
                  autoFocus
                  required
                />
                <div className="modal-actions">
                  <button type="submit" className="pixel-btn">
                    {shelfDialog.mode === 'new' ? '♥ Create Shelf' : '♥ Save Name'}
                  </button>
                  <button
                    type="button"
                    className="pixel-btn"
                    onClick={() => setShelfDialog(null)}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </PixelWindow>
          </div>
        </div>
      )}

      {settingsOpen && (
        <div
          className="modal-backdrop"
          onClick={() => {
            setSettingsOpen(false)
            setResetStep(0)
          }}
        >
          <div
            className="modal-slot edit-dialog-slot"
            role="dialog"
            aria-modal="true"
            aria-labelledby="settings-title"
            onClick={(event) => event.stopPropagation()}
          >
            <PixelWindow
              title="settings.dlg"
              onClose={() => {
                setSettingsOpen(false)
                setResetStep(0)
              }}
            >
              <div className="shelf-dialog-form settings-form">
                <h2 id="settings-title">Settings</h2>
                <div className="tool-group">
                  <button
                    type="button"
                    className="pixel-btn theme-toggle"
                    onClick={() =>
                      setTheme((current) => (current === 'light' ? 'dark' : 'light'))
                    }
                  >
                    {theme === 'light' ? <PixelMoon /> : <PixelSun />}
                    {theme === 'light' ? 'Dark Mode' : 'Light Mode'}
                  </button>
                  {installPrompt && (
                    <button
                      type="button"
                      className="pixel-btn"
                      onClick={async () => {
                        installPrompt.prompt()
                        await installPrompt.userChoice
                        setInstallPrompt(null)
                      }}
                    >
                      ↓ Install App
                    </button>
                  )}
                </div>
                <div className="settings-row">
                  <span className="muted settings-row-label">Theme palette</span>
                  <PixelPicker
                    options={PALETTES}
                    value={palette}
                    onChange={setPalette}
                    ariaLabel="Theme palette"
                    className="settings-select"
                  />
                </div>
                <div className="settings-row">
                  <span className="muted settings-row-label">Time format</span>
                  <div className="btn-segment" role="group" aria-label="Time format">
                    <button
                      type="button"
                      className="pixel-btn"
                      aria-pressed={timeFormat === '24h'}
                      onClick={() => saveTimeFormat('24h')}
                    >
                      24-hour (21:00)
                    </button>
                    <button
                      type="button"
                      className="pixel-btn"
                      aria-pressed={timeFormat === '12h'}
                      onClick={() => saveTimeFormat('12h')}
                    >
                      12-hour (9:00 pm)
                    </button>
                  </div>
                </div>
                <div className="settings-row">
                  <span className="muted settings-row-label">Checkbox icon</span>
                  <div className="btn-segment" role="group" aria-label="Completed checkbox icon style">
                    <button
                      type="button"
                      className="pixel-btn settings-cb-btn"
                      aria-pressed={cbStyle === 'check'}
                      onClick={() => saveCheckboxStyle('check')}
                    >
                      <PixelCheckboxIcon state="complete" completeStyle="check" size={15} />
                      <span>Checkmark</span>
                    </button>
                    <button
                      type="button"
                      className="pixel-btn settings-cb-btn"
                      aria-pressed={cbStyle === 'cross'}
                      onClick={() => saveCheckboxStyle('cross')}
                    >
                      <PixelCheckboxIcon state="complete" completeStyle="cross" size={15} />
                      <span>Cross (×)</span>
                    </button>
                  </div>
                </div>
                <p className="settings-label">Section Navigation</p>
                <div
                  className="btn-segment settings-nav-toggle"
                  role="group"
                  aria-label="Section navigation"
                >
                  <button
                    type="button"
                    className="pixel-btn"
                    aria-pressed={sectionNav === 'remember'}
                    onClick={() => setSectionNav('remember')}
                  >
                    Stay on last opened list/shelf/notebook/study tab when returning to a section
                  </button>
                  <button
                    type="button"
                    className="pixel-btn"
                    aria-pressed={sectionNav === 'default'}
                    onClick={() => setSectionNav('default')}
                  >
                    Always return to the default page of that section
                  </button>
                </div>
                <p className="settings-label">Reader &amp; Tracker</p>
                <div className="settings-rows">
                  <div className="settings-row">
                    <span className="muted settings-row-label">Daily goal</span>
                    <button
                      type="button"
                      className="pixel-btn"
                      disabled={dailyGoal <= 5}
                      aria-label="Decrease daily goal"
                      onClick={() => setDailyGoal(saveDailyGoal(dailyGoal - 5))}
                    >
                      -5m
                    </button>
                    <span className="muted reader-size">{dailyGoal}m</span>
                    <button
                      type="button"
                      className="pixel-btn"
                      disabled={dailyGoal >= 600}
                      aria-label="Increase daily goal"
                      onClick={() => setDailyGoal(saveDailyGoal(dailyGoal + 5))}
                    >
                      +5m
                    </button>
                  </div>
                  <div className="settings-row">
                    <span className="muted settings-row-label">Text size</span>
                    <button
                      type="button"
                      className="pixel-btn"
                      disabled={readerPrefs.fontSize <= 14}
                      aria-label="Decrease text size"
                      onClick={() =>
                        updateReaderPref({
                          fontSize: Math.max(14, readerPrefs.fontSize - 2),
                        })
                      }
                    >
                      A-
                    </button>
                    <span className="muted reader-size">{readerPrefs.fontSize}px</span>
                    <button
                      type="button"
                      className="pixel-btn"
                      disabled={readerPrefs.fontSize >= 28}
                      aria-label="Increase text size"
                      onClick={() =>
                        updateReaderPref({
                          fontSize: Math.min(28, readerPrefs.fontSize + 2),
                        })
                      }
                    >
                      A+
                    </button>
                  </div>
                  <div className="settings-row">
                    <span className="muted settings-row-label">Page colour</span>
                    <PixelPicker
                      options={READER_PAPERS.map((item) => ({
                        id: item.id,
                        label: item.label,
                        swatch: item.bg,
                      }))}
                      value={readerPrefs.paper}
                      onChange={(nextPaper) => updateReaderPref({ paper: nextPaper })}
                      ariaLabel="Page colour"
                      className="settings-select"
                    />
                  </div>
                  <div className="settings-row">
                    <span className="muted settings-row-label">Page font</span>
                    <FontPicker
                      fonts={READER_FONTS}
                      value={readerPrefs.font}
                      onChange={(nextFont) => updateReaderPref({ font: nextFont })}
                      ariaLabel="Page font"
                      className="settings-select"
                    />
                  </div>
                  <div className="settings-row">
                    <span className="muted settings-row-label">Page size</span>
                    <div className="btn-segment" role="group" aria-label="Reader page size">
                      <button
                        type="button"
                        className="pixel-btn"
                        aria-pressed={!readerPrefs.fixedPage}
                        onClick={() => updateReaderPref({ fixedPage: false })}
                      >
                        Auto
                      </button>
                      <button
                        type="button"
                        className="pixel-btn"
                        aria-pressed={Boolean(readerPrefs.fixedPage)}
                        onClick={() => updateReaderPref({ fixedPage: true })}
                      >
                        Fixed
                      </button>
                    </div>
                  </div>
                  <div className="settings-row">
                    <span className="muted settings-row-label">Book layout</span>
                    <div className="btn-segment" role="group" aria-label="Reader book layout">
                      <button
                        type="button"
                        className="pixel-btn"
                        aria-pressed={!readerPrefs.twoPage}
                        onClick={() => updateReaderPref({ twoPage: false })}
                      >
                        1 Page
                      </button>
                      <button
                        type="button"
                        className="pixel-btn"
                        aria-pressed={Boolean(readerPrefs.twoPage)}
                        onClick={() => updateReaderPref({ twoPage: true })}
                      >
                        2 Pages
                      </button>
                    </div>
                  </div>
                </div>
                <p className="settings-label">Google Drive Sync (Multi-Device)</p>
                <div className="sync-box">
                  <div className="sync-status-row">
                    <span
                      className={`sync-pill${
                        !isOnline
                          ? ' offline'
                          : driveAuth.connected
                            ? ' online'
                            : driveAuth.hasGranted
                              ? ' paused'
                              : ' offline'
                      }`}
                    >
                      {!isOnline
                        ? '● Offline · Saved locally'
                        : driveAuth.connected
                          ? '● Connected to Google Drive'
                          : driveAuth.hasGranted
                            ? '● Linked · Click Sync to refresh session'
                            : '● Online · Not connected'}
                    </span>
                    {lastSyncedAt > 0 && (
                      <span className="muted sync-time">
                        Last synced {formatSyncTimestamp(lastSyncedAt, timeFormat)}
                      </span>
                    )}
                  </div>

                  <div className="sync-signed-in">
                    {driveAuth.connected ? (
                      <p className="muted">
                        Syncing to <strong>Hongakure/</strong> in your Google Drive
                        {driveAuth.accountEmail ? (
                          <>
                            {' '}
                            (<strong>{driveAuth.accountEmail}</strong>)
                          </>
                        ) : null}
                        .
                      </p>
                    ) : driveAuth.hasGranted ? (
                      <p className="muted">
                        Google Drive linked
                        {driveAuth.accountEmail ? (
                          <>
                            {' '}
                            (<strong>{driveAuth.accountEmail}</strong>)
                          </>
                        ) : null}
                        . Google access tokens expire after ~1 hour — click <strong>Sync Now</strong>{' '}
                        to reconnect without re-entering your password.
                      </p>
                    ) : (
                      <p className="muted">
                        Sync your books, PDFs, covers, notes, highlights, lists, reading tracker,
                        notebooks, study planner, paper patterns, and custom fonts directly to your
                        own Google Drive (<strong>Hongakure/</strong>).
                      </p>
                    )}

                    <div className="tool-group">
                      {!driveAuth.connected && !driveAuth.hasGranted ? (
                        <button
                          type="button"
                          className="pixel-btn shelf-compact-btn"
                          disabled={syncBusy || !isOnline}
                          onClick={handleDriveSyncClick}
                        >
                          {syncBusy ? 'Connecting…' : '☁ Connect Google Drive'}
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="pixel-btn shelf-compact-btn"
                            disabled={syncBusy || !isOnline}
                            onClick={handleDriveSyncClick}
                          >
                            {syncBusy ? 'Syncing…' : '↻ Sync Now'}
                          </button>
                          <button
                            type="button"
                            className="pixel-btn shelf-compact-btn"
                            disabled={syncBusy}
                            onClick={handleDriveDisconnect}
                          >
                            Disconnect
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {syncProgress && (
                    <div className="sync-progress-box" role="status" aria-live="polite">
                      <p className="sync-progress-label">{syncProgress.label}</p>
                      {typeof syncProgress.percent === 'number' && (
                        <div
                          className="sync-progress-track"
                          role="progressbar"
                          aria-valuenow={syncProgress.percent}
                          aria-valuemin={0}
                          aria-valuemax={100}
                        >
                          <div
                            className="sync-progress-fill"
                            style={{ width: `${Math.max(4, Math.min(100, syncProgress.percent))}%` }}
                          />
                        </div>
                      )}
                    </div>
                  )}

                  {syncStatus && <p className="muted sync-msg">{syncStatus}</p>}

                  {syncError && (
                    <div className="sync-error-box" role="alert">
                      <strong>Sync Error:</strong> {syncError}
                    </div>
                  )}
                </div>

                <p className="settings-label">Backup &amp; Restore</p>
                <div className="backup-panel">
                  <div className="backup-folder-section">
                    <div className="backup-folder-head">
                      <span className="muted backup-sub-label">Backup Folder</span>
                      {dirPickerSupported && backupFolderHandle ? (
                        <span className="tag backup-folder-badge" title={backupFolderHandle.name}>
                          Folder: {backupFolderHandle.name}
                        </span>
                      ) : (
                        <span className="muted backup-folder-default">Default Download</span>
                      )}
                    </div>

                    {dirPickerSupported ? (
                      <div className="tool-group backup-folder-actions">
                        {backupFolderHandle ? (
                          <>
                            <button
                              type="button"
                              className="pixel-btn mini-btn"
                              disabled={backupBusy}
                              onClick={handleChooseBackupFolder}
                            >
                              Change Folder
                            </button>
                            <button
                              type="button"
                              className="pixel-btn mini-btn"
                              disabled={backupBusy}
                              onClick={handleResetBackupFolder}
                            >
                              Reset to Default Download
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            className="pixel-btn mini-btn"
                            disabled={backupBusy}
                            onClick={handleChooseBackupFolder}
                          >
                            Choose Backup Folder
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="backup-unsupported-row">
                        <button type="button" className="pixel-btn mini-btn" disabled>
                          Choose Backup Folder
                        </button>
                        <p className="muted backup-note">
                          {isCapacitorAndroid()
                            ? 'On Android, tap Export Backup to save or share your backup file.'
                            : 'Folder picker requires Chrome, Edge, or Opera — using standard download.'}
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="backup-naming-section">
                    <div className="backup-naming-row">
                      <span className="muted backup-sub-label">Backup File Mode</span>
                      <div className="btn-segment backup-naming-seg" role="group" aria-label="Backup file naming mode">
                        <button
                          type="button"
                          className="pixel-btn"
                          aria-pressed={backupNamingMode === 'dated'}
                          disabled={backupBusy}
                          onClick={() => handleChangeBackupNamingMode('dated')}
                        >
                          Keep dated backups
                        </button>
                        <button
                          type="button"
                          className="pixel-btn"
                          aria-pressed={backupNamingMode === 'overwrite'}
                          disabled={backupBusy}
                          onClick={() => handleChangeBackupNamingMode('overwrite')}
                        >
                          Overwrite one file
                        </button>
                      </div>
                    </div>
                    <p className="muted backup-note">
                      {backupNamingMode === 'dated'
                        ? 'Saves a new timestamped file (hongakure-backup-YYYY-MM-DD-HHmm.json).'
                        : 'Overwrites a single file (hongakure-backup.json).'}
                    </p>
                  </div>

                  <div className="tool-group">
                    <button
                      type="button"
                      className="pixel-btn"
                      disabled={backupBusy}
                      onClick={() => handleExportBackup()}
                    >
                      {backupBusy
                        ? 'Saving…'
                        : dirPickerSupported && backupFolderHandle
                          ? '↓ Save Backup to Folder'
                          : '↓ Export Backup'}
                    </button>
                    {savePickerSupported && (
                      <button
                        type="button"
                        className="pixel-btn"
                        disabled={backupBusy}
                        onClick={handleSaveBackupAs}
                      >
                        Save As…
                      </button>
                    )}
                    <label className="pixel-btn upload-btn">
                      ↑ Import Backup
                      <input
                        type="file"
                        accept="application/json,.json"
                        className="sr-only"
                        disabled={backupBusy}
                        onChange={handleImportBackup}
                      />
                    </label>
                  </div>

                  {backupStatus && (
                    <p className="backup-status-msg" role="status">
                      ♥ {backupStatus}
                    </p>
                  )}

                  {backupError && (
                    <div className="sync-error-box backup-error-box" role="alert">
                      <p className="backup-error-text">
                        <strong>Backup Error:</strong> {backupError.message}
                      </p>
                      {backupError.canRepick && (
                        <div className="tool-group backup-error-actions">
                          {dirPickerSupported && (
                            <button
                              type="button"
                              className="pixel-btn mini-btn"
                              disabled={backupBusy}
                              onClick={handleChooseBackupFolder}
                            >
                              Choose New Folder
                            </button>
                          )}
                          <button
                            type="button"
                            className="pixel-btn mini-btn"
                            disabled={backupBusy}
                            onClick={() => handleExportBackup({ forceStandardDownload: true })}
                          >
                            Download Instead
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {!backupStatus && !backupError && (
                    <p className="muted backup-note">
                      Save or restore your shelves, books, notes, highlights, lists, notebooks,
                      reading logs, and study planner.
                    </p>
                  )}
                </div>

                <div className="tool-group">
                  {resetStep === 1 ? (
                    <div className="clear-confirm-box">
                      <p className="clear-confirm-msg">
                        <strong>Are you sure?</strong> This will erase all local books, shelves, lists, notebooks, and logs on this device.
                      </p>
                      <div className="tool-group">
                        <button
                          type="button"
                          className="pixel-btn danger-btn"
                          onClick={() => setResetStep(2)}
                        >
                          Yes, I&apos;m sure
                        </button>
                        <button
                          type="button"
                          className="pixel-btn"
                          onClick={() => setResetStep(0)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : resetStep === 2 ? (
                    <div className="clear-confirm-box">
                      <p className="clear-confirm-msg">
                        <strong>Are you super duper sure?</strong> There is no undo unless you exported a backup or synced to the cloud!
                      </p>
                      <div className="tool-group">
                        <button
                          type="button"
                          className="pixel-btn danger-btn"
                          onClick={async () => {
                            await clearAllAppData(false)
                            window.location.reload()
                          }}
                        >
                          Yes, super duper sure — Clear All
                        </button>
                        <button
                          type="button"
                          className="pixel-btn"
                          onClick={() => setResetStep(0)}
                        >
                          Nevermind
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="pixel-btn"
                      onClick={() => setResetStep(1)}
                    >
                      <PixelBin /> Clear All Data
                    </button>
                  )}
                </div>
              </div>
            </PixelWindow>
          </div>
        </div>
      )}

      {addBookDialog && (
        <div className="modal-backdrop" onClick={() => setAddBookDialog(null)}>
          <div
            className="modal-slot edit-dialog-slot"
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-book-title"
            onClick={(event) => event.stopPropagation()}
          >
            <PixelWindow title="add_book.dlg" onClose={() => setAddBookDialog(null)}>
              <form className="shelf-dialog-form" onSubmit={handleSaveNewBook}>
                <h2 id="add-book-title">Add or Import Book</h2>

                <div className="import-box">
                  <div className="import-box-row">
                    <div>
                      <strong>Import a book file</strong>
                      <p className="muted">Supports .epub, .txt, and .md files</p>
                    </div>
                    <label className="pixel-btn upload-btn">
                      Choose File
                      <input
                        type="file"
                        accept=".epub,.txt,.md,text/plain,application/epub+zip"
                        className="sr-only"
                        onChange={handleImportBookFile}
                      />
                    </label>
                  </div>
                  {importStatus && <p className="import-ok">{importStatus}</p>}
                  {importError && <p className="upload-error">{importError}</p>}
                </div>

                <label className="book-edit-field">
                  <span className="muted">Title *</span>
                  <input
                    type="text"
                    className="pixel-input"
                    placeholder="e.g. Matcha Moon Chronicles"
                    value={addBookDialog.title}
                    onChange={(event) =>
                      setAddBookDialog((prev) => ({ ...prev, title: event.target.value }))
                    }
                    required
                  />
                </label>

                <div className="book-edit-row">
                  <label className="book-edit-field">
                    <span className="muted">Author</span>
                    <input
                      type="text"
                      className="pixel-input"
                      placeholder="e.g. Hana Mori"
                      value={addBookDialog.author}
                      onChange={(event) =>
                        setAddBookDialog((prev) => ({ ...prev, author: event.target.value }))
                      }
                    />
                  </label>
                  <label className="book-edit-field">
                    <span className="muted">Shelf</span>
                    <select
                      className="pixel-select"
                      value={addBookDialog.shelf}
                      onChange={(event) =>
                        setAddBookDialog((prev) => ({ ...prev, shelf: event.target.value }))
                      }
                    >
                      <option value="">Unassigned (All Books)</option>
                      {shelves.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="book-edit-field">
                    <span className="muted">Status</span>
                    <select
                      className="pixel-select"
                      value={addBookDialog.status}
                      onChange={(event) =>
                        setAddBookDialog((prev) => ({ ...prev, status: event.target.value }))
                      }
                    >
                      {BOOK_EDIT_STATUSES.map((status) => (
                        <option key={status} value={status}>
                          {status}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <label className="book-edit-field">
                  <span className="muted">Genre (comma-separated)</span>
                  <input
                    type="text"
                    className="pixel-input"
                    placeholder="e.g. Fantasy, Slice of Life"
                    value={addBookDialog.genre}
                    onChange={(event) =>
                      setAddBookDialog((prev) => ({ ...prev, genre: event.target.value }))
                    }
                  />
                </label>

                <label className="book-edit-field">
                  <span className="muted">Description</span>
                  <textarea
                    className="pixel-input book-edit-desc"
                    rows="2"
                    placeholder="Short synopsis..."
                    value={addBookDialog.description}
                    onChange={(event) =>
                      setAddBookDialog((prev) => ({ ...prev, description: event.target.value }))
                    }
                  />
                </label>

                {!addBookDialog.chapters && (
                  <label className="book-edit-field">
                    <span className="muted">First chapter text (optional)</span>
                    <textarea
                      className="pixel-input book-edit-desc"
                      rows="3"
                      placeholder="Paste or type text to read in the Reader tab (separate paragraphs with blank lines)..."
                      value={addBookDialog.manualText}
                      onChange={(event) =>
                        setAddBookDialog((prev) => ({ ...prev, manualText: event.target.value }))
                      }
                    />
                  </label>
                )}

                <div className="book-edit-field">
                  <span className="muted">Cover</span>
                  <CoverPicker
                    tone={addBookDialog.tone}
                    coverImage={addBookDialog.coverImage}
                    frame={addBookDialog.frame}
                    onToneChange={(nextTone) =>
                      setAddBookDialog((prev) => ({ ...prev, tone: nextTone }))
                    }
                    onImageChange={(nextImg) =>
                      setAddBookDialog((prev) => ({ ...prev, coverImage: nextImg }))
                    }
                    onFrameChange={(nextFrame) =>
                      setAddBookDialog((prev) => ({ ...prev, frame: nextFrame }))
                    }
                  />
                </div>

                <div className="modal-actions">
                  <button type="submit" className="pixel-btn">
                    ♥ Add to Shelf
                  </button>
                  <button
                    type="button"
                    className="pixel-btn"
                    onClick={() => setAddBookDialog(null)}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </PixelWindow>
          </div>
        </div>
      )}

      {selectedBook && (
        <div className="modal-backdrop" onClick={() => setSelected(null)}>
          <div
            className="modal-slot"
            role="dialog"
            aria-modal="true"
            aria-labelledby="book-dialog-title"
            onClick={(event) => event.stopPropagation()}
          >
            <PixelWindow title="book_info.dlg" onClose={() => setSelected(null)}>
              <div className="modal-layout">
                <div
                  className={`cover-slot modal-cover${coverFrameClass(getBookCover(selectedBook).frame)}`}
                >
                  <CoverArt
                    tone={getBookCover(selectedBook).tone}
                    coverImage={getBookCover(selectedBook).coverImage}
                    title={selectedBook.title}
                  />
                </div>
                <div>
                  <h2 id="book-dialog-title">{selectedBook.title}</h2>
                  <p className="muted">{selectedBook.author}</p>
                  <dl className="facts">
                    <div>
                      <dt>Shelf</dt>
                      <dd>{shelfLabel(selectedBook.shelf, shelves)}</dd>
                    </div>
                    <div>
                      <dt>Genre</dt>
                      <dd>{selectedBook.genre || '—'}</dd>
                    </div>
                    <div>
                      <dt>Status</dt>
                      <dd>{selectedBook.status}</dd>
                    </div>
                    <div>
                      <dt>Rating</dt>
                      <dd>★ {selectedBook.rating}</dd>
                    </div>
                    <div>
                      <dt>Progress</dt>
                      <dd className="progress">
                        <PixelHourglass />
                        {selectedBook.progress}
                      </dd>
                    </div>
                  </dl>
                  <p className="description">{selectedBook.description}</p>
                  <div className="modal-actions">
                    <button
                      type="button"
                      className="pixel-btn"
                      onClick={() => openBookInReader(selectedBook)}
                    >
                      <span className="ctx-heart">♥</span> Read
                    </button>
                    <button
                      type="button"
                      className="pixel-btn"
                      onClick={() => {
                        const target = selectedBook
                        setSelected(null)
                        openBookEdit(target)
                      }}
                    >
                      <PixelPencil /> Edit
                    </button>
                    <ExportMenu
                      label="↓ Export Book"
                      align="left"
                      direction="up"
                      formats={BOOK_EXPORT_FORMATS}
                      onSelect={(fmt) =>
                        exportDocument(
                          libraryBookToExportDoc(selectedBook),
                          fmt,
                          selectedBook.title,
                        )
                      }
                      title="Export book as PDF, Word, PowerPoint, ODT, EPUB, HTML, or TXT"
                    />
                  </div>
                </div>
              </div>
            </PixelWindow>
          </div>
        </div>
      )}

      {bookEdit && (
        <div className="modal-backdrop" onClick={() => setBookEdit(null)}>
          <div
            className="modal-slot edit-dialog-slot"
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-book-title"
            onClick={(event) => event.stopPropagation()}
          >
            <PixelWindow title="edit_book.dlg" onClose={() => setBookEdit(null)}>
              <form className="shelf-dialog-form" onSubmit={handleSaveBookEdit}>
                <h2 id="edit-book-title">Edit book</h2>
                <label className="book-edit-field">
                  <span className="muted">Title</span>
                  <input
                    type="text"
                    className="pixel-input"
                    value={bookEdit.title}
                    onChange={(event) =>
                      setBookEdit((prev) => ({ ...prev, title: event.target.value }))
                    }
                    required
                  />
                </label>
                <label className="book-edit-field">
                  <span className="muted">Author</span>
                  <input
                    type="text"
                    className="pixel-input"
                    value={bookEdit.author}
                    onChange={(event) =>
                      setBookEdit((prev) => ({ ...prev, author: event.target.value }))
                    }
                  />
                </label>
                <label className="book-edit-field">
                  <span className="muted">Shelf</span>
                  <select
                    className="pixel-select"
                    value={bookEdit.shelf}
                    onChange={(event) =>
                      setBookEdit((prev) => ({ ...prev, shelf: event.target.value }))
                    }
                  >
                    <option value="">Unassigned (All Books)</option>
                    {shelves.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="book-edit-field">
                  <span className="muted">Genre (comma-separated)</span>
                  <input
                    type="text"
                    className="pixel-input"
                    placeholder="e.g. Romance, Drama, Action"
                    value={bookEdit.genre}
                    onChange={(event) =>
                      setBookEdit((prev) => ({ ...prev, genre: event.target.value }))
                    }
                  />
                </label>
                <div className="book-edit-row">
                  <label className="book-edit-field">
                    <span className="muted">Status</span>
                    <select
                      className="pixel-select"
                      value={bookEdit.status}
                      onChange={(event) =>
                        setBookEdit((prev) => ({ ...prev, status: event.target.value }))
                      }
                    >
                      {BOOK_EDIT_STATUSES.map((status) => (
                        <option key={status} value={status}>
                          {status}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="book-edit-field">
                    <span className="muted">Rating</span>
                    <select
                      className="pixel-select"
                      value={bookEdit.rating}
                      onChange={(event) =>
                        setBookEdit((prev) => ({ ...prev, rating: event.target.value }))
                      }
                    >
                      {RATING_OPTIONS.map((rating) => (
                        <option key={rating} value={rating}>
                          {rating === '—' ? '—' : `★ ${rating}`}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="book-edit-field">
                    <span className="muted">Progress %</span>
                    <input
                      type="number"
                      className="pixel-input"
                      min="0"
                      max="100"
                      value={bookEdit.progress}
                      onChange={(event) =>
                        setBookEdit((prev) => ({ ...prev, progress: event.target.value }))
                      }
                    />
                  </label>
                </div>
                <label className="book-edit-field">
                  <span className="muted">Description</span>
                  <textarea
                    className="pixel-input book-edit-desc"
                    rows="3"
                    value={bookEdit.description}
                    onChange={(event) =>
                      setBookEdit((prev) => ({ ...prev, description: event.target.value }))
                    }
                  />
                </label>
                <div className="book-edit-field">
                  <span className="muted">Change Cover</span>
                  <CoverPicker
                    tone={getBookCover(
                      allBooks.find((b) => b.id === bookEdit.bookId) ?? {
                        id: bookEdit.bookId,
                      },
                    ).tone}
                    coverImage={getBookCover(
                      allBooks.find((b) => b.id === bookEdit.bookId) ?? {
                        id: bookEdit.bookId,
                      },
                    ).coverImage}
                    frame={getBookCover(
                      allBooks.find((b) => b.id === bookEdit.bookId) ?? {
                        id: bookEdit.bookId,
                      },
                    ).frame}
                    onToneChange={(nextTone) =>
                      updateBookCover(bookEdit.bookId, { tone: nextTone })
                    }
                    onImageChange={(nextImg) =>
                      updateBookCover(bookEdit.bookId, { coverImage: nextImg })
                    }
                    onFrameChange={(nextFrame) =>
                      updateBookCover(bookEdit.bookId, { frame: nextFrame })
                    }
                  />
                </div>
                <div className="modal-actions">
                  <button type="submit" className="pixel-btn">
                    ♥ Save
                  </button>
                  <button
                    type="button"
                    className="pixel-btn"
                    onClick={() => setBookEdit(null)}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </PixelWindow>
          </div>
        </div>
      )}

      {syncConflict && (
        <div
          className="modal-backdrop sync-conflict-backdrop"
          onClick={() => {
            if (!syncBusy) {
              syncConflictRef.current = null
              setSyncConflict(null)
            }
          }}
        >
          <div
            className="modal-slot sync-conflict-slot"
            role="dialog"
            aria-modal="true"
            aria-labelledby="sync-conflict-title"
            onClick={(event) => event.stopPropagation()}
          >
            <PixelWindow
              title="sync_conflict.dlg"
              onClose={
                syncBusy
                  ? undefined
                  : () => {
                      syncConflictRef.current = null
                      setSyncConflict(null)
                    }
              }
            >
              <div className="sync-conflict-body">
                <h2 id="sync-conflict-title">Sync Conflict Detected</h2>
                <p className="muted">
                  {syncConflict.message ||
                    'Both this device and Google Drive changed since your last sync. Nothing has been overwritten — pick which copy to keep:'}
                </p>

                <div className="sync-conflict-grid">
                  <div className="sync-conflict-card">
                    <p className="sync-conflict-card-title">This Device</p>
                    <p className="muted sync-conflict-meta">
                      Updated{' '}
                      {syncConflict.localModifiedAt
                        ? formatSyncTimestamp(syncConflict.localModifiedAt, timeFormat)
                        : 'recently'}
                    </p>
                    <p className="sync-conflict-summary">
                      {formatConflictSummary(syncConflict.localSummary)}
                    </p>
                  </div>

                  <div className="sync-conflict-card">
                    <p className="sync-conflict-card-title">Google Drive</p>
                    <p className="muted sync-conflict-meta">
                      Updated{' '}
                      {syncConflict.remoteModifiedAt
                        ? formatSyncTimestamp(syncConflict.remoteModifiedAt, timeFormat)
                        : 'recently'}
                    </p>
                    <p className="sync-conflict-summary">
                      {formatConflictSummary(syncConflict.remoteSummary)}
                    </p>
                  </div>
                </div>

                {syncProgress && (
                  <div className="sync-progress-box" role="status" aria-live="polite">
                    <p className="sync-progress-label">{syncProgress.label}</p>
                    {typeof syncProgress.percent === 'number' && (
                      <div
                        className="sync-progress-track"
                        role="progressbar"
                        aria-valuenow={syncProgress.percent}
                        aria-valuemin={0}
                        aria-valuemax={100}
                      >
                        <div
                          className="sync-progress-fill"
                          style={{ width: `${Math.max(4, Math.min(100, syncProgress.percent))}%` }}
                        />
                      </div>
                    )}
                  </div>
                )}

                {syncError && (
                  <div className="sync-error-box" role="alert">
                    <strong>Sync Error:</strong> {syncError}
                  </div>
                )}

                <div className="sync-conflict-actions">
                  <button
                    type="button"
                    className="pixel-btn"
                    disabled={syncBusy || !isOnline}
                    onClick={() => handleResolveSyncConflict('use-local')}
                  >
                    {syncBusy ? 'Syncing…' : "Use This Device's Data"}
                  </button>
                  <button
                    type="button"
                    className="pixel-btn"
                    disabled={syncBusy || !isOnline}
                    onClick={() => handleResolveSyncConflict('use-remote')}
                  >
                    {syncBusy ? 'Syncing…' : "Use Google Drive's Data"}
                  </button>
                  <button
                    type="button"
                    className="pixel-btn"
                    disabled={syncBusy}
                    onClick={() => {
                      syncConflictRef.current = null
                      setSyncConflict(null)
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </PixelWindow>
          </div>
        </div>
      )}

      {quickSyncToast && !settingsOpen && (
        <div className="quick-sync-toast" role="alert" aria-live="polite">
          <div className="quick-sync-toast-head">
            <span className="quick-sync-toast-badge" aria-hidden="true">!</span>
            <strong>Google Drive Sync</strong>
            <button
              type="button"
              className="title-x quick-sync-toast-close"
              aria-label="Dismiss sync notice"
              onClick={() => setQuickSyncToast('')}
            >
              ×
            </button>
          </div>
          <p className="quick-sync-toast-msg">{quickSyncToast}</p>
          <div className="quick-sync-toast-actions">
            <button
              type="button"
              className="pixel-btn mini-btn"
              onClick={() => {
                setQuickSyncToast('')
                setSettingsOpen(true)
              }}
            >
              Open Sync Settings
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
