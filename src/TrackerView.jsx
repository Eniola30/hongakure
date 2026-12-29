import { useEffect, useState } from 'react'
import { books } from './books.js'
import { PixelHourglass, PixelSharingan } from './icons.jsx'
import { PixelWindow } from './PixelWindow.jsx'
import { clearTodayReadingRemainder } from './ReaderView.jsx'
import { loadHeavyKey } from './storage.js'
import {
  TRACKER_STORAGE_KEY,
  TRACKER_UPDATED_EVENT,
  clearTrackerSessionsForDate,
  formatDurationClock,
  formatStudyEntryLabel,
  getEntryType,
  isStudyEntryKey,
  loadTrackerSessions,
} from './trackerStorage.js'
import { formatClockFromDate, useTimeFormat } from './timeFormat.js'

const STORAGE_KEY = TRACKER_STORAGE_KEY
const LISTS_STORAGE_KEY = 'pink-shelf-lists-v2'
const DAILY_GOAL_KEY = 'pink-shelf-daily-goal'
const DAILY_GOAL_EVENT = 'pink-daily-goal-changed'
const MS_ABILITIES_KEY = 'pink-shelf-ms-abilities'

const TRACKER_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'reading', label: 'Reading' },
  { id: 'study', label: 'Study' },
]

const MS_ABILITY_POOL = [
  { id: 'amaterasu', name: 'Amaterasu', desc: 'Unstoppable focus flames that burn through distractions.' },
  { id: 'tsukuyomi', name: 'Tsukuyomi', desc: 'Bend study time to absorb hours of notes in moments.' },
  { id: 'kamui', name: 'Kamui', desc: 'Store every lecture and chapter safely in your pocket dimension.' },
  { id: 'kotoamatsukami', name: 'Kotoamatsukami', desc: 'Effortless clarity that locks concepts straight into memory.' },
  { id: 'kagutsuchi', name: 'Kagutsuchi', desc: 'Shape and organize study ideas with pinpoint control.' },
  { id: 'yata-mirror', name: 'Yata Mirror', desc: 'Deflect burnout and keep your study streak steady.' },
  { id: 'izanagi', name: 'Izanagi', desc: 'Turn tricky exam mistakes into instant mastery.' },
  { id: 'shinra-sight', name: 'Shinra Sight', desc: 'Spot every hidden detail and pattern across dense pages.' },
]

const DOJUTSU_STEPS = [
  { id: 'normal', label: 'Normal Eyes', addHours: 0, totalHours: 0, phase: 'eye', eyeStage: 'normal', eyeName: 'Normal Eyes' },
  { id: 'one', label: 'One Tomoe Sharingan', addHours: 10, totalHours: 10, phase: 'eye', eyeStage: 'one', eyeName: 'One Tomoe Sharingan' },
  { id: 'two', label: 'Two Tomoe Sharingan', addHours: 25, totalHours: 35, phase: 'eye', eyeStage: 'two', eyeName: 'Two Tomoe Sharingan' },
  { id: 'three', label: 'Three Tomoe Sharingan', addHours: 50, totalHours: 85, phase: 'eye', eyeStage: 'three', eyeName: 'Three Tomoe Sharingan' },
  { id: 'ms', label: 'Mangekyō Sharingan', addHours: 75, totalHours: 160, phase: 'eye', eyeStage: 'ms', eyeName: 'Mangekyō Sharingan' },
  { id: 'ems', label: 'Eternal Mangekyō Sharingan', addHours: 100, totalHours: 260, phase: 'eye', eyeStage: 'ems', eyeName: 'Eternal Mangekyō' },
  { id: 'ms-ability-1', label: '1st Mangekyō Ability', addHours: 50, totalHours: 310, phase: 'ability', eyeStage: 'ems', eyeName: 'Eternal Mangekyō' },
  { id: 'ms-ability-2', label: '2nd Mangekyō Ability', addHours: 50, totalHours: 360, phase: 'ability', eyeStage: 'ems', eyeName: 'Eternal Mangekyō' },
  { id: 'susanoo-unlock', label: 'Susanoo Unlocked', addHours: 75, totalHours: 435, phase: 'susanoo', eyeStage: 'ems', eyeName: 'Eternal Mangekyō', susanooName: 'Susanoo Awakened' },
  { id: 'susanoo-ribs', label: 'Susanoo Ribs', addHours: 15, totalHours: 450, phase: 'susanoo', eyeStage: 'ems', eyeName: 'Eternal Mangekyō', susanooName: 'Susanoo Ribs' },
  { id: 'susanoo-skeleton', label: 'Susanoo Full Skeleton', addHours: 30, totalHours: 480, phase: 'susanoo', eyeStage: 'ems', eyeName: 'Eternal Mangekyō', susanooName: 'Full Skeleton' },
  { id: 'susanoo-incomplete', label: 'Incomplete Susanoo', addHours: 45, totalHours: 525, phase: 'susanoo', eyeStage: 'ems', eyeName: 'Eternal Mangekyō', susanooName: 'Incomplete Susanoo' },
  { id: 'susanoo-full', label: 'Full Susanoo', addHours: 50, totalHours: 575, phase: 'susanoo', eyeStage: 'ems', eyeName: 'Eternal Mangekyō', susanooName: 'Full Susanoo' },
  { id: 'rinnegan', label: 'Rinnegan Unlocked', addHours: 150, totalHours: 725, phase: 'eye', eyeStage: 'rinnegan', eyeName: 'Rinnegan' },
]

function loadMsAbilities() {
  try {
    const raw = localStorage.getItem(MS_ABILITIES_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed)
      ? parsed.filter((id) => MS_ABILITY_POOL.some((item) => item.id === id))
      : []
  } catch {
    return []
  }
}

function saveMsAbilities(ids) {
  try {
    localStorage.setItem(MS_ABILITIES_KEY, JSON.stringify(ids))
  } catch {
    /* Ignore storage restrictions. */
  }
}

function getDojutsuProgress(studyMinutes, abilityIds) {
  let idx = 0
  for (let i = 0; i < DOJUTSU_STEPS.length; i += 1) {
    if (studyMinutes >= DOJUTSU_STEPS[i].totalHours * 60) idx = i
  }
  const current = DOJUTSU_STEPS[idx]
  const next = DOJUTSU_STEPS[idx + 1] ?? null
  const currentMins = current.totalHours * 60
  const nextMins = next ? next.totalHours * 60 : currentMins
  const span = Math.max(1, nextMins - currentMins)
  const percent = next ? Math.min(100, Math.round(((studyMinutes - currentMins) / span) * 100)) : 100
  const remaining = next ? Math.max(0, nextMins - studyMinutes) : 0

  const isEmsMastery = studyMinutes >= 260 * 60 && studyMinutes < 575 * 60
  const susanooStep = [...DOJUTSU_STEPS]
    .slice(0, idx + 1)
    .reverse()
    .find((step) => step.susanooName)

  const unlockedAbilityCount =
    studyMinutes >= 360 * 60 ? 2 : studyMinutes >= 310 * 60 ? 1 : 0
  const unlockedAbilities = abilityIds
    .slice(0, unlockedAbilityCount)
    .map((id) => MS_ABILITY_POOL.find((item) => item.id === id))
    .filter(Boolean)

  return {
    idx,
    current,
    next,
    percent,
    remaining,
    isEmsMastery,
    susanooName: susanooStep?.susanooName ?? null,
    unlockedAbilityCount,
    unlockedAbilities,
  }
}
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]
const YEAR_RANGE = 10

export const SHINOBI_RANKS = [
  { name: 'Academy Student', minMinutes: 0, badge: '✿' },
  { name: 'Genin', minMinutes: 120, badge: '♡' },
  { name: 'Chunin', minMinutes: 600, badge: '★' },
  { name: 'Jonin', minMinutes: 1500, badge: '✦' },
  { name: 'Anbu Captain', minMinutes: 3000, badge: '❖' },
  { name: 'Book-Kage', minMinutes: 6000, badge: '♛' },
]

export function loadDailyGoal() {
  try {
    const raw = Number(localStorage.getItem(DAILY_GOAL_KEY))
    if (Number.isFinite(raw) && raw >= 5 && raw <= 600) return Math.round(raw)
  } catch {
    /* Fall back to default goal. */
  }
  return 30
}

export function saveDailyGoal(minutes) {
  const clamped = Math.min(600, Math.max(5, Math.round(Number(minutes) || 30)))
  try {
    localStorage.setItem(DAILY_GOAL_KEY, String(clamped))
  } catch {
    /* Ignore storage restrictions. */
  }
  window.dispatchEvent(new Event(DAILY_GOAL_EVENT))
  return clamped
}

function getRankProgress(totalMinutes) {
  let idx = 0
  for (let i = 0; i < SHINOBI_RANKS.length; i += 1) {
    if (totalMinutes >= SHINOBI_RANKS[i].minMinutes) idx = i
  }
  const current = SHINOBI_RANKS[idx]
  const next = SHINOBI_RANKS[idx + 1] ?? null
  if (!next) {
    return { current, next: null, percent: 100, remaining: 0 }
  }
  const span = next.minMinutes - current.minMinutes
  const done = totalMinutes - current.minMinutes
  return {
    current,
    next,
    percent: Math.min(100, Math.round((done / span) * 100)),
    remaining: Math.max(0, next.minMinutes - totalMinutes),
  }
}

function extractListItems(parsed) {
  if (!Array.isArray(parsed)) return []
  const items = []
  for (const list of parsed) {
    if (!Array.isArray(list?.items)) continue
    for (const item of list.items) {
      if (item?.id && item?.title) {
        items.push({ id: item.id, title: item.title })
      }
    }
  }
  return items
}

function buildTrackedBooks(libraryBooks, listItems = [], extraStudyKeys = []) {
  const source = Array.isArray(libraryBooks) && libraryBooks.length > 0 ? libraryBooks : books
  const map = new Map()
  for (const book of source) {
    if (book?.id && book?.title) map.set(book.id, book.title)
  }
  for (const item of listItems) {
    if (!map.has(item.id)) map.set(item.id, item.title)
  }
  const sorted = [...map.entries()]
    .map(([id, title]) => ({ id, title }))
    .sort((a, b) => a.title.localeCompare(b.title))
  const studyExtras = [...new Set(extraStudyKeys)]
    .filter((key) => key && key !== 'studying' && isStudyEntryKey(key))
    .map((key) => ({ id: key, title: formatStudyEntryLabel(key) }))
    .sort((a, b) => a.title.localeCompare(b.title))
  return [
    { id: 'general', title: 'General reading' },
    { id: 'studying', title: 'Studying' },
    ...studyExtras,
    ...sorted,
  ]
}

function formatMinutes(total) {
  if (total <= 0) return '0m'
  const hours = Math.floor(total / 60)
  const mins = total % 60
  if (hours === 0) return `${mins}m`
  if (mins === 0) return `${hours}h`
  return `${hours}h ${mins}m`
}

/**
 * Day entries are stored as { [bookId]: minutes }. Legacy plain numbers are
 * migrated to the "general" bucket.
 */
function normalizeDay(value) {
  if (typeof value === 'number') {
    return value > 0 ? { general: value } : {}
  }
  if (value && typeof value === 'object') {
    const out = {}
    for (const [key, mins] of Object.entries(value)) {
      const n = Number(mins)
      if (Number.isFinite(n) && n > 0) out[key] = n
    }
    return out
  }
  return {}
}

function normalizeMonth(data) {
  const out = {}
  for (const [day, value] of Object.entries(data ?? {})) {
    const entries = normalizeDay(value)
    if (Object.keys(entries).length > 0) out[day] = entries
  }
  return out
}

function dayTotal(value, filter = 'all') {
  const entries = normalizeDay(value)
  let sum = 0
  for (const [key, mins] of Object.entries(entries)) {
    const isStudy = isStudyEntryKey(key)
    if (filter === 'study' && !isStudy) continue
    if (filter === 'reading' && isStudy) continue
    sum += mins
  }
  return sum
}

function monthTotal(data, filter = 'all') {
  return Object.values(data ?? {}).reduce((sum, value) => sum + dayTotal(value, filter), 0)
}

function formatSessionTimestamp(isoStr, timeFormat) {
  return formatClockFromDate(isoStr, timeFormat)
}

function readAllLogs() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : {}
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function loadMonthLogs(monthKey) {
  const all = readAllLogs()
  if (all[monthKey]) return normalizeMonth(all[monthKey])
  return {}
}

function saveMonthLogs(monthKey, monthLogs) {
  try {
    const all = readAllLogs()
    all[monthKey] = monthLogs
    localStorage.setItem(STORAGE_KEY, JSON.stringify(all))
  } catch {
    /* Ignore storage quota or privacy restrictions. */
  }
}

export function TrackerView({ libraryBooks = books }) {
  const timeFormat = useTimeFormat()
  const [listBookItems, setListBookItems] = useState([])
  const [activityFilter, setActivityFilter] = useState('all')
  const [trackerSessions, setTrackerSessions] = useState(loadTrackerSessions)

  useEffect(() => {
    let active = true
    loadHeavyKey(LISTS_STORAGE_KEY, []).then((saved) => {
      if (!active) return
      setListBookItems(extractListItems(saved))
    })
    return () => {
      active = false
    }
  }, [])

  const [dailyGoal, setDailyGoal] = useState(loadDailyGoal)

  useEffect(() => {
    const onGoalChanged = () => setDailyGoal(loadDailyGoal())
    window.addEventListener(DAILY_GOAL_EVENT, onGoalChanged)
    return () => window.removeEventListener(DAILY_GOAL_EVENT, onGoalChanged)
  }, [])

  const now = new Date()
  const curYear = now.getFullYear()
  const curMonth = now.getMonth()
  const todayDay = now.getDate()

  const [view, setView] = useState({ year: curYear, month: curMonth })
  const viewYear = view.year
  const viewMonth = view.month
  const isCurrentMonth = viewYear === curYear && viewMonth === curMonth
  const monthKey = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}`
  const monthLabel = new Date(viewYear, viewMonth, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  })
  const monthName = new Date(viewYear, viewMonth, 1).toLocaleDateString('en-US', {
    month: 'long',
  })
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate()
  const firstWeekday = new Date(viewYear, viewMonth, 1).getDay()

  const [logsState, setLogsState] = useState(() => ({
    key: monthKey,
    data: loadMonthLogs(monthKey, isCurrentMonth ? todayDay : 0),
  }))
  const logs = logsState.key === monthKey ? logsState.data : {}

  const loggedStudyKeys = Object.values(logs).flatMap((val) =>
    Object.keys(normalizeDay(val)).filter((k) => isStudyEntryKey(k)),
  )
  const trackedBooks = buildTrackedBooks(libraryBooks, listBookItems, loggedStudyKeys)
  function bookLabel(bookId) {
    if (isStudyEntryKey(bookId)) return formatStudyEntryLabel(bookId)
    const match = trackedBooks.find((item) => item.id === bookId)
    if (match) return match.title
    const fallback = books.find((item) => item.id === bookId)
    return fallback ? fallback.title : bookId
  }

  useEffect(() => {
    const onTrackerUpdated = () => {
      setLogsState({
        key: monthKey,
        data: loadMonthLogs(monthKey),
      })
      setTrackerSessions(loadTrackerSessions())
    }
    window.addEventListener(TRACKER_UPDATED_EVENT, onTrackerUpdated)
    return () => window.removeEventListener(TRACKER_UPDATED_EVENT, onTrackerUpdated)
  }, [monthKey])

  const [selectedDay, setSelectedDay] = useState(todayDay)
  const [logBookId, setLogBookId] = useState('general')
  const [viewingDay, setViewingDay] = useState(null)
  const [editingDay, setEditingDay] = useState(null)
  const [bookListOpen, setBookListOpen] = useState(false)
  const [saveFlash, setSaveFlash] = useState(false)
  const [dayMenu, setDayMenu] = useState(null)
  const [periodMenu, setPeriodMenu] = useState(null)
  const [picker, setPicker] = useState(null)
  const [yearPage, setYearPage] = useState(0)
  const [statModal, setStatModal] = useState(null)
  const [dojutsuModal, setDojutsuModal] = useState(false)
  const [msAbilities, setMsAbilities] = useState(loadMsAbilities)

  useEffect(() => {
    setLogsState({
      key: monthKey,
      data: loadMonthLogs(monthKey, isCurrentMonth ? todayDay : 0),
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monthKey])

  useEffect(() => {
    saveMonthLogs(logsState.key, logsState.data)
  }, [logsState])

  useEffect(() => {
    if (!dayMenu && !periodMenu && !picker) return undefined
    const closeMenus = () => {
      setDayMenu(null)
      setPeriodMenu(null)
      setPicker(null)
    }
    const onKey = (event) => {
      if (event.key === 'Escape') closeMenus()
    }
    window.addEventListener('click', closeMenus)
    window.addEventListener('keydown', onKey)
    window.addEventListener('scroll', closeMenus, true)
    return () => {
      window.removeEventListener('click', closeMenus)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', closeMenus, true)
    }
  }, [dayMenu, periodMenu, picker])

  useEffect(() => {
    if (viewingDay === null && !editingDay && !statModal && !dojutsuModal) return undefined
    const onKey = (event) => {
      if (event.key === 'Escape') {
        setViewingDay(null)
        setStatModal(null)
        setDojutsuModal(false)
      }
    }
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = ''
      window.removeEventListener('keydown', onKey)
    }
  }, [viewingDay, editingDay, statModal, dojutsuModal])

  const refDay = isCurrentMonth ? todayDay : daysInMonth
  const todayReadingMinutes = isCurrentMonth ? dayTotal(logs[todayDay], 'reading') : 0
  const todayStudyMinutes = isCurrentMonth ? dayTotal(logs[todayDay], 'study') : 0
  const todayMinutes = isCurrentMonth ? dayTotal(logs[todayDay], activityFilter) : 0
  const selectedMinutes = dayTotal(logs[selectedDay], activityFilter)

  const monthReadingMinutes = monthTotal(logs, 'reading')
  const monthStudyMinutes = monthTotal(logs, 'study')
  const monthCombinedMinutes = monthReadingMinutes + monthStudyMinutes
  const monthMinutes = monthTotal(logs, activityFilter)

  let weekMinutes = 0
  let weekReadingMinutes = 0
  let weekStudyMinutes = 0
  for (let d = Math.max(1, refDay - 6); d <= refDay; d += 1) {
    weekMinutes += dayTotal(logs[d], activityFilter)
    weekReadingMinutes += dayTotal(logs[d], 'reading')
    weekStudyMinutes += dayTotal(logs[d], 'study')
  }

  let streak = 0
  let cursor = dayTotal(logs[refDay], activityFilter) > 0 ? refDay : refDay - 1
  while (cursor >= 1 && dayTotal(logs[cursor], activityFilter) > 0) {
    streak += 1
    cursor -= 1
  }

  let daysRead = 0
  for (let d = 1; d <= daysInMonth; d += 1) {
    if (activityFilter === 'study') {
      if (dayTotal(logs[d], 'study') > 0) daysRead += 1
    } else if (activityFilter === 'reading') {
      if (dayTotal(logs[d], 'reading') >= 10) daysRead += 1
    } else if (dayTotal(logs[d], 'reading') >= 10 || dayTotal(logs[d], 'study') > 0) {
      daysRead += 1
    }
  }

  const goalPercent = Math.min(100, Math.round((todayMinutes / Math.max(1, dailyGoal)) * 100))

  const allLogsForRank = readAllLogs()
  allLogsForRank[monthKey] = logs
  let readingLifetimeMinutes = 0
  let studyLifetimeMinutes = 0
  for (const monthData of Object.values(allLogsForRank)) {
    for (const dayEntries of Object.values(normalizeMonth(monthData))) {
      for (const [bookId, mins] of Object.entries(dayEntries)) {
        if (isStudyEntryKey(bookId)) studyLifetimeMinutes += mins
        else readingLifetimeMinutes += mins
      }
    }
  }
  const rankInfo = getRankProgress(readingLifetimeMinutes)

  const neededAbilities =
    studyLifetimeMinutes >= 360 * 60 ? 2 : studyLifetimeMinutes >= 310 * 60 ? 1 : 0

  useEffect(() => {
    if (msAbilities.length >= neededAbilities) return
    setMsAbilities((prev) => {
      if (prev.length >= neededAbilities) return prev
      const next = [...prev]
      const pool = MS_ABILITY_POOL.map((item) => item.id).filter((id) => !next.includes(id))
      while (next.length < neededAbilities && pool.length > 0) {
        const pickIdx = Math.floor(Math.random() * pool.length)
        next.push(pool.splice(pickIdx, 1)[0])
      }
      saveMsAbilities(next)
      return next
    })
  }, [neededAbilities, msAbilities.length])

  const dojutsuInfo = getDojutsuProgress(studyLifetimeMinutes, msAbilities)

  function updateLogs(updater) {
    setLogsState((prev) => ({ key: prev.key, data: updater(prev.data) }))
  }

  function updateDay(day, entriesFn) {
    updateLogs((prev) => {
      const next = { ...prev }
      const entries = entriesFn(normalizeDay(prev[day]))
      if (Object.keys(entries).length === 0) {
        delete next[day]
      } else {
        next[day] = entries
      }
      return next
    })
  }

  function addMinutes(delta) {
    if (selectedDay < 1 || selectedDay > daysInMonth) return
    updateDay(selectedDay, (entries) => {
      const next = { ...entries }
      const value = Math.max(0, (next[logBookId] ?? 0) + delta)
      if (value === 0) delete next[logBookId]
      else next[logBookId] = value
      return next
    })
  }

  function clearDay(day) {
    updateDay(day, () => ({}))
    const dateKey = `${monthKey}-${String(day).padStart(2, '0')}`
    clearTrackerSessionsForDate(dateKey, { silent: true })
    setTrackerSessions(loadTrackerSessions())
    if (isCurrentMonth && day === todayDay) {
      clearTodayReadingRemainder()
    }
  }

  function shiftMonth(delta) {
    setView((prev) => {
      const next = new Date(prev.year, prev.month + delta, 1)
      return { year: next.getFullYear(), month: next.getMonth() }
    })
    setSelectedDay(1)
    setViewingDay(null)
    setEditingDay(null)
    setDayMenu(null)
    setPicker(null)
  }

  function pickMonth(monthIdx) {
    setView((prev) => ({ ...prev, month: monthIdx }))
    setSelectedDay(1)
    setPicker(null)
  }

  function pickYear(year) {
    setView((prev) => ({ ...prev, year }))
    setSelectedDay(1)
    setPicker(null)
  }

  function goToToday() {
    setView({ year: curYear, month: curMonth })
    setSelectedDay(todayDay)
  }

  function openDayMenu(event, day) {
    event.preventDefault()
    event.stopPropagation()
    setPeriodMenu(null)
    setPicker(null)
    const menuWidth = 176
    const menuHeight = 96
    const x = Math.min(event.clientX, Math.max(8, window.innerWidth - menuWidth - 8))
    const y = Math.min(event.clientY, Math.max(8, window.innerHeight - menuHeight - 8))
    setDayMenu({ x, y, day })
  }

  function openPeriodMenu(event, kind) {
    event.preventDefault()
    event.stopPropagation()
    setDayMenu(null)
    setPicker(null)
    const x = Math.min(event.clientX, Math.max(8, window.innerWidth - 220))
    const y = Math.min(event.clientY, Math.max(8, window.innerHeight - 90))
    setPeriodMenu({ x, y, kind })
  }

  function openEditDay(day) {
    setViewingDay(null)
    setDayMenu(null)
    setBookListOpen(false)
    setEditingDay({ day, entries: { ...normalizeDay(logs[day]) }, bookId: null })
  }

  function saveBookMinutes() {
    if (!editingDay?.bookId) return
    const bookId = editingDay.bookId
    const minutes = Math.max(0, Math.round(Number(editingDay.entries[bookId]) || 0))
    updateDay(editingDay.day, (entries) => {
      const next = { ...entries }
      if (minutes > 0) next[bookId] = minutes
      else delete next[bookId]
      return next
    })
    if (minutes === 0 && isCurrentMonth && editingDay.day === todayDay) {
      clearTodayReadingRemainder(bookId)
    }
    setEditingDay((prev) => {
      const entries = { ...prev.entries }
      if (minutes > 0) entries[bookId] = minutes
      else delete entries[bookId]
      return { ...prev, entries }
    })
    setSaveFlash(true)
    setTimeout(() => setSaveFlash(false), 700)
  }

  function periodTotal(kind) {
    if (kind === 'month') return monthMinutes
    const all = readAllLogs()
    const prefix = `${viewYear}-`
    let total = 0
    for (const [key, data] of Object.entries(all)) {
      if (key.startsWith(prefix)) total += monthTotal(normalizeMonth(data), activityFilter)
    }
    return total
  }

  const yearOptions = Array.from({ length: YEAR_RANGE + 1 }, (_, idx) => curYear - idx)
  const YEAR_PAGE_SIZE = 5
  const yearPageCount = Math.ceil(yearOptions.length / YEAR_PAGE_SIZE)
  const yearPageYears = yearOptions.slice(
    yearPage * YEAR_PAGE_SIZE,
    yearPage * YEAR_PAGE_SIZE + YEAR_PAGE_SIZE,
  )

  function openYearPicker() {
    const idx = yearOptions.indexOf(viewYear)
    setYearPage(idx === -1 ? 0 : Math.floor(idx / YEAR_PAGE_SIZE))
    setPicker((open) => (open === 'year' ? null : 'year'))
  }

  const leadingBlanks = Array.from({ length: firstWeekday }, (_, idx) => idx)
  const monthDays = Array.from({ length: daysInMonth }, (_, idx) => idx + 1)
  const maxMonthDay = Math.max(
    1,
    ...monthDays.map((day) => dayTotal(logs[day], activityFilter)),
  )

  function collectAllDays() {
    const all = readAllLogs()
    const days = []
    for (const [mk, data] of Object.entries(all)) {
      const [y, m] = mk.split('-').map(Number)
      if (!y || !m) continue
      for (const [d, value] of Object.entries(normalizeMonth(data))) {
        const minutes = dayTotal(value, activityFilter)
        if (minutes > 0) days.push({ year: y, month: m - 1, day: Number(d), minutes })
      }
    }
    return days.sort((a, b) => b.minutes - a.minutes)
  }

  function fmtDate(year, month, day) {
    return new Date(year, month, day).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    })
  }

  function topDays() {
    return collectAllDays()
      .slice(0, 5)
      .map((entry) => ({
        label: fmtDate(entry.year, entry.month, entry.day),
        minutes: entry.minutes,
      }))
  }

  function topWeeks() {
    const weeks = new Map()
    for (const entry of collectAllDays()) {
      const date = new Date(entry.year, entry.month, entry.day)
      const weekStart = new Date(entry.year, entry.month, entry.day - date.getDay())
      const key = `${weekStart.getFullYear()}-${weekStart.getMonth()}-${weekStart.getDate()}`
      const bucket = weeks.get(key) ?? { start: weekStart, minutes: 0 }
      bucket.minutes += entry.minutes
      weeks.set(key, bucket)
    }
    return [...weeks.values()]
      .sort((a, b) => b.minutes - a.minutes)
      .slice(0, 5)
      .map((week) => {
        const end = new Date(week.start)
        end.setDate(end.getDate() + 6)
        return {
          label: `${fmtDate(week.start.getFullYear(), week.start.getMonth(), week.start.getDate())} – ${fmtDate(end.getFullYear(), end.getMonth(), end.getDate())}`,
          minutes: week.minutes,
        }
      })
  }

  function longestStreak() {
    const days = collectAllDays()
    const seen = new Set(days.map((d) => `${d.year}-${d.month}-${d.day}`))
    const sorted = [...seen].sort()
    let best = { count: 0, start: null, end: null }
    let runStart = null
    let prevTime = null
    let runCount = 0

    for (const key of sorted) {
      const [y, m, d] = key.split('-').map(Number)
      const time = new Date(y, m, d).getTime()
      if (prevTime !== null && time - prevTime === 86400000) {
        runCount += 1
      } else {
        runStart = key
        runCount = 1
      }
      if (runCount > best.count) {
        best = { count: runCount, start: runStart, end: key }
      }
      prevTime = time
    }

    if (!best.start) return null
    const [sy, sm, sd] = best.start.split('-').map(Number)
    const [ey, em, ed] = best.end.split('-').map(Number)
    return {
      count: best.count,
      label: `${fmtDate(sy, sm, sd)} – ${fmtDate(ey, em, ed)}`,
    }
  }

  function monthStats() {
    const all = readAllLogs()
    const rows = Object.entries(all)
      .map(([mk, data]) => {
        const normalized = normalizeMonth(data)
        const minutes = monthTotal(normalized, activityFilter)
        const readDays = Object.values(normalized).filter((value) =>
          activityFilter === 'study'
            ? dayTotal(value, 'study') > 0
            : activityFilter === 'reading'
              ? dayTotal(value, 'reading') >= 10
              : dayTotal(value, 'reading') >= 10 || dayTotal(value, 'study') > 0,
        ).length
        if (minutes <= 0 && readDays === 0) return null
        const [y, m] = mk.split('-').map(Number)
        const daysInThatMonth = new Date(y, m, 0).getDate()
        const perfect = readDays === daysInThatMonth && daysInThatMonth > 0
        const label = new Date(y, m - 1, 1).toLocaleDateString('en-US', {
          month: 'long',
          year: 'numeric',
        })
        return { label: perfect ? `${label} ★` : label, minutes, daysRead: readDays }
      })
      .filter(Boolean)

    return {
      byMinutes: [...rows].sort((a, b) => b.minutes - a.minutes).slice(0, 5),
      byDays: [...rows].sort((a, b) => b.daysRead - a.daysRead).slice(0, 5),
    }
  }

  const viewingEntries = viewingDay === null ? {} : normalizeDay(logs[viewingDay])
  const viewingReadingTotal = dayTotal(viewingEntries, 'reading')
  const viewingStudyTotal = dayTotal(viewingEntries, 'study')
  const viewingTotal = viewingReadingTotal + viewingStudyTotal
  const viewingDateKey =
    viewingDay === null ? '' : `${monthKey}-${String(viewingDay).padStart(2, '0')}`
  const viewingStudySessions = viewingDateKey
    ? trackerSessions.filter((sess) => sess.date === viewingDateKey)
    : []

  function dayTitle(day) {
    return new Date(viewYear, viewMonth, day).toLocaleDateString('en-US', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    })
  }

  return (
    <>
    <PixelWindow title="hourglass_log.exe">
      <div className="tracker-header">
        <div>
          <h2 className="progress">
            <PixelHourglass />
            Reading &amp; Study Calendar
          </h2>
          <p className="muted">
            Left-click a day for details, right-click for edit/clear. Filter between All, Reading,
            and Study time below.
          </p>
        </div>
      </div>

      <div className="shelf-controls-panel tracker-nav-panel">
        <div className="shelf-control-row">
          <div className="shelf-control-group">
            <div className="btn-segment tracker-nav-segment" role="group" aria-label="Calendar navigation">
              <button
                type="button"
                className="pixel-btn"
                aria-label="Previous month"
                onClick={() => shiftMonth(-1)}
              >
                ‹
              </button>
              <div
                className="genre-filter-wrap tracker-picker-wrap"
                onClick={(event) => event.stopPropagation()}
              >
                <button
                  type="button"
                  className="pixel-btn tracker-period-btn"
                  aria-label={`${monthName} total — click to pick a month`}
                  aria-expanded={picker === 'month'}
                  aria-pressed={picker === 'month'}
                  aria-haspopup="menu"
                  onClick={() => setPicker((open) => (open === 'month' ? null : 'month'))}
                  onContextMenu={(event) => openPeriodMenu(event, 'month')}
                >
                  {monthName} ▾
                </button>

                {picker === 'month' && (
                  <div className="genre-popover month-picker" role="menu" aria-label="Pick a month">
                    <div className="month-picker-grid">
                      {MONTH_SHORT.map((name, idx) => (
                        <button
                          key={name}
                          type="button"
                          role="menuitemradio"
                          aria-checked={viewMonth === idx}
                          className={`context-item${viewMonth === idx ? ' active' : ''}`}
                          onClick={() => pickMonth(idx)}
                        >
                          {name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div
                className="genre-filter-wrap tracker-picker-wrap"
                onClick={(event) => event.stopPropagation()}
              >
                <button
                  type="button"
                  className="pixel-btn tracker-period-btn"
                  aria-label={`${viewYear} total — click to pick a year`}
                  aria-expanded={picker === 'year'}
                  aria-pressed={picker === 'year'}
                  aria-haspopup="menu"
                  onClick={openYearPicker}
                  onContextMenu={(event) => openPeriodMenu(event, 'year')}
                >
                  {viewYear} ▾
                </button>

                {picker === 'year' && (
                  <div className="genre-popover year-picker" role="menu" aria-label="Pick a year">
                    <div className="year-picker-nav">
                      <button
                        type="button"
                        className="pixel-btn mini-btn"
                        aria-label="Past years"
                        disabled={yearPage >= yearPageCount - 1}
                        onClick={() => setYearPage((page) => Math.min(yearPageCount - 1, page + 1))}
                      >
                        ‹
                      </button>
                      <span className="muted year-picker-page">
                        {yearPage * YEAR_PAGE_SIZE + 1}–
                        {Math.min((yearPage + 1) * YEAR_PAGE_SIZE, yearOptions.length)} of{' '}
                        {yearOptions.length}
                      </span>
                      <button
                        type="button"
                        className="pixel-btn mini-btn"
                        aria-label="Future years"
                        disabled={yearPage === 0}
                        onClick={() => setYearPage((page) => Math.max(0, page - 1))}
                      >
                        ›
                      </button>
                    </div>
                    <div className="year-picker-list">
                      {yearPageYears.map((year) => (
                        <button
                          key={year}
                          type="button"
                          role="menuitemradio"
                          aria-checked={viewYear === year}
                          className={`context-item${viewYear === year ? ' active' : ''}`}
                          onClick={() => pickYear(year)}
                        >
                          {year}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                className="pixel-btn"
                aria-label="Next month"
                onClick={() => shiftMonth(1)}
              >
                ›
              </button>
            </div>

            {!isCurrentMonth && (
              <button type="button" className="pixel-btn shelf-compact-btn" onClick={goToToday}>
                Today
              </button>
            )}
          </div>

          <div className="shelf-control-group tracker-filter-group">
            <div className="btn-segment" role="group" aria-label="Filter tracker by activity type">
              {TRACKER_FILTERS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="pixel-btn"
                  aria-pressed={activityFilter === item.id}
                  onClick={() => setActivityFilter(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <span className="tag shelf-count-tag">
              {monthName}: {formatMinutes(monthMinutes)}
            </span>
          </div>
        </div>

        <div className="shelf-control-row shelf-display-row tracker-breakdown-row">
          <div className="tracker-breakdown-pills" aria-label={`${monthName} time breakdown`}>
            <span className="tag shelf-count-tag">
              Reading: <strong>{formatMinutes(monthReadingMinutes)}</strong>
            </span>
            <span className="tag shelf-count-tag">
              Study: <strong>{formatMinutes(monthStudyMinutes)}</strong>
            </span>
            <span className="tag shelf-count-tag tracker-combined-tag">
              Combined: <strong>{formatMinutes(monthCombinedMinutes)}</strong>
            </span>
          </div>
        </div>
      </div>

      <div className="tracker-stats">
        <button
          type="button"
          className="stat-box stat-box-btn"
          onClick={() => setStatModal('days')}
        >
          <span className="muted">{isCurrentMonth ? 'Today' : `${monthName} Total`}</span>
          <strong>{formatMinutes(isCurrentMonth ? todayMinutes : monthMinutes)}</strong>
          {activityFilter === 'all' &&
            (isCurrentMonth
              ? todayReadingMinutes > 0 || todayStudyMinutes > 0
              : monthReadingMinutes > 0 || monthStudyMinutes > 0) && (
              <span className="muted tracker-stat-sub">
                Read {formatMinutes(isCurrentMonth ? todayReadingMinutes : monthReadingMinutes)} ·
                Study {formatMinutes(isCurrentMonth ? todayStudyMinutes : monthStudyMinutes)}
              </span>
            )}
        </button>
        <button
          type="button"
          className="stat-box stat-box-btn"
          onClick={() => setStatModal('weeks')}
        >
          <span className="muted">This Week</span>
          <strong>{formatMinutes(weekMinutes)}</strong>
          {activityFilter === 'all' && (weekReadingMinutes > 0 || weekStudyMinutes > 0) && (
            <span className="muted tracker-stat-sub">
              Read {formatMinutes(weekReadingMinutes)} · Study {formatMinutes(weekStudyMinutes)}
            </span>
          )}
        </button>
        <button
          type="button"
          className="stat-box stat-box-btn"
          onClick={() => setStatModal('streak')}
        >
          <span className="muted">Streak</span>
          <strong>
            {streak} {streak === 1 ? 'day' : 'days'}
          </strong>
        </button>
        <button
          type="button"
          className="stat-box stat-box-btn"
          onClick={() => setStatModal('months')}
        >
          <span className="muted">
            {activityFilter === 'study'
              ? 'Days Studied'
              : activityFilter === 'reading'
                ? 'Days Read'
                : 'Active Days'}
          </span>
          <strong>
            {daysRead} / {daysInMonth}
          </strong>
        </button>
      </div>

      <div className="progress-cards-grid">
        <div className="rank-card" aria-label="Shinobi reading rank">
          <div className="rank-card-top">
            <div className="rank-title-wrap">
              <span className="rank-badge" aria-hidden="true">
                {rankInfo.current.badge}
              </span>
              <div>
                <p className="muted rank-eyebrow">Village Rank · Reading</p>
                <strong className="rank-name">{rankInfo.current.name}</strong>
              </div>
            </div>
            <div className="rank-meta">
              <strong>{formatMinutes(readingLifetimeMinutes)}</strong>
              <span className="muted">
                {rankInfo.next
                  ? `${formatMinutes(rankInfo.remaining)} to ${rankInfo.next.name}`
                  : 'Max rank reached!'}
              </span>
            </div>
          </div>
          <div className="goal-track">
            <div className="goal-fill" style={{ width: `${rankInfo.percent}%` }} />
          </div>
        </div>

        <button
          type="button"
          className={`rank-card sharingan-card${dojutsuInfo.susanooName ? ' has-susanoo' : ''}${dojutsuInfo.current.eyeStage === 'rinnegan' ? ' has-rinnegan' : ''}`}
          aria-label="Sharingan study progression — click to view full path"
          onClick={() => setDojutsuModal(true)}
        >
          <div className="rank-card-top">
            <div className="rank-title-wrap">
              <span className="rank-badge sharingan-badge" aria-hidden="true">
                <PixelSharingan stage={dojutsuInfo.current.eyeStage} size={28} />
              </span>
              <div>
                <p className="muted rank-eyebrow">
                  {dojutsuInfo.isEmsMastery
                    ? 'EMS Mastery · Eye Paused'
                    : dojutsuInfo.current.eyeStage === 'rinnegan'
                      ? 'Dōjutsu · Max Awakened'
                      : 'Sharingan · Studying'}
                </p>
                <strong className="rank-name">{dojutsuInfo.current.eyeName}</strong>
              </div>
            </div>
            <div className="rank-meta">
              <strong>{formatMinutes(studyLifetimeMinutes)}</strong>
              <span className="muted">
                {dojutsuInfo.next
                  ? `${formatMinutes(dojutsuInfo.remaining)} to ${dojutsuInfo.next.label}`
                  : 'Rinnegan mastered!'}
              </span>
            </div>
          </div>

          {(dojutsuInfo.unlockedAbilities.length > 0 || dojutsuInfo.susanooName) && (
            <div className="dojutsu-unlocks">
              {dojutsuInfo.unlockedAbilities.map((ab) => (
                <span key={ab.id} className="tag dojutsu-tag">
                  ✦ {ab.name}
                </span>
              ))}
              {dojutsuInfo.susanooName && (
                <span className="tag dojutsu-tag susanoo-tag">
                  ❖ {dojutsuInfo.susanooName}
                </span>
              )}
            </div>
          )}

          <div className="goal-track">
            <div
              className={`goal-fill${dojutsuInfo.current.eyeStage === 'rinnegan' ? ' rinnegan-fill' : dojutsuInfo.current.eyeStage !== 'normal' ? ' sharingan-fill' : ''}`}
              style={{ width: `${dojutsuInfo.percent}%` }}
            />
          </div>
        </button>
      </div>

      {isCurrentMonth && (
        <div className="goal-bar-wrap" aria-label="Daily reading goal">
          <div className="goal-bar-label">
            <span>Today&apos;s Goal ({dailyGoal}m)</span>
            <div className="goal-bar-controls">
              <span className="muted">
                {formatMinutes(todayMinutes)} ({goalPercent}%)
              </span>
              <button
                type="button"
                className="pixel-btn mini-btn"
                aria-label="Decrease daily goal"
                disabled={dailyGoal <= 5}
                onClick={() => setDailyGoal(saveDailyGoal(dailyGoal - 5))}
              >
                -5m
              </button>
              <button
                type="button"
                className="pixel-btn mini-btn"
                aria-label="Increase daily goal"
                disabled={dailyGoal >= 600}
                onClick={() => setDailyGoal(saveDailyGoal(dailyGoal + 5))}
              >
                +5m
              </button>
            </div>
          </div>
          <div className="goal-track">
            <div className="goal-fill" style={{ width: `${goalPercent}%` }} />
          </div>
        </div>
      )}

      <div className="shelf-controls-panel tracker-log-panel">
        <div className="shelf-control-row tracker-log-row">
          <div className="shelf-control-group tracker-book-group">
            <span className="tag shelf-count-tag tracker-day-pill">
              Day {selectedDay}: {formatMinutes(selectedMinutes)}
            </span>
            <label className="move-label tracker-book-label">
              <span className="muted control-caption">Book</span>
              <select
                className="pixel-select tracker-book-select"
                aria-label="Book to log time for"
                value={logBookId}
                onChange={(event) => setLogBookId(event.target.value)}
              >
                {trackedBooks.map((book) => (
                  <option key={book.id} value={book.id}>
                    {book.title}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="shelf-control-group tracker-log-actions">
            <span className="muted control-caption">Log</span>
            <div className="btn-segment" role="group" aria-label="Quick add reading time">
              <button type="button" className="pixel-btn" onClick={() => addMinutes(15)}>
                +15m
              </button>
              <button type="button" className="pixel-btn" onClick={() => addMinutes(30)}>
                +30m
              </button>
              <button type="button" className="pixel-btn" onClick={() => addMinutes(60)}>
                +1h
              </button>
            </div>
            <button
              type="button"
              className="pixel-btn shelf-compact-btn"
              onClick={() => openEditDay(selectedDay)}
            >
              Edit
            </button>
            <button
              type="button"
              className="pixel-btn shelf-compact-btn"
              disabled={selectedMinutes === 0}
              onClick={() => clearDay(selectedDay)}
            >
              Clear
            </button>
          </div>
        </div>
      </div>

      <div className="tracker-weekdays" aria-hidden="true">
        {WEEKDAYS.map((day) => (
          <div key={day} className="weekday-label">
            {day}
          </div>
        ))}
      </div>

      <div className="tracker-grid" role="grid" aria-label={`Reading log for ${monthLabel}`}>
        {leadingBlanks.map((blank) => (
          <div key={`blank-${blank}`} className="day-blank" aria-hidden="true" />
        ))}
        {monthDays.map((day) => {
          const rMins = dayTotal(logs[day], 'reading')
          const sMins = dayTotal(logs[day], 'study')
          const mins = dayTotal(logs[day], activityFilter)
          const isRead = mins > 0
          const isToday = isCurrentMonth && day === todayDay
          const isSelected = day === selectedDay
          const showTypeHint = activityFilter === 'all' && isRead && (rMins > 0 || sMins > 0)
          return (
            <button
              key={day}
              type="button"
              className={`day-cell${isRead ? ' read-day' : ''}${isToday ? ' today' : ''}`}
              aria-pressed={isSelected}
              aria-label={`Day ${day}${isToday ? ' (Today)' : ''}: ${formatMinutes(mins)}${activityFilter === 'all' && isRead ? ` (Reading ${formatMinutes(rMins)}, Study ${formatMinutes(sMins)})` : ''}`}
              onClick={() => {
                setSelectedDay(day)
                setViewingDay(day)
              }}
              onContextMenu={(event) => openDayMenu(event, day)}
            >
              <span className="day-num">{day}</span>
              <span className="day-mins">{isRead ? formatMinutes(mins) : '—'}</span>
              {showTypeHint && (
                <span className="day-type-hint" aria-hidden="true">
                  {rMins > 0 && sMins > 0 ? 'R+S' : sMins > 0 ? 'Study' : 'Read'}
                </span>
              )}
            </button>
          )
        })}
      </div>

      <div className="tracker-chart-wrap">
        <p className="muted chart-title">
          Daily{' '}
          {activityFilter === 'study'
            ? 'study'
            : activityFilter === 'reading'
              ? 'reading'
              : 'combined'}{' '}
          time — {monthLabel}
        </p>
        <div
          className="tracker-chart"
          role="img"
          aria-label={`Daily ${activityFilter} time chart for ${monthLabel}`}
        >
          {monthDays.map((day) => {
            const mins = dayTotal(logs[day], activityFilter)
            const heightPct = Math.max(6, Math.round((mins / maxMonthDay) * 100))
            return (
              <button
                key={day}
                type="button"
                className={`chart-bar${mins > 0 ? ' has-time' : ''}${day === selectedDay ? ' selected' : ''}`}
                style={{ height: `${heightPct}%` }}
                title={`Day ${day}: ${formatMinutes(mins)}`}
                aria-label={`Day ${day}: ${formatMinutes(mins)}`}
                onClick={() => {
                  setSelectedDay(day)
                  setViewingDay(day)
                }}
              />
            )
          })}
        </div>
      </div>
    </PixelWindow>

      {dayMenu && (
        <div
          className="context-menu"
          role="menu"
          aria-label="Day actions"
          style={{ left: `${dayMenu.x}px`, top: `${dayMenu.y}px` }}
          onClick={(event) => event.stopPropagation()}
        >
          <button
            type="button"
            role="menuitem"
            className="context-item"
            onClick={() => openEditDay(dayMenu.day)}
          >
            Edit day
          </button>
          <button
            type="button"
            role="menuitem"
            className="context-item"
            onClick={() => {
              clearDay(dayMenu.day)
              setDayMenu(null)
            }}
          >
            Clear time
          </button>
        </div>
      )}

      {periodMenu && (
        <div
          className="context-menu"
          role="menu"
          aria-label="Period total"
          style={{ left: `${periodMenu.x}px`, top: `${periodMenu.y}px` }}
          onClick={(event) => event.stopPropagation()}
        >
          <p className="period-menu-info">
            {periodMenu.kind === 'month' ? `${monthLabel} total` : `${viewYear} total`}:{' '}
            <strong>{formatMinutes(periodTotal(periodMenu.kind))}</strong>
          </p>
        </div>
      )}

      {viewingDay !== null && (
        <div className="modal-backdrop" onClick={() => setViewingDay(null)}>
          <div
            className="modal-slot"
            role="dialog"
            aria-modal="true"
            aria-labelledby="day-info-title"
            onClick={(event) => event.stopPropagation()}
          >
            <PixelWindow title="day_log.dlg" onClose={() => setViewingDay(null)}>
              <h2 id="day-info-title">{dayTitle(viewingDay)}</h2>
              <dl className="facts tracker-day-facts">
                <div>
                  <dt>Reading</dt>
                  <dd>{formatMinutes(viewingReadingTotal)}</dd>
                </div>
                <div>
                  <dt>Study</dt>
                  <dd>{formatMinutes(viewingStudyTotal)}</dd>
                </div>
                <div>
                  <dt>Combined</dt>
                  <dd>{formatMinutes(viewingTotal)}</dd>
                </div>
              </dl>
              {Object.keys(viewingEntries).length === 0 ? (
                <p className="muted">No reading or study time logged for this day.</p>
              ) : (
                <div className="day-detail-list">
                  {Object.entries(viewingEntries)
                    .sort((a, b) => b[1] - a[1])
                    .map(([bookId, mins]) => {
                      const entryType = getEntryType(bookId)
                      return (
                        <div key={bookId} className="tracker-detail-row">
                          <span className="tracker-detail-label">
                            <span className={`tag tracker-type-pill is-${entryType}`}>
                              {entryType === 'study' ? 'Study' : 'Reading'}
                            </span>
                            <span>{bookLabel(bookId)}</span>
                          </span>
                          <strong>{formatMinutes(mins)}</strong>
                        </div>
                      )
                    })}
                </div>
              )}

              {viewingStudySessions.length > 0 && (
                <div className="tracker-day-sessions">
                  <p className="stat-section-title">Study Timer Sessions</p>
                  <div className="day-detail-list">
                    {viewingStudySessions.map((sess) => (
                      <div key={sess.id} className="tracker-detail-row">
                        <span className="tracker-detail-label">
                          <span className="tag tracker-type-pill is-study">Study</span>
                          <span>
                            {sess.subject}
                            {sess.taskTitle ? ` — ${sess.taskTitle}` : ''}
                            {sess.timestamp
                              ? ` (${formatSessionTimestamp(sess.timestamp, timeFormat)})`
                              : ''}
                          </span>
                        </span>
                        <strong>
                          {sess.durationMinutes}m ({formatDurationClock(sess.durationSeconds)})
                        </strong>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <div className="modal-actions">
                <button
                  type="button"
                  className="pixel-btn"
                  onClick={() => openEditDay(viewingDay)}
                >
                  Edit day
                </button>
                <button
                  type="button"
                  className="pixel-btn"
                  onClick={() => setViewingDay(null)}
                >
                  Close
                </button>
              </div>
            </PixelWindow>
          </div>
        </div>
      )}

      {editingDay && (
        <div
          className="modal-backdrop"
          onClick={() => {
            setBookListOpen(false)
            setEditingDay(null)
          }}
        >
          <div
            className="modal-slot edit-dialog-slot edit-day-slot"
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-day-title"
            onClick={(event) => {
              event.stopPropagation()
              setBookListOpen(false)
            }}
          >
            <PixelWindow title="edit_day.dlg" onClose={() => setEditingDay(null)}>
              <h2 id="edit-day-title">Edit {dayTitle(editingDay.day)}</h2>
              <p className="muted">
                Pick a book, type its minutes, and hit Save — Done closes when you&apos;re finished.
              </p>

              <div className="book-picker" onClick={(event) => event.stopPropagation()}>
                <button
                  type="button"
                  className="pixel-input book-picker-btn"
                  aria-expanded={bookListOpen}
                  aria-haspopup="listbox"
                  onClick={() => setBookListOpen((open) => !open)}
                >
                  <span className="book-picker-btn-label">
                    {editingDay.bookId ? bookLabel(editingDay.bookId) : 'Choose a book…'}
                  </span>
                  <span className="book-picker-caret" aria-hidden="true">▾</span>
                </button>

                {bookListOpen && (
                  <div className="book-picker-list" role="listbox" aria-label="Books">
                    {trackedBooks.map((book) => (
                      <button
                        key={book.id}
                        type="button"
                        role="option"
                        aria-selected={editingDay.bookId === book.id}
                        className={`context-item${editingDay.bookId === book.id ? ' active' : ''}`}
                        onClick={() => {
                          setEditingDay((prev) => ({ ...prev, bookId: book.id }))
                          setBookListOpen(false)
                        }}
                      >
                        {book.title}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {editingDay.bookId && (
                <div className="book-minute-save">
                  <label className="book-minute-row">
                    <span>Minutes for {bookLabel(editingDay.bookId)}</span>
                    <input
                      type="number"
                      className="pixel-input"
                      min="0"
                      step="5"
                      aria-label={`Minutes for ${bookLabel(editingDay.bookId)}`}
                      value={editingDay.entries[editingDay.bookId] ?? ''}
                      onChange={(event) =>
                        setEditingDay((prev) => ({
                          ...prev,
                          entries: { ...prev.entries, [prev.bookId]: event.target.value },
                        }))
                      }
                    />
                  </label>
                  <button
                    type="button"
                    className={`pixel-btn${saveFlash ? ' saved' : ''}`}
                    onClick={saveBookMinutes}
                  >
                    {saveFlash ? '♥ Saved!' : '♥ Save'}
                  </button>
                </div>
              )}

              <p className="edit-day-total">
                Day total:{' '}
                <strong>
                  {formatMinutes(
                    Object.values(editingDay.entries).reduce(
                      (sum, raw) => sum + (Number(raw) || 0),
                      0,
                    ),
                  )}
                </strong>
              </p>

              <div className="modal-actions">
                <button
                  type="button"
                  className="pixel-btn"
                  onClick={() => setEditingDay(null)}
                >
                  Done
                </button>
              </div>
            </PixelWindow>
          </div>
        </div>
      )}

      {dojutsuModal && (
        <div className="modal-backdrop" onClick={() => setDojutsuModal(false)}>
          <div
            className="modal-slot edit-dialog-slot"
            role="dialog"
            aria-modal="true"
            aria-labelledby="dojutsu-title"
            onClick={(event) => event.stopPropagation()}
          >
            <PixelWindow title="sharingan_path.dlg" onClose={() => setDojutsuModal(false)}>
              <div className="dojutsu-modal-head">
                <span className="rank-badge sharingan-badge large">
                  <PixelSharingan stage={dojutsuInfo.current.eyeStage} size={36} />
                </span>
                <div>
                  <h2 id="dojutsu-title">{dojutsuInfo.current.eyeName}</h2>
                  <p className="muted">
                    Total Study Time: <strong>{formatMinutes(studyLifetimeMinutes)}</strong>
                    {dojutsuInfo.isEmsMastery
                      ? ' · Eye leveling paused at EMS until Full Susanoo'
                      : ''}
                  </p>
                </div>
              </div>

              {dojutsuInfo.unlockedAbilities.length > 0 && (
                <div className="dojutsu-abilities-box">
                  <p className="stat-section-title">Unlocked Mangekyō Abilities</p>
                  {dojutsuInfo.unlockedAbilities.map((ab, idx) => (
                    <div key={ab.id} className="dojutsu-ability-row">
                      <strong>
                        {idx + 1}. ✦ {ab.name}
                      </strong>
                      <p className="muted">{ab.desc}</p>
                    </div>
                  ))}
                </div>
              )}

              <div className="dojutsu-roadmap">
                {DOJUTSU_STEPS.map((step, i) => {
                  const unlocked = i <= dojutsuInfo.idx
                  const isNext = i === dojutsuInfo.idx + 1
                  let displayLabel = step.label
                  if (step.id === 'ms-ability-1' && dojutsuInfo.unlockedAbilities[0]) {
                    displayLabel = `1st MS Ability: ${dojutsuInfo.unlockedAbilities[0].name}`
                  } else if (step.id === 'ms-ability-2' && dojutsuInfo.unlockedAbilities[1]) {
                    displayLabel = `2nd MS Ability: ${dojutsuInfo.unlockedAbilities[1].name}`
                  }
                  return (
                    <div
                      key={step.id}
                      className={`dojutsu-step${unlocked ? ' unlocked' : ''}${isNext ? ' next' : ''}`}
                    >
                      <span className="dojutsu-step-mark" aria-hidden="true">
                        {unlocked ? '✓' : isNext ? '→' : '·'}
                      </span>
                      <span className="dojutsu-step-label">{displayLabel}</span>
                      <span className="muted dojutsu-step-hrs">
                        {step.addHours === 0
                          ? 'Start'
                          : `+${step.addHours}h (${step.totalHours}h)`}
                      </span>
                    </div>
                  )
                })}
              </div>

              <div className="modal-actions">
                <button
                  type="button"
                  className="pixel-btn"
                  onClick={() => setDojutsuModal(false)}
                >
                  Close
                </button>
              </div>
            </PixelWindow>
          </div>
        </div>
      )}

      {statModal && (
        <div className="modal-backdrop" onClick={() => setStatModal(null)}>
          <div
            className="modal-slot"
            role="dialog"
            aria-modal="true"
            aria-labelledby="stats-title"
            onClick={(event) => event.stopPropagation()}
          >
            <PixelWindow title="stats.dlg" onClose={() => setStatModal(null)}>
              <h2 id="stats-title">
                {statModal === 'days' && 'Top 5 Days'}
                {statModal === 'weeks' && 'Top 5 Weeks'}
                {statModal === 'streak' && 'Longest Streak'}
                {statModal === 'months' && 'Best Months'}
              </h2>
              <p className="muted">
                Filter:{' '}
                <strong>
                  {activityFilter === 'study'
                    ? 'Study'
                    : activityFilter === 'reading'
                      ? 'Reading'
                      : 'All (Reading + Study)'}
                </strong>
              </p>

              {statModal === 'days' && (
                <StatRows
                  rows={topDays()}
                  empty="No days logged yet for this filter."
                />
              )}
              {statModal === 'weeks' && (
                <StatRows
                  rows={topWeeks()}
                  empty="No weeks logged yet for this filter."
                />
              )}
              {statModal === 'streak' &&
                (longestStreak() ? (
                  <div className="day-detail-list">
                    <div>
                      <span>{longestStreak().label}</span>
                      <strong>
                        {longestStreak().count} {longestStreak().count === 1 ? 'day' : 'days'}
                      </strong>
                    </div>
                  </div>
                ) : (
                  <p className="muted">No streaks logged yet.</p>
                ))}
              {statModal === 'months' && (
                <div className="stat-sections">
                  <section>
                    <h3 className="stat-section-title">Top months by hours</h3>
                    <StatRows
                      rows={monthStats().byMinutes.map((row) => ({
                        label: row.label,
                        minutes: row.minutes,
                      }))}
                      empty="No months logged yet."
                    />
                  </section>
                  <section>
                    <h3 className="stat-section-title">
                      {activityFilter === 'study'
                        ? 'Top months by days studied'
                        : activityFilter === 'reading'
                          ? 'Top months by days read'
                          : 'Top months by active days'}
                    </h3>
                    <StatRows
                      rows={monthStats().byDays.map((row) => ({
                        label: row.label,
                        minutes: row.daysRead,
                        suffix: row.daysRead === 1 ? ' day' : ' days',
                      }))}
                      empty="No months logged yet."
                    />
                  </section>
                </div>
              )}

              <div className="modal-actions">
                <button
                  type="button"
                  className="pixel-btn"
                  onClick={() => setStatModal(null)}
                >
                  Close
                </button>
              </div>
            </PixelWindow>
          </div>
        </div>
      )}
    </>
  )
}

function StatRows({ rows, empty }) {
  if (!rows || rows.length === 0) {
    return <p className="muted">{empty}</p>
  }
  return (
    <div className="day-detail-list">
      {rows.map((row, idx) => (
        <div key={`${row.label}-${idx}`}>
          <span>
            {idx + 1}. {row.label}
          </span>
          <strong>
            {row.suffix ? `${row.minutes}${row.suffix}` : formatMinutes(row.minutes)}
          </strong>
        </div>
      ))}
    </div>
  )
}
