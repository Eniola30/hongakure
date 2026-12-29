import { useEffect, useRef, useState } from 'react'
import { normalizeGenres, parseGenres, views } from './books.js'
import { CoverArt, CoverPicker, coverFrameClass } from './CoverArt.jsx'
import { ExportMenu } from './ExportMenu.jsx'
import {
  READING_LIST_DATA_FORMATS,
  READING_LIST_DOC_FORMATS,
  allReadingListsToExportData,
  exportStructuredList,
  readingListToExportData,
} from './exporters.js'
import { PixelWindow } from './PixelWindow.jsx'
import {
  ContextDeleteItem,
  PixelContextMenu,
  useItemContextTrigger,
} from './PixelContextMenu.jsx'
import { PixelArrow, PixelPencil } from './icons.jsx'
import { MalDetailsModal } from './MalDetailsModal.jsx'
import {
  fetchJikanDetailsForItem,
  hasMalId,
  itemNeedsMalDetails,
  mergeJikanDetailsIntoItem,
} from './malDetailsFetch.js'
import { MalImportModal } from './MalImportModal.jsx'
import { applyMalImport, parseMalExportFile } from './malImport.js'
import { idbSet, loadHeavyKey } from './storage.js'

const READING_LIST_EXPORT_GROUPS = [
  { heading: 'Document & eBook', formats: READING_LIST_DOC_FORMATS },
  { heading: 'List Data', formats: READING_LIST_DATA_FORMATS },
]
const READING_LIST_ALL_FORMATS = [...READING_LIST_DOC_FORMATS, ...READING_LIST_DATA_FORMATS]

const STORAGE_KEY = 'pink-shelf-lists-v2'
const SORT_KEY = 'pink-lists-sort'
const VIEW_KEY = 'pink-lists-view'
const ACTIVE_LIST_KEY = 'pink-lists-active'

const LIST_STATUS_OPTIONS = ['Planned', 'Watching', 'Reading', 'Finished', 'On Hold', 'Dropped']
const RELEASE_STATUS_OPTIONS = [
  'Unconfirmed',
  'Confirmed',
  'New Release',
  'Airing',
  'Hiatus',
  'Complete',
  'Cancelled',
]

const LEGACY_STATUS_MAP = {
  'Plan to Read': 'Planned',
  'Currently Reading': 'Reading',
  Favorites: 'Finished',
}
const LEGACY_RELEASE_MAP = {
  Ongoing: 'Airing',
  Completed: 'Complete',
  'On Hiatus': 'Hiatus',
}

function normalizeItem(item) {
  const status = LIST_STATUS_OPTIONS.includes(item.status)
    ? item.status
    : (LEGACY_STATUS_MAP[item.status] ?? 'Planned')

  let releaseStatus = item.releaseStatus
  let length = item.length ?? ''
  if (!RELEASE_STATUS_OPTIONS.includes(releaseStatus)) {
    if (LEGACY_RELEASE_MAP[releaseStatus]) {
      releaseStatus = LEGACY_RELEASE_MAP[releaseStatus]
    } else {
      if (releaseStatus && !length) length = releaseStatus
      releaseStatus = 'Unconfirmed'
    }
  }

  return {
    ...item,
    status,
    releaseStatus,
    length,
    progress: item.progress ?? '',
    releaseDate: item.releaseDate ?? '',
    startDate: item.startDate ?? '',
    finishDate: item.finishDate ?? '',
    tags: item.tags ?? '',
    comments: item.comments ?? '',
    description: item.description ?? '',
    notes: item.notes ?? '',
    coverFrame: item.coverFrame || 'classic',
  }
}

const SORT_OPTIONS = [
  { id: 'custom', label: 'Custom Order' },
  { id: 'alphabet', label: 'Alphabet' },
  { id: 'author', label: 'Author' },
  { id: 'releaseDate', label: 'Release Date' },
  { id: 'status', label: 'Status' },
  { id: 'rating', label: 'Rating' },
]

function loadSortState() {
  try {
    const raw = localStorage.getItem(SORT_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (
        parsed &&
        typeof parsed.sortBy === 'string' &&
        (parsed.sortDir === 'asc' || parsed.sortDir === 'desc')
      ) {
        return parsed
      }
    }
  } catch {
    /* Fall back to default sort. */
  }
  return { sortBy: 'custom', sortDir: 'asc' }
}

function loadView() {
  try {
    const raw = localStorage.getItem(VIEW_KEY)
    if (raw && views.some((item) => item.id === raw)) return raw
  } catch {
    /* Fall back to default view. */
  }
  return 'list'
}

const RELEASE_MONTHS = [
  { value: '01', short: 'Jan', full: 'January' },
  { value: '02', short: 'Feb', full: 'February' },
  { value: '03', short: 'Mar', full: 'March' },
  { value: '04', short: 'Apr', full: 'April' },
  { value: '05', short: 'May', full: 'May' },
  { value: '06', short: 'Jun', full: 'June' },
  { value: '07', short: 'Jul', full: 'July' },
  { value: '08', short: 'Aug', full: 'August' },
  { value: '09', short: 'Sep', full: 'September' },
  { value: '10', short: 'Oct', full: 'October' },
  { value: '11', short: 'Nov', full: 'November' },
  { value: '12', short: 'Dec', full: 'December' },
]

function maxDayForMonth(yearStr, monthStr) {
  const m = Number.parseInt(monthStr, 10)
  if (!m || m < 1 || m > 12) return 31
  const y = yearStr && yearStr.length === 4 ? Number.parseInt(yearStr, 10) : 2024
  return new Date(y, m, 0).getDate()
}

function parseReleaseDateParts(raw) {
  const value = String(raw ?? '').trim()
  if (!value) return { year: '', month: '', day: '' }

  let match = /^(\d{1,4})-(\d{2})-(\d{1,2})$/.exec(value)
  if (match) return { year: match[1], month: match[2], day: match[3] }

  match = /^(\d{1,4})-(\d{2})$/.exec(value)
  if (match) return { year: match[1], month: match[2], day: '' }

  match = /^(\d{1,4})--(\d{1,2})$/.exec(value)
  if (match) return { year: match[1], month: '', day: match[2] }

  match = /^(\d{1,4})$/.exec(value)
  if (match) return { year: match[1], month: '', day: '' }

  match = /^--(\d{2})-(\d{1,2})$/.exec(value)
  if (match) return { year: '', month: match[1], day: match[2] }

  match = /^--(\d{2})$/.exec(value)
  if (match) return { year: '', month: match[1], day: '' }

  match = /^---(\d{1,2})$/.exec(value)
  if (match) return { year: '', month: '', day: match[1] }

  const parsed = Date.parse(value)
  if (!Number.isNaN(parsed)) {
    const d = new Date(parsed)
    return {
      year: String(d.getUTCFullYear()),
      month: String(d.getUTCMonth() + 1).padStart(2, '0'),
      day: String(d.getUTCDate()).padStart(2, '0'),
    }
  }
  return { year: '', month: '', day: '' }
}

function composeReleaseDate({ year = '', month = '', day = '' }, { normalize = false } = {}) {
  const y = String(year).replace(/\D/g, '').slice(0, 4)
  const mRaw = String(month).replace(/\D/g, '').slice(0, 2)
  const m = RELEASE_MONTHS.some((entry) => entry.value === mRaw) ? mRaw : ''
  let d = String(day).replace(/\D/g, '').slice(0, 2)

  if (normalize && d) {
    const n = Number.parseInt(d, 10)
    if (Number.isNaN(n) || n < 1) {
      d = ''
    } else {
      const clamped = Math.min(n, maxDayForMonth(y, m))
      d = String(clamped).padStart(2, '0')
    }
  }

  if (!y && !m && !d) return ''
  if (y && m && d) return `${y}-${m}-${d}`
  if (y && m) return `${y}-${m}`
  if (y && d) return `${y}--${d}`
  if (y) return y
  if (m && d) return `--${m}-${d}`
  if (m) return `--${m}`
  return `---${d}`
}

function normalizeReleaseDate(raw) {
  return composeReleaseDate(parseReleaseDateParts(raw), { normalize: true })
}

function formatReleaseDate(raw) {
  const value = String(raw ?? '').trim()
  if (!value) return ''
  const { year, month, day } = parseReleaseDateParts(value)
  const monthInfo = RELEASE_MONTHS.find((entry) => entry.value === month)
  const dayNum = day ? Number.parseInt(day, 10) : 0
  const validDay = dayNum >= 1 && dayNum <= 31

  if (year && monthInfo && validDay) return `${dayNum} ${monthInfo.short} ${year}`
  if (year && monthInfo) return `${monthInfo.full} ${year}`
  if (year && validDay) return `${year} (Day ${dayNum})`
  if (year) return year
  if (monthInfo && validDay) return `${dayNum} ${monthInfo.short}`
  if (monthInfo) return monthInfo.full
  if (validDay) return `Day ${dayNum}`
  return value
}

function releaseDateSortMeta(raw) {
  const { year, month, day } = parseReleaseDateParts(raw)
  const y = year ? Number.parseInt(year, 10) : Number.NaN
  const m = month ? Number.parseInt(month, 10) : Number.NaN
  const d = day ? Number.parseInt(day, 10) : Number.NaN

  if (!Number.isNaN(y) && y > 0) {
    const monthIdx = !Number.isNaN(m) && m >= 1 && m <= 12 ? m - 1 : 11
    const dayVal =
      !Number.isNaN(d) && d >= 1
        ? Math.min(d, maxDayForMonth(year, month))
        : maxDayForMonth(year, !Number.isNaN(m) ? month : '12')
    const time = Date.UTC(
      y,
      monthIdx,
      dayVal,
      Number.isNaN(d) ? 23 : 0,
      Number.isNaN(m) ? 59 : 0,
    )
    return { tier: 0, value: time }
  }
  if (!Number.isNaN(m) && m >= 1 && m <= 12) {
    const dayVal = !Number.isNaN(d) && d >= 1 ? Math.min(d, 31) : 32
    return { tier: 1, value: m * 100 + dayVal }
  }
  if (!Number.isNaN(d) && d >= 1) {
    return { tier: 2, value: d }
  }
  return { tier: 3, value: Number.NaN }
}

function ReleaseDateInput({ value, onChange }) {
  const { year, month, day } = parseReleaseDateParts(value)

  const handleMonthChange = (event) => {
    const nextMonth = event.target.value
    let nextDay = day
    if (nextDay) {
      const n = Number.parseInt(nextDay, 10)
      const max = maxDayForMonth(year, nextMonth)
      if (!Number.isNaN(n) && n > max) {
        nextDay = String(max).padStart(2, '0')
      }
    }
    onChange(composeReleaseDate({ year, month: nextMonth, day: nextDay }))
  }

  const handleDayChange = (event) => {
    const nextDay = event.target.value.replace(/\D/g, '').slice(0, 2)
    onChange(composeReleaseDate({ year, month, day: nextDay }))
  }

  const handleDayBlur = () => {
    if (!day) return
    const normalized = normalizeReleaseDate(value)
    if (normalized !== value) onChange(normalized)
  }

  const handleYearChange = (event) => {
    const nextYear = event.target.value.replace(/\D/g, '').slice(0, 4)
    let nextDay = day
    if (nextDay && month && nextYear.length === 4) {
      const n = Number.parseInt(nextDay, 10)
      const max = maxDayForMonth(nextYear, month)
      if (!Number.isNaN(n) && n > max) {
        nextDay = String(max).padStart(2, '0')
      }
    }
    onChange(composeReleaseDate({ year: nextYear, month, day: nextDay }))
  }

  return (
    <div className="field field-wide" role="group" aria-label="Release Date">
      <span className="release-date-label">
        <span>Release Date</span>
        <span className="release-date-hint muted">year, month, or full date</span>
      </span>
      <div className={`release-date-inputs${value ? ' has-value' : ''}`}>
        <input
          type="text"
          inputMode="numeric"
          maxLength={2}
          className="pixel-input"
          placeholder="Day"
          aria-label="Release day"
          value={day}
          onChange={handleDayChange}
          onBlur={handleDayBlur}
        />
        <select
          className="pixel-select"
          aria-label="Release month"
          value={month}
          onChange={handleMonthChange}
        >
          <option value="">Month</option>
          {RELEASE_MONTHS.map((entry) => (
            <option key={entry.value} value={entry.value}>
              {entry.full}
            </option>
          ))}
        </select>
        <input
          type="text"
          inputMode="numeric"
          maxLength={4}
          className="pixel-input"
          placeholder="Year"
          aria-label="Release year"
          value={year}
          onChange={handleYearChange}
        />
        {value && (
          <button
            type="button"
            className="pixel-btn release-date-clear"
            onClick={() => onChange('')}
            title="Clear release date"
            aria-label="Clear release date"
          >
            ×
          </button>
        )}
      </div>
    </div>
  )
}

function sortListItems(items, sortBy, sortDir) {
  if (sortBy === 'custom') return items
  const dir = sortDir === 'desc' ? -1 : 1
  return [...items].sort((a, b) => {
    if (sortBy === 'alphabet') {
      return a.title.localeCompare(b.title) * dir
    }
    if (sortBy === 'author') {
      const cmp = (a.author || '').localeCompare(b.author || '') * dir
      return cmp !== 0 ? cmp : a.title.localeCompare(b.title)
    }
    if (sortBy === 'releaseDate') {
      const aMeta = releaseDateSortMeta(a.releaseDate)
      const bMeta = releaseDateSortMeta(b.releaseDate)
      if (aMeta.tier !== bMeta.tier) return aMeta.tier - bMeta.tier
      if (aMeta.tier === 3) return 0
      return (aMeta.value - bMeta.value) * dir
    }
    if (sortBy === 'status') {
      const aIdx = LIST_STATUS_OPTIONS.indexOf(a.status)
      const bIdx = LIST_STATUS_OPTIONS.indexOf(b.status)
      return (
        (aIdx === -1 ? LIST_STATUS_OPTIONS.length : aIdx) -
        (bIdx === -1 ? LIST_STATUS_OPTIONS.length : bIdx)
      ) * dir
    }
    if (sortBy === 'rating') {
      const aRate = Number.parseFloat(a.rating)
      const bRate = Number.parseFloat(b.rating)
      const aValid = !Number.isNaN(aRate)
      const bValid = !Number.isNaN(bRate)
      if (!aValid && !bValid) return 0
      if (!aValid) return 1
      if (!bValid) return -1
      return (aRate - bRate) * dir
    }
    return 0
  })
}

const STARTER_LISTS = []

function loadInitialLists() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return STARTER_LISTS
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return STARTER_LISTS
    return parsed.map((list) => ({
      ...list,
      items: (list.items ?? []).map(normalizeItem),
    }))
  } catch {
    return STARTER_LISTS
  }
}

function loadActiveListId() {
  try {
    return localStorage.getItem(ACTIVE_LIST_KEY)
  } catch {
    return null
  }
}

export function ReadingListsView({ rememberLastOpen = true, resetTick = 0 }) {
  const [lists, setLists] = useState(loadInitialLists)
  const [activeListId, setActiveListId] = useState(() =>
    rememberLastOpen ? loadActiveListId() : null,
  )
  const [searchQuery, setSearchQuery] = useState('')

  // Overview new / edit list states
  const [showNewListForm, setShowNewListForm] = useState(false)
  const [newListName, setNewListName] = useState('')
  const [newListDesc, setNewListDesc] = useState('')
  const [newListTone, setNewListTone] = useState('pink')
  const [newListCover, setNewListCover] = useState('')
  const [newListFrame, setNewListFrame] = useState('classic')
  const [editingList, setEditingList] = useState(null)

  // Inside-a-list filter, context menu & add/edit item states
  const [filterRelease, setFilterRelease] = useState('All')
  const [filterStatus, setFilterStatus] = useState('All')
  const [filterGenre, setFilterGenre] = useState('All')
  const [listSort, setListSort] = useState(loadSortState)
  const [listView, setListView] = useState(loadView)
  const [releaseMenuOpen, setReleaseMenuOpen] = useState(false)
  const [statusMenuOpen, setStatusMenuOpen] = useState(false)
  const [genreMenuOpen, setGenreMenuOpen] = useState(false)
  const [showItemForm, setShowItemForm] = useState(false)
  const [itemMenu, setItemMenu] = useState(null)
  const [listMenu, setListMenu] = useState(null)
  const [editingItem, setEditingItem] = useState(null)
  const [viewingItem, setViewingItem] = useState(null)
  const [malImportData, setMalImportData] = useState(null)
  const [malBusy, setMalBusy] = useState(false)
  const [malNotice, setMalNotice] = useState(null)
  const [malFetchListId, setMalFetchListId] = useState(null)
  const [singleFetchBusy, setSingleFetchBusy] = useState(false)
  const [singleFetchNotice, setSingleFetchNotice] = useState(null)
  const malFileInputRef = useRef(null)
  const singleFetchAbortRef = useRef(null)

  const [itemTitle, setItemTitle] = useState('')
  const [itemAuthor, setItemAuthor] = useState('')
  const [itemStatus, setItemStatus] = useState('Planned')
  const [itemReleaseStatus, setItemReleaseStatus] = useState('Unconfirmed')
  const [itemGenre, setItemGenre] = useState('')
  const [itemReleaseDate, setItemReleaseDate] = useState('')
  const [itemDescription, setItemDescription] = useState('')
  const [itemRating, setItemRating] = useState('—')
  const [itemTone, setItemTone] = useState('pink')
  const [itemCover, setItemCover] = useState('')
  const [itemFrame, setItemFrame] = useState('classic')
  const [itemNotes, setItemNotes] = useState('')
  const [hydrated, setHydrated] = useState(false)
  const idbHydrated = useRef(false)
  const lastResetTick = useRef(resetTick)

  useEffect(() => {
    let active = true
    loadHeavyKey(STORAGE_KEY, null).then((saved) => {
      if (!active) return
      if (Array.isArray(saved)) {
        setLists(
          saved.map((list) => ({
            ...list,
            items: Array.isArray(list.items) ? list.items.map(normalizeItem) : [],
          })),
        )
      }
      idbHydrated.current = true
      setHydrated(true)
    })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!idbHydrated.current) return
    idbSet(STORAGE_KEY, lists)
  }, [lists])

  useEffect(() => {
    if (!hydrated) return
    try {
      if (activeListId && lists.some((list) => list.id === activeListId)) {
        localStorage.setItem(ACTIVE_LIST_KEY, activeListId)
      } else if (
        rememberLastOpen ||
        (activeListId && !lists.some((list) => list.id === activeListId))
      ) {
        localStorage.removeItem(ACTIVE_LIST_KEY)
      }
    } catch {
      /* Ignore storage restrictions. */
    }
  }, [activeListId, lists, hydrated, rememberLastOpen])

  useEffect(() => {
    if (resetTick !== lastResetTick.current) {
      lastResetTick.current = resetTick
      if (!rememberLastOpen) {
        setActiveListId(null)
        setShowItemForm(false)
        setItemMenu(null)
        setEditingItem(null)
        setViewingItem(null)
        setMalFetchListId(null)
      }
    }
  }, [resetTick, rememberLastOpen])

  useEffect(() => {
    try {
      localStorage.setItem(SORT_KEY, JSON.stringify(listSort))
    } catch {
      /* Ignore storage restrictions. */
    }
  }, [listSort])

  useEffect(() => {
    try {
      localStorage.setItem(VIEW_KEY, listView)
    } catch {
      /* Ignore storage restrictions. */
    }
  }, [listView])

  useEffect(() => {
    if (!releaseMenuOpen && !statusMenuOpen && !genreMenuOpen) return undefined
    const closeMenus = () => {
      setReleaseMenuOpen(false)
      setStatusMenuOpen(false)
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
  }, [releaseMenuOpen, statusMenuOpen, genreMenuOpen])

  const listContextTrigger = useItemContextTrigger((x, y, list) => {
    setItemMenu(null)
    setListMenu({ x, y, openedAt: Date.now(), list, exportPicker: false })
  })

  const itemContextTrigger = useItemContextTrigger((x, y, item) => {
    setListMenu(null)
    setItemMenu({ x, y, openedAt: Date.now(), item, movePicker: false })
  })

  useEffect(() => {
    if (!editingItem && !editingList && !viewingItem && !malImportData && !malFetchListId)
      return undefined
    const onKey = (event) => {
      if (event.key === 'Escape') {
        setEditingItem(null)
        setEditingList(null)
        setViewingItem(null)
        setMalImportData(null)
        setMalFetchListId(null)
      }
    }
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = ''
      window.removeEventListener('keydown', onKey)
    }
  }, [editingItem, editingList, viewingItem, malImportData, malFetchListId])

  useEffect(() => {
    singleFetchAbortRef.current?.abort()
    singleFetchAbortRef.current = null
    setSingleFetchBusy(false)
    setSingleFetchNotice(null)
  }, [viewingItem?.id])

  useEffect(() => () => {
    singleFetchAbortRef.current?.abort()
  }, [])

  const activeList = lists.find((list) => list.id === activeListId) ?? null

  function openList(listId) {
    setActiveListId(listId)
    setFilterRelease('All')
    setFilterStatus('All')
    setFilterGenre('All')
    setReleaseMenuOpen(false)
    setStatusMenuOpen(false)
    setGenreMenuOpen(false)
    setItemMenu(null)
    setListMenu(null)
    setShowItemForm(false)
  }

  function openListContextMenu(event, list) {
    event.preventDefault()
    event.stopPropagation()
    setReleaseMenuOpen(false)
    setStatusMenuOpen(false)
    setGenreMenuOpen(false)
    setItemMenu(null)
    const menuWidth = 200
    const menuHeight = 260
    const x = Math.min(event.clientX, Math.max(8, window.innerWidth - menuWidth - 8))
    const y = Math.min(event.clientY, Math.max(8, window.innerHeight - menuHeight - 8))
    setListMenu({ x, y, list, exportPicker: false })
  }

  function handleCreateList(event) {
    event.preventDefault()
    const cleanName = newListName.trim()
    if (!cleanName) return

    const created = {
      id: `list-${Date.now()}`,
      name: cleanName,
      description: newListDesc.trim() || 'Custom reading list',
      tone: newListTone,
      coverImage: newListCover,
      coverFrame: newListFrame,
      items: [],
    }
    setLists((prev) => [...prev, created])
    setNewListName('')
    setNewListDesc('')
    setNewListTone('pink')
    setNewListCover('')
    setNewListFrame('classic')
    setShowNewListForm(false)
  }

  function handleSaveListEdit(event) {
    event.preventDefault()
    if (!editingList) return
    const cleanName = editingList.name.trim()
    if (!cleanName) return

    setLists((prev) =>
      prev.map((list) =>
        list.id === editingList.id
          ? {
              ...list,
              name: cleanName,
              description: editingList.description.trim() || 'Custom reading list',
              tone: editingList.tone,
              coverImage: editingList.coverImage || '',
              coverFrame: editingList.coverFrame || 'classic',
            }
          : list,
      ),
    )
    setEditingList(null)
  }

  function closeActiveList() {
    setActiveListId(null)
    try {
      localStorage.removeItem(ACTIVE_LIST_KEY)
    } catch {
      /* Ignore storage restrictions. */
    }
  }

  function handleDeleteList(listId) {
    setLists((prev) => prev.filter((list) => list.id !== listId))
    if (activeListId === listId) {
      closeActiveList()
    }
  }

  function handleAddItem(event) {
    event.preventDefault()
    if (!activeList) return
    const cleanTitle = itemTitle.trim()
    if (!cleanTitle) return

    const newItem = {
      id: `item-${Date.now()}`,
      title: cleanTitle,
      author: itemAuthor.trim() || 'Unknown Creator',
      status: LIST_STATUS_OPTIONS.includes(itemStatus) ? itemStatus : 'Planned',
      genre: normalizeGenres(itemGenre) || 'General',
      releaseStatus: RELEASE_STATUS_OPTIONS.includes(itemReleaseStatus)
        ? itemReleaseStatus
        : 'Unconfirmed',
      length: '',
      releaseDate: normalizeReleaseDate(itemReleaseDate),
      description: itemDescription.trim(),
      rating: itemRating.trim() || '—',
      tone: itemTone,
      coverImage: itemCover,
      coverFrame: itemFrame,
      notes: itemNotes.trim(),
    }

    setLists((prev) =>
      prev.map((list) =>
        list.id === activeList.id ? { ...list, items: [newItem, ...list.items] } : list,
      ),
    )

    setItemTitle('')
    setItemAuthor('')
    setItemStatus('Planned')
    setItemReleaseStatus('Unconfirmed')
    setItemGenre('')
    setItemReleaseDate('')
    setItemDescription('')
    setItemRating('—')
    setItemTone('pink')
    setItemCover('')
    setItemFrame('classic')
    setItemNotes('')
    setShowItemForm(false)
  }

  function openItemContextMenu(event, item) {
    event.preventDefault()
    event.stopPropagation()
    setReleaseMenuOpen(false)
    setStatusMenuOpen(false)
    setGenreMenuOpen(false)
    const menuWidth = 176
    const menuHeight = 140
    const x = Math.min(event.clientX, Math.max(8, window.innerWidth - menuWidth - 8))
    const y = Math.min(event.clientY, Math.max(8, window.innerHeight - menuHeight - 8))
    setItemMenu({ x, y, item, movePicker: false })
  }

  function handleMoveItem(item, targetListId) {
    if (!activeList || targetListId === activeList.id) {
      setItemMenu(null)
      return
    }
    setItemMenu(null)
    setLists((prev) =>
      prev.map((list) => {
        if (list.id === activeList.id) {
          return { ...list, items: list.items.filter((entry) => entry.id !== item.id) }
        }
        if (list.id === targetListId) {
          return { ...list, items: [item, ...list.items] }
        }
        return list
      }),
    )
  }

  function startEditItem(item) {
    setItemMenu(null)
    setEditingItem({
      ...item,
      coverImage: item.coverImage || '',
      tone: item.tone || 'pink',
      coverFrame: item.coverFrame || 'classic',
    })
  }

  function handleSaveItemEdit(event) {
    event.preventDefault()
    if (!activeList || !editingItem) return
    const cleanTitle = editingItem.title.trim()
    if (!cleanTitle) return

    const updated = {
      ...editingItem,
      title: cleanTitle,
      author: editingItem.author.trim() || (editingItem.malId ? '' : 'Unknown Creator'),
      status: LIST_STATUS_OPTIONS.includes(editingItem.status)
        ? editingItem.status
        : 'Planned',
      genre: normalizeGenres(editingItem.genre) || 'General',
      releaseStatus: RELEASE_STATUS_OPTIONS.includes(editingItem.releaseStatus)
        ? editingItem.releaseStatus
        : 'Unconfirmed',
      length: (editingItem.length ?? '').trim(),
      progress: (editingItem.progress ?? '').trim(),
      releaseDate: normalizeReleaseDate(editingItem.releaseDate),
      description: (editingItem.description ?? '').trim(),
      rating: editingItem.rating.trim() || '—',
      notes: editingItem.notes.trim(),
    }

    setLists((prev) =>
      prev.map((list) =>
        list.id === activeList.id
          ? {
              ...list,
              items: list.items.map((item) => (item.id === updated.id ? updated : item)),
            }
          : list,
      ),
    )
    setEditingItem(null)
  }

  function handleRemoveItem(itemId) {
    if (!activeList) return
    setItemMenu(null)
    setLists((prev) =>
      prev.map((list) =>
        list.id === activeList.id
          ? { ...list, items: list.items.filter((item) => item.id !== itemId) }
          : list,
      ),
    )
  }

  function triggerMalFilePicker() {
    setMalNotice(null)
    if (malFileInputRef.current) {
      malFileInputRef.current.value = ''
      malFileInputRef.current.click()
    }
  }

  async function handleMalFileChange(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setMalBusy(true)
    setMalNotice(null)
    try {
      const parsed = await parseMalExportFile(file)
      setMalImportData({ ...parsed, importKey: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}` })
    } catch (error) {
      setMalNotice({
        kind: 'error',
        text: error?.message || 'Could not read that MyAnimeList export file.',
      })
    } finally {
      setMalBusy(false)
    }
  }

  function handleConfirmMalImport(options) {
    if (!malImportData) return
    try {
      const { lists: nextLists, summary } = applyMalImport(lists, malImportData, options)
      const normalized = nextLists.map((list) => ({
        ...list,
        items: Array.isArray(list.items) ? list.items.map(normalizeItem) : [],
      }))
      setLists(normalized)
      idbSet(STORAGE_KEY, normalized)
      setMalImportData(null)

      const parts = []
      if (summary.added > 0) parts.push(`${summary.added} added`)
      if (summary.updated > 0) parts.push(`${summary.updated} updated`)
      if (summary.skipped > 0) parts.push(`${summary.skipped} skipped`)
      const listHint =
        summary.createdListNames.length > 1
          ? ` across ${summary.createdListNames.length} lists`
          : summary.createdListNames.length === 1
            ? ` into “${summary.createdListNames[0]}”`
            : ''
      setMalNotice({
        kind: 'ok',
        text: `Imported from MyAnimeList${listHint}: ${parts.join(', ') || 'no changes'}.`,
        targetListId: summary.targetListId || null,
      })
    } catch (error) {
      setMalNotice({
        kind: 'error',
        text: error?.message || 'Could not import from MyAnimeList.',
      })
    }
  }

  const malFileInput = (
    <input
      ref={malFileInputRef}
      type="file"
      accept=".xml,.gz,.xml.gz,application/xml,text/xml,application/gzip,application/x-gzip"
      className="sr-only"
      aria-label="Upload MyAnimeList XML or XML.GZ export"
      onChange={handleMalFileChange}
    />
  )

  const malNoticeBanner = malNotice && (
    <div
      className={`mal-notice-banner${malNotice.kind === 'error' ? ' is-error' : ''}`}
      role={malNotice.kind === 'error' ? 'alert' : 'status'}
    >
      <span className={malNotice.kind === 'error' ? 'upload-error' : 'import-ok'}>
        {malNotice.text}
      </span>
      <div className="mal-notice-actions">
        {malNotice.targetListId && malNotice.targetListId !== activeListId && (
          <button
            type="button"
            className="pixel-btn mini-btn"
            onClick={() => {
              openList(malNotice.targetListId)
              setMalNotice(null)
            }}
          >
            Open List →
          </button>
        )}
        <button
          type="button"
          className="pixel-btn mini-btn"
          aria-label="Dismiss import message"
          onClick={() => setMalNotice(null)}
        >
          ×
        </button>
      </div>
    </div>
  )

  function handleMalItemFetched(listId, updatedItem) {
    const normalizedItem = normalizeItem(updatedItem)
    setLists((prev) =>
      prev.map((list) =>
        list.id === listId
          ? {
              ...list,
              items: list.items.map((item) =>
                item.id === normalizedItem.id ? normalizedItem : item,
              ),
            }
          : list,
      ),
    )
    setViewingItem((prev) => (prev && prev.id === normalizedItem.id ? normalizedItem : prev))
  }

  async function handleFetchSingleMalItem(item) {
    if (!activeList || !hasMalId(item) || singleFetchBusy) return
    singleFetchAbortRef.current?.abort()
    const controller = new AbortController()
    singleFetchAbortRef.current = controller
    const refreshAll = !itemNeedsMalDetails(item)

    setSingleFetchBusy(true)
    setSingleFetchNotice({ kind: 'info', text: 'Fetching details from MyAnimeList…' })

    try {
      const details = await fetchJikanDetailsForItem(item, {
        signal: controller.signal,
        onRateLimitWait: (seconds, _attempt, reason) => {
          setSingleFetchNotice({
            kind: 'info',
            text:
              reason === 'network'
                ? `Connection hiccup — retrying in ${seconds}s…`
                : `Jikan rate-limit pause — retrying in ${seconds}s…`,
          })
        },
      })
      const merged = mergeJikanDetailsIntoItem(item, details, { overwrite: refreshAll })
      handleMalItemFetched(activeList.id, merged)
      setSingleFetchNotice({
        kind: 'ok',
        text: refreshAll
          ? 'Refreshed cover & details from MyAnimeList!'
          : 'Fetched cover & details from MyAnimeList!',
      })
    } catch (error) {
      if (error?.name === 'AbortError') return
      setSingleFetchNotice({
        kind: 'error',
        text: error?.message || 'Could not fetch MAL details right now.',
      })
    } finally {
      if (singleFetchAbortRef.current === controller) {
        singleFetchAbortRef.current = null
      }
      setSingleFetchBusy(false)
    }
  }

  const malFetchList = malFetchListId
    ? lists.find((list) => list.id === malFetchListId) ?? null
    : null

  const malDetailsModal = malFetchList && (
    <MalDetailsModal
      list={malFetchList}
      onUpdateItem={(updatedItem) => handleMalItemFetched(malFetchList.id, updatedItem)}
      onClose={() => setMalFetchListId(null)}
    />
  )

  const malImportModal = malImportData && (
    <MalImportModal
      key={malImportData.importKey || malImportData.fileName}
      parsedExport={malImportData}
      lists={lists}
      defaultExistingListId={activeList?.id || ''}
      onConfirm={handleConfirmMalImport}
      onPickDifferentFile={triggerMalFilePicker}
      onClose={() => setMalImportData(null)}
    />
  )

  // Overview screen showing all reading lists
  if (!activeList) {
    const allItems = lists.flatMap((list) => list.items)
    const planCount = allItems.filter((item) => item.status === 'Planned').length
    const favCount = allItems.filter((item) => item.status === 'Finished').length
    const query = searchQuery.trim().toLowerCase()

    const visibleLists = lists.filter((list) => {
      if (!query) return true
      if (list.name.toLowerCase().includes(query)) return true
      if (list.description.toLowerCase().includes(query)) return true
      return list.items.some((item) => item.title.toLowerCase().includes(query))
    })

    return (
      <>
        {malFileInput}
        <PixelWindow title="reading_lists.dir">
          <div className="lists-header">
            <div>
              <h2>Your Reading Lists</h2>
              <p className="muted">
                Create separate lists for Manga, Manhwa, Anime, or anything else—no book file needed.
              </p>
            </div>
            <div className="tool-group">
              <button
                type="button"
                className="pixel-btn"
                disabled={malBusy}
                onClick={triggerMalFilePicker}
                title="Import your manga or anime list from a MyAnimeList .xml or .xml.gz export"
              >
                {malBusy ? 'Reading MAL…' : '↑ Import MAL'}
              </button>
              <ExportMenu
                label="↓ Export Lists"
                groups={READING_LIST_EXPORT_GROUPS}
                disabled={lists.length === 0}
                onSelect={(fmt) =>
                  exportStructuredList(allReadingListsToExportData(lists), fmt, 'reading-lists')
                }
                title="Export all reading lists in PDF, Word, PowerPoint, ODT, EPUB, HTML, TXT, XML, or JSON"
              />
              <button
                type="button"
                className="pixel-btn"
                onClick={() => setShowNewListForm((open) => !open)}
              >
                {showNewListForm ? '× Cancel' : '+ New List'}
              </button>
            </div>
          </div>

          {malNoticeBanner}

          <div className="tracker-stats">
            <div className="stat-box">
              <span className="muted">Total Lists</span>
              <strong>{lists.length}</strong>
            </div>
            <div className="stat-box">
              <span className="muted">Total Titles</span>
              <strong>{allItems.length}</strong>
            </div>
            <div className="stat-box">
              <span className="muted">Planned</span>
              <strong>{planCount}</strong>
            </div>
            <div className="stat-box">
              <span className="muted">Finished</span>
              <strong>{favCount}</strong>
            </div>
          </div>

          {showNewListForm && (
            <form className="list-form" onSubmit={handleCreateList}>
              <div className="list-form-grid">
                <label className="field">
                  <span>List Name *</span>
                  <input
                    type="text"
                    className="pixel-input"
                    placeholder="e.g. Light Novels, K-Dramas"
                    value={newListName}
                    onChange={(event) => setNewListName(event.target.value)}
                    autoFocus
                    required
                  />
                </label>

                <label className="field">
                  <span>Short Description</span>
                  <input
                    type="text"
                    className="pixel-input"
                    placeholder="e.g. Cozy books and webtoons to binge"
                    value={newListDesc}
                    onChange={(event) => setNewListDesc(event.target.value)}
                  />
                </label>
              </div>

              <CoverPicker
                tone={newListTone}
                coverImage={newListCover}
                frame={newListFrame}
                onToneChange={setNewListTone}
                onImageChange={setNewListCover}
                onFrameChange={setNewListFrame}
              />

              <div className="modal-actions">
                <button type="submit" className="pixel-btn">
                  ♥ Create List
                </button>
              </div>
            </form>
          )}

          <div className="lists-search-bar">
            <input
              type="search"
              className="pixel-input"
              aria-label="Search lists or titles"
              placeholder="Search lists or titles..."
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
            />
          </div>

          {visibleLists.length === 0 ? (
            <p className="muted">
              {lists.length === 0
                ? 'No lists yet. Click “+ New List” to create your first reading list!'
                : 'No lists matched your search.'}
            </p>
          ) : (
            <div className="lists-overview-grid">
              {visibleLists.map((list) => {
                const listPlan = list.items.filter((item) => item.status === 'Planned').length
                const listActive = list.items.filter(
                  (item) => item.status === 'Reading' || item.status === 'Watching',
                ).length

                return (
                  <article
                    key={list.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`Open ${list.name}`}
                    className="list-overview-card nb-card-clickable"
                    {...listContextTrigger.getHandlers(list)}
                    onClick={() => {
                      if (listContextTrigger.wasLongPress()) return
                      openList(list.id)
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault()
                        openList(list.id)
                      }
                    }}
                  >
                    <div className="list-overview-top">
                      <div className={`cover-slot list-cover${coverFrameClass(list.coverFrame)}`}>
                        <CoverArt
                          tone={list.tone}
                          coverImage={list.coverImage}
                          title={list.name}
                        />
                      </div>
                      <div className="list-overview-copy">
                        <h3>{list.name}</h3>
                        <p className="muted">{list.description}</p>
                        <div className="list-badges">
                          <span className="tag">
                            {list.items.length} {list.items.length === 1 ? 'title' : 'titles'}
                          </span>
                          {listPlan > 0 && <span className="muted">{listPlan} Planned</span>}
                          {listActive > 0 && <span className="muted">{listActive} Active</span>}
                        </div>
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          )}

          <p className="muted shelves-hint nb-tip">
            Tip: Click any list to open it. Right-click (or press and hold on touch) to edit,
            fetch MAL details, export, or delete it.
          </p>
        </PixelWindow>

        {listMenu && (
          <PixelContextMenu
            x={listMenu.x}
            y={listMenu.y}
            openedAt={listMenu.openedAt}
            ariaLabel="Reading list actions"
            onClose={() => setListMenu(null)}
          >
            {listMenu.exportPicker ? (
              <>
                <p className="context-label">Export list</p>
                {READING_LIST_ALL_FORMATS.map((fmt) => (
                  <button
                    key={fmt.id}
                    type="button"
                    role="menuitem"
                    className="context-item"
                    onClick={() => {
                      const target = listMenu.list
                      setListMenu(null)
                      exportStructuredList(readingListToExportData(target), fmt.id, target.name)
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
                    const targetId = listMenu.list.id
                    setListMenu(null)
                    openList(targetId)
                  }}
                >
                  <span className="ctx-heart">♥</span> Open list
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="context-item"
                  onClick={() => {
                    setEditingList({
                      id: listMenu.list.id,
                      name: listMenu.list.name,
                      description: listMenu.list.description,
                      tone: listMenu.list.tone || 'pink',
                      coverImage: listMenu.list.coverImage || '',
                      coverFrame: listMenu.list.coverFrame || 'classic',
                    })
                    setListMenu(null)
                  }}
                >
                  <PixelPencil /> Edit list
                </button>
                {listMenu.list.items.some(hasMalId) && (
                  <button
                    type="button"
                    role="menuitem"
                    className="context-item"
                    onClick={() => {
                      const targetId = listMenu.list.id
                      setListMenu(null)
                      setMalFetchListId(targetId)
                    }}
                  >
                    ✦ Fetch MAL Details
                  </button>
                )}
                <button
                  type="button"
                  role="menuitem"
                  className="context-item"
                  onClick={() => setListMenu((prev) => ({ ...prev, exportPicker: true }))}
                >
                  ↓ Export…
                </button>
                <ContextDeleteItem
                  label="Delete list"
                  confirmLabel={`Delete “${listMenu.list.name}”?`}
                  onConfirm={() => {
                    handleDeleteList(listMenu.list.id)
                    setListMenu(null)
                  }}
                />
              </>
            )}
          </PixelContextMenu>
        )}

        {editingList && (
          <div className="modal-backdrop" onClick={() => setEditingList(null)}>
            <div
              className="modal-slot edit-dialog-slot"
              role="dialog"
              aria-modal="true"
              aria-labelledby="edit-list-title"
              onClick={(event) => event.stopPropagation()}
            >
              <PixelWindow title="edit_list.dlg" onClose={() => setEditingList(null)}>
                <form className="shelf-dialog-form" onSubmit={handleSaveListEdit}>
                  <h2 id="edit-list-title">Edit Reading List</h2>
                  <label className="field">
                    <span>List Name *</span>
                    <input
                      type="text"
                      className="pixel-input"
                      value={editingList.name}
                      onChange={(event) =>
                        setEditingList((prev) => ({ ...prev, name: event.target.value }))
                      }
                      autoFocus
                      required
                    />
                  </label>
                  <label className="field">
                    <span>Description</span>
                    <input
                      type="text"
                      className="pixel-input"
                      value={editingList.description}
                      onChange={(event) =>
                        setEditingList((prev) => ({ ...prev, description: event.target.value }))
                      }
                    />
                  </label>

                  <CoverPicker
                    tone={editingList.tone}
                    coverImage={editingList.coverImage}
                    frame={editingList.coverFrame}
                    onToneChange={(nextTone) =>
                      setEditingList((prev) => ({ ...prev, tone: nextTone }))
                    }
                    onImageChange={(nextImg) =>
                      setEditingList((prev) => ({ ...prev, coverImage: nextImg }))
                    }
                    onFrameChange={(nextFrame) =>
                      setEditingList((prev) => ({ ...prev, coverFrame: nextFrame }))
                    }
                  />

                  <div className="modal-actions">
                    <button type="submit" className="pixel-btn">
                      ♥ Save Changes
                    </button>
                    <button
                      type="button"
                      className="pixel-btn"
                      onClick={() => setEditingList(null)}
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              </PixelWindow>
            </div>
          </div>
        )}

        {malImportModal}
        {malDetailsModal}
      </>
    )
  }

  // Inside a single opened reading list
  const genres = Array.from(
    new Set(activeList.items.flatMap((item) => parseGenres(item.genre))),
  ).sort((a, b) => a.localeCompare(b))

  const filteredItems = activeList.items.filter((item) => {
    const matchesRelease =
      filterRelease === 'All' || item.releaseStatus === filterRelease
    const matchesStatus = filterStatus === 'All' || item.status === filterStatus
    const matchesGenre = filterGenre === 'All' || parseGenres(item.genre).includes(filterGenre)
    return matchesRelease && matchesStatus && matchesGenre
  })
  const visibleItems = sortListItems(filteredItems, listSort.sortBy, listSort.sortDir)

  return (
    <>
      {malFileInput}
      <PixelWindow title={`${activeList.name.toLowerCase().replace(/\s+/g, '_')}.list`}>
        <div className="lists-header">
          <div className="list-breadcrumb">
            <button
              type="button"
              className="pixel-btn"
              onClick={closeActiveList}
            >
              ← All Lists
            </button>
            <div className="list-heading">
              <h2>{activeList.name}</h2>
              <p className="muted">{activeList.description}</p>
            </div>
          </div>

          <div className="tool-group">
            {activeList.items.some(hasMalId) && (
              <button
                type="button"
                className="pixel-btn"
                onClick={() => setMalFetchListId(activeList.id)}
                title="Fetch missing covers, blurbs, genres, authors/studios, and release details from MyAnimeList"
              >
                ✦ Fetch MAL Details
              </button>
            )}
            <button
              type="button"
              className="pixel-btn"
              disabled={malBusy}
              onClick={triggerMalFilePicker}
              title="Import your manga or anime list from a MyAnimeList .xml or .xml.gz export"
            >
              {malBusy ? 'Reading MAL…' : '↑ Import MAL'}
            </button>
            <ExportMenu
              label="↓ Export"
              groups={READING_LIST_EXPORT_GROUPS}
              onSelect={(fmt) =>
                exportStructuredList(
                  readingListToExportData(activeList),
                  fmt,
                  activeList.name,
                )
              }
              title="Export this reading list in PDF, Word, PowerPoint, ODT, EPUB, HTML, TXT, XML, or JSON"
            />
            <button
              type="button"
              className="pixel-btn"
              onClick={() => setShowItemForm((open) => !open)}
            >
              {showItemForm ? '× Cancel' : '+ Add Title'}
            </button>
          </div>
        </div>

        {malNoticeBanner}

        {showItemForm && (
          <form className="list-form" onSubmit={handleAddItem}>
            <div className="list-form-grid">
              <label className="field">
                <span>Title *</span>
                <input
                  type="text"
                  className="pixel-input"
                  placeholder="e.g. Matcha Pixel Cafe"
                  value={itemTitle}
                  onChange={(event) => setItemTitle(event.target.value)}
                  required
                />
              </label>

              <label className="field">
                <span>Author / Studio</span>
                <input
                  type="text"
                  className="pixel-input"
                  placeholder="e.g. Hana Mori"
                  value={itemAuthor}
                  onChange={(event) => setItemAuthor(event.target.value)}
                />
              </label>

              <label className="field">
                <span>List Status</span>
                <select
                  className="pixel-select"
                  value={itemStatus}
                  onChange={(event) => setItemStatus(event.target.value)}
                >
                  {LIST_STATUS_OPTIONS.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </label>

              <label className="field">
                <span>Release Status</span>
                <select
                  className="pixel-select"
                  value={itemReleaseStatus}
                  onChange={(event) => setItemReleaseStatus(event.target.value)}
                >
                  {RELEASE_STATUS_OPTIONS.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </label>

              <label className="field">
                <span>Genre</span>
                <input
                  type="text"
                  className="pixel-input"
                  placeholder="e.g. Slice of Life, Romance"
                  value={itemGenre}
                  onChange={(event) => setItemGenre(event.target.value)}
                />
              </label>

              <label className="field">
                <span>Rating</span>
                <input
                  type="text"
                  className="pixel-input"
                  placeholder="e.g. 4.9 or —"
                  value={itemRating}
                  onChange={(event) => setItemRating(event.target.value)}
                />
              </label>

              <ReleaseDateInput
                value={itemReleaseDate}
                onChange={setItemReleaseDate}
              />

              <label className="field field-wide">
                <span>Description</span>
                <input
                  type="text"
                  className="pixel-input"
                  placeholder="What is this title about?"
                  value={itemDescription}
                  onChange={(event) => setItemDescription(event.target.value)}
                />
              </label>

              <label className="field field-wide">
                <span>Notes / Tags</span>
                <input
                  type="text"
                  className="pixel-input"
                  placeholder="Why you want to read or watch it..."
                  value={itemNotes}
                  onChange={(event) => setItemNotes(event.target.value)}
                />
              </label>
            </div>

            <CoverPicker
              tone={itemTone}
              coverImage={itemCover}
              frame={itemFrame}
              onToneChange={setItemTone}
              onImageChange={setItemCover}
              onFrameChange={setItemFrame}
            />

            <div className="modal-actions">
              <button type="submit" className="pixel-btn">
                ♥ Save to {activeList.name}
              </button>
            </div>
          </form>
        )}

        <div className="shelf-controls-panel list-controls-panel">
          <div className="shelf-control-row">
            <div className="shelf-filter-controls list-filters">
              <span className="muted control-caption">Filter</span>
              <div
                className="genre-filter-wrap"
                onClick={(event) => event.stopPropagation()}
              >
                <button
                  type="button"
                  className="pixel-btn shelf-compact-btn"
                  aria-expanded={statusMenuOpen}
                  aria-haspopup="menu"
                  aria-pressed={filterStatus !== 'All'}
                  onClick={() => {
                    setStatusMenuOpen((open) => !open)
                    setReleaseMenuOpen(false)
                    setGenreMenuOpen(false)
                  }}
                >
                  {filterStatus === 'All' ? 'Status ▾' : `Status: ${filterStatus} ▾`}
                </button>

                {statusMenuOpen && (
                  <div className="genre-popover" role="menu" aria-label="Filter by list status">
                    <button
                      type="button"
                      role="menuitemradio"
                      aria-checked={filterStatus === 'All'}
                      className={`context-item${filterStatus === 'All' ? ' active' : ''}`}
                      onClick={() => {
                        setFilterStatus('All')
                        setStatusMenuOpen(false)
                      }}
                    >
                      All Statuses
                    </button>
                    {LIST_STATUS_OPTIONS.map((option) => (
                      <button
                        key={option}
                        type="button"
                        role="menuitemradio"
                        aria-checked={filterStatus === option}
                        className={`context-item${filterStatus === option ? ' active' : ''}`}
                        onClick={() => {
                          setFilterStatus(option)
                          setStatusMenuOpen(false)
                        }}
                      >
                        {option}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div
                className="genre-filter-wrap"
                onClick={(event) => event.stopPropagation()}
              >
                <button
                  type="button"
                  className="pixel-btn shelf-compact-btn"
                  aria-expanded={releaseMenuOpen}
                  aria-haspopup="menu"
                  aria-pressed={filterRelease !== 'All'}
                  onClick={() => {
                    setReleaseMenuOpen((open) => !open)
                    setStatusMenuOpen(false)
                    setGenreMenuOpen(false)
                  }}
                >
                  {filterRelease === 'All' ? 'Release ▾' : `Release: ${filterRelease} ▾`}
                </button>

                {releaseMenuOpen && (
                  <div className="genre-popover" role="menu" aria-label="Filter by release status">
                    <button
                      type="button"
                      role="menuitemradio"
                      aria-checked={filterRelease === 'All'}
                      className={`context-item${filterRelease === 'All' ? ' active' : ''}`}
                      onClick={() => {
                        setFilterRelease('All')
                        setReleaseMenuOpen(false)
                      }}
                    >
                      All Releases
                    </button>
                    {RELEASE_STATUS_OPTIONS.map((option) => (
                      <button
                        key={option}
                        type="button"
                        role="menuitemradio"
                        aria-checked={filterRelease === option}
                        className={`context-item${filterRelease === option ? ' active' : ''}`}
                        onClick={() => {
                          setFilterRelease(option)
                          setReleaseMenuOpen(false)
                        }}
                      >
                        {option}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="genre-filter-wrap" onClick={(event) => event.stopPropagation()}>
                <button
                  type="button"
                  className="pixel-btn shelf-compact-btn"
                  aria-expanded={genreMenuOpen}
                  aria-haspopup="menu"
                  aria-pressed={filterGenre !== 'All'}
                  onClick={() => {
                    setGenreMenuOpen((open) => !open)
                    setStatusMenuOpen(false)
                    setReleaseMenuOpen(false)
                  }}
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
                    {genres.length === 0 ? (
                      <p className="muted genre-empty">No genres yet</p>
                    ) : (
                      genres.map((genre) => (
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

              {(filterRelease !== 'All' || filterStatus !== 'All' || filterGenre !== 'All') && (
                <button
                  type="button"
                  className="pixel-btn shelf-compact-btn"
                  onClick={() => {
                    setFilterRelease('All')
                    setFilterStatus('All')
                    setFilterGenre('All')
                    setReleaseMenuOpen(false)
                    setStatusMenuOpen(false)
                    setGenreMenuOpen(false)
                  }}
                >
                  × Reset
                </button>
              )}
            </div>

            <span className="tag shelf-count-tag">
              {visibleItems.length === activeList.items.length
                ? `${visibleItems.length} ${visibleItems.length === 1 ? 'title' : 'titles'}`
                : `${visibleItems.length} of ${activeList.items.length} titles`}
            </span>
          </div>

          <div className="shelf-control-row shelf-display-row">
            <div className="shelf-control-group" role="group" aria-label="Sort titles">
              <label className="sort-label">
                <span className="muted control-caption">Sort</span>
                <select
                  className="pixel-select"
                  aria-label="Sort titles by"
                  value={listSort.sortBy}
                  onChange={(event) =>
                    setListSort((prev) => ({ ...prev, sortBy: event.target.value }))
                  }
                >
                  {SORT_OPTIONS.map((option) => (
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
                  listSort.sortDir === 'asc'
                    ? 'Sort ascending — click for descending'
                    : 'Sort descending — click for ascending'
                }
                title={listSort.sortDir === 'asc' ? 'Ascending' : 'Descending'}
                onClick={() =>
                  setListSort((prev) => ({
                    ...prev,
                    sortDir: prev.sortDir === 'asc' ? 'desc' : 'asc',
                  }))
                }
              >
                {listSort.sortDir === 'asc' ? '↑' : '↓'}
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
                    aria-pressed={listView === item.id}
                    onClick={() => setListView(item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        <p className="muted list-tip">
          Tip: Left-click a title to view its full info. Right-click (or press and hold on touch)
          to edit details, move lists, or remove it.
        </p>

        {visibleItems.length === 0 ? (
          <div className="coming-next">
            <p className="muted">
              {activeList.items.length === 0
                ? `No titles in ${activeList.name} yet. Click “+ Add Title” to add your first one!`
                : 'No titles match the selected filters.'}
            </p>
            {(filterRelease !== 'All' || filterStatus !== 'All' || filterGenre !== 'All') && (
              <button
                type="button"
                className="pixel-btn"
                onClick={() => {
                  setFilterRelease('All')
                  setFilterStatus('All')
                  setFilterGenre('All')
                }}
              >
                Reset Filters
              </button>
            )}
          </div>
        ) : (
          <div className={`list-cards view-${listView}`}>
            {visibleItems.map((item) => (
              <article
                key={item.id}
                className="list-card"
                {...itemContextTrigger.getHandlers(item)}
                onClick={() => {
                  if (itemContextTrigger.wasLongPress()) return
                  setViewingItem(item)
                }}
              >
                <div className={`cover-slot list-cover${coverFrameClass(item.coverFrame)}`}>
                  <CoverArt
                    tone={item.tone}
                    coverImage={item.coverImage}
                    title={item.title}
                  />
                </div>

                <div className="list-card-body">
                  <div className="list-card-top">
                    <div>
                      <h3>{item.title}</h3>
                      <p className="muted">
                        {[
                          item.author,
                          item.genre,
                          item.progress || item.length,
                          `★ ${item.rating}`,
                          item.releaseDate ? `Release: ${formatReleaseDate(item.releaseDate)}` : '',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                    <div className="list-card-tags">
                      <span className="tag">{item.status}</span>
                      {item.releaseStatus && <span className="tag">{item.releaseStatus}</span>}
                    </div>
                  </div>

                </div>
              </article>
            ))}
          </div>
        )}
      </PixelWindow>

      {itemMenu && (
        <PixelContextMenu
          x={itemMenu.x}
          y={itemMenu.y}
          openedAt={itemMenu.openedAt}
          ariaLabel="List item actions"
          onClose={() => setItemMenu(null)}
        >
          {itemMenu.movePicker ? (
            <>
              <p className="context-label">Move to list</p>
              {lists
                .filter((list) => list.id !== activeList?.id)
                .map((list) => (
                  <button
                    key={list.id}
                    type="button"
                    role="menuitem"
                    className="context-item"
                    onClick={() => handleMoveItem(itemMenu.item, list.id)}
                  >
                    {list.name}
                  </button>
                ))}
            </>
          ) : (
            <>
              <button
                type="button"
                role="menuitem"
                className="context-item"
                onClick={() => startEditItem(itemMenu.item)}
              >
                <PixelPencil /> Edit
              </button>
              <button
                type="button"
                role="menuitem"
                className="context-item"
                onClick={() => setItemMenu({ ...itemMenu, movePicker: true })}
              >
                <PixelArrow /> Move to list
              </button>
              <ContextDeleteItem
                label="Delete"
                confirmLabel={`Remove “${itemMenu.item.title}”?`}
                onConfirm={() => {
                  handleRemoveItem(itemMenu.item.id)
                  setItemMenu(null)
                }}
              />
            </>
          )}
        </PixelContextMenu>
      )}

      {viewingItem && (
        <div className="modal-backdrop" onClick={() => setViewingItem(null)}>
          <div
            className="modal-slot"
            role="dialog"
            aria-modal="true"
            aria-labelledby="item-info-title"
            onClick={(event) => event.stopPropagation()}
          >
            <PixelWindow title="item_info.dlg" onClose={() => setViewingItem(null)}>
              <div className="modal-layout">
                <div className={`cover-slot modal-cover${coverFrameClass(viewingItem.coverFrame)}`}>
                  <CoverArt
                    tone={viewingItem.tone}
                    coverImage={viewingItem.coverImage}
                    title={viewingItem.title}
                  />
                </div>
                <div>
                  <h2 id="item-info-title">{viewingItem.title}</h2>
                  {viewingItem.author && <p className="muted">{viewingItem.author}</p>}
                  <dl className="facts">
                    <div>
                      <dt>Status</dt>
                      <dd>{viewingItem.status}</dd>
                    </div>
                    <div>
                      <dt>Release</dt>
                      <dd>{viewingItem.releaseStatus}</dd>
                    </div>
                    {viewingItem.releaseDate && (
                      <div>
                        <dt>Release Date</dt>
                        <dd>{formatReleaseDate(viewingItem.releaseDate)}</dd>
                      </div>
                    )}
                    {viewingItem.progress && (
                      <div>
                        <dt>Progress</dt>
                        <dd>{viewingItem.progress}</dd>
                      </div>
                    )}
                    {viewingItem.length && viewingItem.length !== viewingItem.progress && (
                      <div>
                        <dt>Length</dt>
                        <dd>{viewingItem.length}</dd>
                      </div>
                    )}
                    {viewingItem.startDate && (
                      <div>
                        <dt>Started</dt>
                        <dd>{formatReleaseDate(viewingItem.startDate)}</dd>
                      </div>
                    )}
                    {viewingItem.finishDate && (
                      <div>
                        <dt>Finished</dt>
                        <dd>{formatReleaseDate(viewingItem.finishDate)}</dd>
                      </div>
                    )}
                    <div>
                      <dt>Genre</dt>
                      <dd>{viewingItem.genre}</dd>
                    </div>
                    <div>
                      <dt>Rating</dt>
                      <dd>★ {viewingItem.rating}</dd>
                    </div>
                    {viewingItem.malId && (
                      <div>
                        <dt>MyAnimeList</dt>
                        <dd>
                          {viewingItem.malType === 'anime' ? 'Anime' : 'Manga'} #{viewingItem.malId}
                        </dd>
                      </div>
                    )}
                  </dl>
                  {viewingItem.description && (
                    <p className="description">{viewingItem.description}</p>
                  )}
                  {viewingItem.notes && (
                    <p className="list-notes">
                      <strong>Notes:</strong> {viewingItem.notes}
                    </p>
                  )}
                  {singleFetchNotice && (
                    <p
                      className={`mal-item-fetch-status ${
                        singleFetchNotice.kind === 'error'
                          ? 'upload-error'
                          : singleFetchNotice.kind === 'ok'
                            ? 'import-ok'
                            : 'muted'
                      }`}
                      role={singleFetchNotice.kind === 'error' ? 'alert' : 'status'}
                    >
                      {singleFetchNotice.text}
                    </p>
                  )}
                  <div className="modal-actions">
                    {hasMalId(viewingItem) && (
                      <button
                        type="button"
                        className="pixel-btn"
                        disabled={singleFetchBusy}
                        onClick={() => handleFetchSingleMalItem(viewingItem)}
                      >
                        {singleFetchBusy
                          ? 'Fetching…'
                          : itemNeedsMalDetails(viewingItem)
                            ? '✦ Fetch MAL Details'
                            : '↻ Refresh MAL Details'}
                      </button>
                    )}
                    <button
                      type="button"
                      className="pixel-btn"
                      onClick={() => {
                        const target = viewingItem
                        setViewingItem(null)
                        startEditItem(target)
                      }}
                    >
                      <PixelPencil /> Edit
                    </button>
                    <button
                      type="button"
                      className="pixel-btn"
                      onClick={() => setViewingItem(null)}
                    >
                      Close
                    </button>
                  </div>
                </div>
              </div>
            </PixelWindow>
          </div>
        </div>
      )}

      {editingItem && (
        <div className="modal-backdrop" onClick={() => setEditingItem(null)}>
          <div
            className="modal-slot edit-dialog-slot"
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-item-title"
            onClick={(event) => event.stopPropagation()}
          >
            <PixelWindow title="edit_item.dlg" onClose={() => setEditingItem(null)}>
              <form className="shelf-dialog-form" onSubmit={handleSaveItemEdit}>
                <h2 id="edit-item-title">Edit Title</h2>

                <div className="list-form-grid">
                  <label className="field">
                    <span>Title *</span>
                    <input
                      type="text"
                      className="pixel-input"
                      value={editingItem.title}
                      onChange={(event) =>
                        setEditingItem((prev) => ({ ...prev, title: event.target.value }))
                      }
                      autoFocus
                      required
                    />
                  </label>

                  <label className="field">
                    <span>Author / Studio</span>
                    <input
                      type="text"
                      className="pixel-input"
                      value={editingItem.author}
                      onChange={(event) =>
                        setEditingItem((prev) => ({ ...prev, author: event.target.value }))
                      }
                    />
                  </label>

                  <label className="field">
                    <span>List Status</span>
                    <select
                      className="pixel-select"
                      value={editingItem.status}
                      onChange={(event) =>
                        setEditingItem((prev) => ({ ...prev, status: event.target.value }))
                      }
                    >
                      {LIST_STATUS_OPTIONS.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="field">
                    <span>Release Status</span>
                    <select
                      className="pixel-select"
                      value={editingItem.releaseStatus}
                      onChange={(event) =>
                        setEditingItem((prev) => ({
                          ...prev,
                          releaseStatus: event.target.value,
                        }))
                      }
                    >
                      {RELEASE_STATUS_OPTIONS.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  </label>

                  <ReleaseDateInput
                    value={editingItem.releaseDate ?? ''}
                    onChange={(nextValue) =>
                      setEditingItem((prev) => ({
                        ...prev,
                        releaseDate: nextValue,
                      }))
                    }
                  />

                  <label className="field">
                    <span>Length</span>
                    <input
                      type="text"
                      className="pixel-input"
                      placeholder="e.g. 12 Episodes, 3 volumes, Movie"
                      value={editingItem.length ?? ''}
                      onChange={(event) =>
                        setEditingItem((prev) => ({ ...prev, length: event.target.value }))
                      }
                    />
                  </label>

                  <label className="field">
                    <span>Progress</span>
                    <input
                      type="text"
                      className="pixel-input"
                      placeholder="e.g. Ch. 45/120 or Ep. 8/12"
                      value={editingItem.progress ?? ''}
                      onChange={(event) =>
                        setEditingItem((prev) => ({ ...prev, progress: event.target.value }))
                      }
                    />
                  </label>

                  <label className="field">
                    <span>Genre</span>
                    <input
                      type="text"
                      className="pixel-input"
                      placeholder="e.g. Romance, Drama, Action"
                      value={editingItem.genre}
                      onChange={(event) =>
                        setEditingItem((prev) => ({ ...prev, genre: event.target.value }))
                      }
                    />
                  </label>

                  <label className="field">
                    <span>Rating</span>
                    <input
                      type="text"
                      className="pixel-input"
                      value={editingItem.rating}
                      onChange={(event) =>
                        setEditingItem((prev) => ({ ...prev, rating: event.target.value }))
                      }
                    />
                  </label>

                  <label className="field field-wide">
                    <span>Description</span>
                    <input
                      type="text"
                      className="pixel-input"
                      placeholder="What is this title about?"
                      value={editingItem.description ?? ''}
                      onChange={(event) =>
                        setEditingItem((prev) => ({ ...prev, description: event.target.value }))
                      }
                    />
                  </label>

                  <label className="field field-wide">
                    <span>Notes / Tags</span>
                    <input
                      type="text"
                      className="pixel-input"
                      value={editingItem.notes}
                      onChange={(event) =>
                        setEditingItem((prev) => ({ ...prev, notes: event.target.value }))
                      }
                    />
                  </label>
                </div>

                <CoverPicker
                  tone={editingItem.tone}
                  coverImage={editingItem.coverImage}
                  frame={editingItem.coverFrame}
                  onToneChange={(nextTone) =>
                    setEditingItem((prev) => ({ ...prev, tone: nextTone }))
                  }
                  onImageChange={(nextImg) =>
                    setEditingItem((prev) => ({ ...prev, coverImage: nextImg }))
                  }
                  onFrameChange={(nextFrame) =>
                    setEditingItem((prev) => ({ ...prev, coverFrame: nextFrame }))
                  }
                />

                <div className="modal-actions">
                  <button type="submit" className="pixel-btn">
                    ♥ Save Changes
                  </button>
                  <button
                    type="button"
                    className="pixel-btn"
                    onClick={() => setEditingItem(null)}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </PixelWindow>
          </div>
        </div>
      )}

      {malImportModal}
      {malDetailsModal}
    </>
  )
}
