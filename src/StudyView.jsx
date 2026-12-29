import { useEffect, useMemo, useRef, useState } from 'react'
import { PixelCalendar, PixelPencil } from './icons.jsx'
import {
  ContextDeleteItem,
  PixelContextMenu,
  useItemContextTrigger,
} from './PixelContextMenu.jsx'
import {
  PixelCheckboxIcon,
  checkboxStateLabel,
  getTaskCheckboxState,
  nextCheckboxState,
  useCheckboxStyle,
} from './PixelCheckbox.jsx'
import { PixelWindow } from './PixelWindow.jsx'
import { StudyChecklistNotes } from './StudyChecklistNotes.jsx'
import { StudyClassesModal } from './StudyClassesModal.jsx'
import { StudyTimer } from './StudyTimer.jsx'
import { StudyTimetable } from './StudyTimetable.jsx'
import {
  ClassBadge,
  PriorityBadge,
  normalizePriority,
  normalizeStudyColor,
  normalizeStudyIcon,
  resolveStudyClass,
} from './studyMeta.jsx'
import { createEmptyStudyData, loadStudyData, saveStudyData } from './storage.js'
import { formatClockString, useTimeFormat } from './timeFormat.js'

const STUDY_SUBTAB_KEY = 'pink-shelf-study-subtab'
const DEFAULT_SUBTAB = 'calendar'

const STUDY_SUBTABS = [
  { id: 'calendar', label: 'Calendar & Exams' },
  { id: 'checklist', label: 'Checklist & Notes' },
  { id: 'timetable', label: 'Timetable' },
  { id: 'timer', label: 'Study Timer' },
]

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

function uid(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

function loadSavedSubTab() {
  try {
    const saved = localStorage.getItem(STUDY_SUBTAB_KEY)
    if (saved && STUDY_SUBTABS.some((item) => item.id === saved)) {
      return saved
    }
  } catch {
    /* Fall back to default sub-tab. */
  }
  return DEFAULT_SUBTAB
}

function toDateKey(year, month, day) {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function getTodayDateKey(refDate = new Date()) {
  return toDateKey(refDate.getFullYear(), refDate.getMonth(), refDate.getDate())
}

function parseDateKey(dateStr) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || '').trim())
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2]) - 1
  const day = Number(match[3])
  const date = new Date(year, month, day)
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month ||
    date.getDate() !== day
  ) {
    return null
  }
  return date
}

function getDaysUntil(dateStr, refDate = new Date()) {
  const target = parseDateKey(dateStr)
  if (!target) return null
  const targetUtc = Date.UTC(target.getFullYear(), target.getMonth(), target.getDate())
  const todayUtc = Date.UTC(refDate.getFullYear(), refDate.getMonth(), refDate.getDate())
  return Math.round((targetUtc - todayUtc) / 86400000)
}

function formatCountdown(daysDiff) {
  if (daysDiff === null) return { label: 'No date', tone: 'upcoming' }
  if (daysDiff === 0) return { label: 'Today!', tone: 'today' }
  if (daysDiff === 1) return { label: '1 day left', tone: 'soon' }
  if (daysDiff > 1 && daysDiff <= 7) return { label: `${daysDiff} days left`, tone: 'soon' }
  if (daysDiff > 7) return { label: `${daysDiff} days left`, tone: 'upcoming' }
  if (daysDiff === -1) return { label: '1 day ago', tone: 'past' }
  return { label: `${Math.abs(daysDiff)} days ago`, tone: 'past' }
}

function formatDateHeading(dateStr) {
  const date = parseDateKey(dateStr)
  if (!date) return dateStr || 'Selected Day'
  return date.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  })
}

function formatShortDate(dateStr) {
  const date = parseDateKey(dateStr)
  if (!date) return dateStr || ''
  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

function compareByDateAndTime(a, b) {
  const dateCmp = String(a.date || '').localeCompare(String(b.date || ''))
  if (dateCmp !== 0) return dateCmp
  const aTime = a.time || '99:99'
  const bTime = b.time || '99:99'
  const timeCmp = aTime.localeCompare(bTime)
  if (timeCmp !== 0) return timeCmp
  return String(a.title || '').localeCompare(String(b.title || ''))
}

export function StudyView({ rememberLastOpen = true, resetTick = 0 }) {
  const timeFormat = useTimeFormat()
  useCheckboxStyle()
  const now = new Date()
  const curYear = now.getFullYear()
  const curMonth = now.getMonth()
  const todayKey = getTodayDateKey(now)

  const [activeSubTab, setActiveSubTab] = useState(() =>
    rememberLastOpen ? loadSavedSubTab() : DEFAULT_SUBTAB,
  )
  const [studyData, setStudyData] = useState(createEmptyStudyData)
  const [hydrated, setHydrated] = useState(false)
  const [saveSeq, setSaveSeq] = useState(0)
  const idbHydrated = useRef(false)
  const lastResetTick = useRef(resetTick)

  const [view, setView] = useState({ year: curYear, month: curMonth })
  const [selectedDateKey, setSelectedDateKey] = useState(todayKey)
  const [picker, setPicker] = useState(null)
  const [examDialog, setExamDialog] = useState(null)
  const [classesModalOpen, setClassesModalOpen] = useState(false)
  const [studyMenu, setStudyMenu] = useState(null)
  const [showItemForm, setShowItemForm] = useState(false)
  const [itemDraft, setItemDraft] = useState({ title: '', subject: '', time: '' })

  const studyContextTrigger = useItemContextTrigger((x, y, payload) => {
    setStudyMenu({ x, y, openedAt: Date.now(), ...payload })
  })

  useEffect(() => {
    let active = true
    loadStudyData().then((saved) => {
      if (!active) return
      setStudyData(saved)
      idbHydrated.current = true
      setHydrated(true)
    })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (saveSeq === 0 || !idbHydrated.current) return
    saveStudyData(studyData)
  }, [saveSeq, studyData])

  useEffect(() => {
    if (!hydrated) return
    try {
      if (rememberLastOpen) {
        localStorage.setItem(STUDY_SUBTAB_KEY, activeSubTab)
      }
    } catch {
      /* Ignore storage restrictions. */
    }
  }, [activeSubTab, hydrated, rememberLastOpen])

  useEffect(() => {
    if (resetTick !== lastResetTick.current) {
      lastResetTick.current = resetTick
      if (!rememberLastOpen) {
        const freshNow = new Date()
        setActiveSubTab(DEFAULT_SUBTAB)
        setView({ year: freshNow.getFullYear(), month: freshNow.getMonth() })
        setSelectedDateKey(getTodayDateKey(freshNow))
        setPicker(null)
        setExamDialog(null)
        setClassesModalOpen(false)
        setStudyMenu(null)
        setShowItemForm(false)
      }
    }
  }, [resetTick, rememberLastOpen])

  useEffect(() => {
    if (!picker) return undefined
    const closePicker = () => setPicker(null)
    const onKey = (event) => {
      if (event.key === 'Escape') closePicker()
    }
    window.addEventListener('click', closePicker)
    window.addEventListener('keydown', onKey)
    window.addEventListener('scroll', closePicker, true)
    return () => {
      window.removeEventListener('click', closePicker)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', closePicker, true)
    }
  }, [picker])

  useEffect(() => {
    if (!examDialog) return undefined
    const onKey = (event) => {
      if (event.key === 'Escape') setExamDialog(null)
    }
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = ''
      window.removeEventListener('keydown', onKey)
    }
  }, [examDialog])

  function mutateStudyData(updater) {
    if (!hydrated) return
    setStudyData((prev) => updater(prev))
    setSaveSeq((n) => n + 1)
  }

  function handleSelectSubTab(nextId) {
    setActiveSubTab(nextId)
    try {
      localStorage.setItem(STUDY_SUBTAB_KEY, nextId)
    } catch {
      /* Ignore storage restrictions. */
    }
  }

  const classes = studyData.classes
  const exams = studyData.exams
  const studyItems = studyData.studyItems
  const checklist = studyData.checklist
  const checklistOrder = studyData.checklistOrder
  const notes = studyData.notes
  const timetable = studyData.timetable

  const examsByDate = useMemo(() => {
    const map = new Map()
    for (const exam of exams) {
      if (!exam.date) continue
      const bucket = map.get(exam.date) ?? []
      bucket.push(exam)
      map.set(exam.date, bucket)
    }
    for (const list of map.values()) {
      list.sort(compareByDateAndTime)
    }
    return map
  }, [exams])

  const itemsByDate = useMemo(() => {
    const map = new Map()
    for (const item of studyItems) {
      if (!item.date) continue
      const bucket = map.get(item.date) ?? []
      bucket.push(item)
      map.set(item.date, bucket)
    }
    for (const list of map.values()) {
      list.sort(compareByDateAndTime)
    }
    return map
  }, [studyItems])

  const tasksByDate = useMemo(() => {
    const map = new Map()
    for (const task of checklist) {
      if (!task.dueDate) continue
      const bucket = map.get(task.dueDate) ?? []
      bucket.push(task)
      map.set(task.dueDate, bucket)
    }
    return map
  }, [checklist])

  const subjectSuggestions = useMemo(() => {
    const ordered = []
    const seen = new Set()
    const push = (val) => {
      const clean = String(val || '').trim()
      if (!clean) return
      const key = clean.toLowerCase()
      if (seen.has(key)) return
      seen.add(key)
      ordered.push(clean)
    }
    for (const cls of classes) push(cls.name)
    const extras = []
    for (const exam of exams) extras.push(exam.subject)
    for (const item of studyItems) extras.push(item.subject)
    for (const task of checklist) extras.push(task.subject)
    for (const note of notes) extras.push(note.subject)
    for (const block of timetable) extras.push(block.subject)
    extras
      .filter((s) => String(s || '').trim())
      .sort((a, b) => String(a).localeCompare(String(b)))
      .forEach(push)
    return ordered
  }, [classes, exams, studyItems, checklist, notes, timetable])

  const { upcomingExams, pastExams } = useMemo(() => {
    const refDate = parseDateKey(todayKey) || new Date()
    const upcoming = []
    const past = []
    for (const exam of exams) {
      const diff = getDaysUntil(exam.date, refDate)
      if (diff !== null && diff < 0) past.push(exam)
      else upcoming.push(exam)
    }
    upcoming.sort(compareByDateAndTime)
    past.sort((a, b) => compareByDateAndTime(b, a))
    return { upcomingExams: upcoming, pastExams: past }
  }, [exams, todayKey])

  const nextExam = upcomingExams[0] ?? null
  const nextExamCountdown = nextExam ? formatCountdown(getDaysUntil(nextExam.date, now)) : null

  const viewYear = view.year
  const viewMonth = view.month
  const isCurrentMonth = viewYear === curYear && viewMonth === curMonth
  const monthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-`
  const monthLabel = new Date(viewYear, viewMonth, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  })
  const monthName = new Date(viewYear, viewMonth, 1).toLocaleDateString('en-US', {
    month: 'long',
  })
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate()
  const firstWeekday = new Date(viewYear, viewMonth, 1).getDay()
  const leadingBlanks = Array.from({ length: firstWeekday }, (_, idx) => idx)
  const monthDays = Array.from({ length: daysInMonth }, (_, idx) => idx + 1)

  const monthExamCount = exams.filter((exam) => exam.date?.startsWith(monthPrefix)).length
  const monthItemCount = studyItems.filter((item) => item.date?.startsWith(monthPrefix)).length
  const monthDueTaskCount = checklist.filter((task) => task.dueDate?.startsWith(monthPrefix)).length

  const selectedDayExams = examsByDate.get(selectedDateKey) ?? []
  const selectedDayItems = itemsByDate.get(selectedDateKey) ?? []
  const selectedDayTasks = tasksByDate.get(selectedDateKey) ?? []

  const yearOptions = Array.from({ length: 9 }, (_, idx) => curYear - 2 + idx)

  function shiftMonth(delta) {
    setView((prev) => {
      const next = new Date(prev.year, prev.month + delta, 1)
      return { year: next.getFullYear(), month: next.getMonth() }
    })
    setPicker(null)
  }

  function pickMonth(monthIdx) {
    setView((prev) => ({ ...prev, month: monthIdx }))
    setPicker(null)
  }

  function pickYear(year) {
    setView((prev) => ({ ...prev, year }))
    setPicker(null)
  }

  function jumpToDate(dateStr) {
    const parsed = parseDateKey(dateStr)
    if (!parsed) return
    setView({ year: parsed.getFullYear(), month: parsed.getMonth() })
    setSelectedDateKey(dateStr)
    setStudyMenu(null)
    setPicker(null)
  }

  function goToToday() {
    setView({ year: curYear, month: curMonth })
    setSelectedDateKey(todayKey)
    setPicker(null)
  }

  function openAddExamDialog(defaultDate = selectedDateKey) {
    setStudyMenu(null)
    const firstClass = classes[0] ?? null
    setExamDialog({
      mode: 'add',
      id: null,
      classSelect: firstClass ? `cls:${firstClass.id}` : '__custom__',
      subject: firstClass ? firstClass.name : '',
      title: '',
      date: parseDateKey(defaultDate) ? defaultDate : todayKey,
      time: '',
      notes: '',
    })
  }

  function openEditExamDialog(exam) {
    setStudyMenu(null)
    const matchedClass = resolveStudyClass(exam, classes)
    setExamDialog({
      mode: 'edit',
      id: exam.id,
      classSelect: matchedClass ? `cls:${matchedClass.id}` : '__custom__',
      subject: matchedClass ? matchedClass.name : exam.subject || '',
      title: exam.title || '',
      date: exam.date || todayKey,
      time: exam.time || '',
      notes: exam.notes || '',
    })
  }

  function handleSaveExam(event) {
    event.preventDefault()
    if (!examDialog) return
    let classId = ''
    let cleanSubject = ''
    if (examDialog.classSelect?.startsWith('cls:')) {
      const targetId = examDialog.classSelect.slice(4)
      const matched = classes.find((cls) => cls.id === targetId)
      if (matched) {
        classId = matched.id
        cleanSubject = matched.name
      }
    } else {
      cleanSubject = examDialog.subject.trim()
    }
    const cleanTitle = examDialog.title.trim()
    const cleanDate = examDialog.date.trim()
    if (!cleanSubject || !cleanTitle || !parseDateKey(cleanDate)) return

    const timestamp = new Date().toISOString()
    if (examDialog.mode === 'add') {
      const created = {
        id: uid('exam'),
        classId,
        subject: cleanSubject,
        title: cleanTitle,
        date: cleanDate,
        time: examDialog.time.trim(),
        notes: examDialog.notes.trim(),
        createdAt: timestamp,
        updatedAt: timestamp,
      }
      mutateStudyData((prev) => ({
        ...prev,
        exams: [...prev.exams, created],
      }))
    } else {
      mutateStudyData((prev) => ({
        ...prev,
        exams: prev.exams.map((item) =>
          item.id === examDialog.id
            ? {
                ...item,
                classId,
                subject: cleanSubject,
                title: cleanTitle,
                date: cleanDate,
                time: examDialog.time.trim(),
                notes: examDialog.notes.trim(),
                updatedAt: timestamp,
              }
            : item,
        ),
      }))
    }

    jumpToDate(cleanDate)
    setExamDialog(null)
  }

  function handleDeleteExam(examId) {
    mutateStudyData((prev) => ({
      ...prev,
      exams: prev.exams.filter((item) => item.id !== examId),
    }))
    setStudyMenu(null)
  }

  function handleAddStudyItem(event) {
    event.preventDefault()
    const cleanTitle = itemDraft.title.trim()
    if (!cleanTitle) return

    const created = {
      id: uid('study'),
      date: selectedDateKey,
      title: cleanTitle,
      subject: itemDraft.subject.trim(),
      time: itemDraft.time.trim(),
      status: 'todo',
      done: false,
      createdAt: new Date().toISOString(),
    }
    mutateStudyData((prev) => ({
      ...prev,
      studyItems: [...prev.studyItems, created],
    }))
    setItemDraft({ title: '', subject: '', time: '' })
    setShowItemForm(false)
  }

  function handleToggleStudyItem(itemId) {
    mutateStudyData((prev) => ({
      ...prev,
      studyItems: prev.studyItems.map((item) => {
        if (item.id !== itemId) return item
        const nextStatus = nextCheckboxState(getTaskCheckboxState(item), '3-state')
        return { ...item, status: nextStatus, done: nextStatus === 'complete' }
      }),
    }))
  }

  function handleDeleteStudyItem(itemId) {
    mutateStudyData((prev) => ({
      ...prev,
      studyItems: prev.studyItems.filter((item) => item.id !== itemId),
    }))
  }

  function handleAddClass({ name, icon, color }) {
    const timestamp = new Date().toISOString()
    const created = {
      id: uid('cls'),
      name,
      icon: normalizeStudyIcon(icon),
      color: normalizeStudyColor(color),
      createdAt: timestamp,
      updatedAt: timestamp,
    }
    mutateStudyData((prev) => ({
      ...prev,
      classes: [...prev.classes, created],
    }))
  }

  function handleUpdateClass(classId, { name, icon, color }) {
    const timestamp = new Date().toISOString()
    const cleanIcon = normalizeStudyIcon(icon)
    const cleanColor = normalizeStudyColor(color)
    mutateStudyData((prev) => ({
      ...prev,
      classes: prev.classes.map((cls) =>
        cls.id === classId
          ? { ...cls, name, icon: cleanIcon, color: cleanColor, updatedAt: timestamp }
          : cls,
      ),
      exams: prev.exams.map((item) =>
        item.classId === classId ? { ...item, subject: name } : item,
      ),
      checklist: prev.checklist.map((item) =>
        item.classId === classId ? { ...item, subject: name } : item,
      ),
      notes: prev.notes.map((item) =>
        item.classId === classId ? { ...item, subject: name } : item,
      ),
      timetable: prev.timetable.map((item) =>
        item.classId === classId ? { ...item, subject: name, color: cleanColor } : item,
      ),
    }))
  }

  function handleDeleteClass(classId) {
    mutateStudyData((prev) => ({
      ...prev,
      classes: prev.classes.filter((cls) => cls.id !== classId),
      exams: prev.exams.map((item) => (item.classId === classId ? { ...item, classId: '' } : item)),
      checklist: prev.checklist.map((item) =>
        item.classId === classId ? { ...item, classId: '' } : item,
      ),
      notes: prev.notes.map((item) => (item.classId === classId ? { ...item, classId: '' } : item)),
      timetable: prev.timetable.map((item) =>
        item.classId === classId ? { ...item, classId: '' } : item,
      ),
    }))
  }

  function handleAddTask({ title, classId = '', subject = '', dueDate = '', priority = 'none' }) {
    const timestamp = new Date().toISOString()
    const created = {
      id: uid('task'),
      title,
      classId,
      subject,
      dueDate,
      priority: normalizePriority(priority),
      status: 'todo',
      done: false,
      createdAt: timestamp,
      updatedAt: timestamp,
    }
    mutateStudyData((prev) => {
      const existingIds = prev.checklist.map((t) => t.id)
      const baseOrder = [
        ...prev.checklistOrder.filter((id) => existingIds.includes(id)),
        ...existingIds.filter((id) => !prev.checklistOrder.includes(id)),
      ]
      return {
        ...prev,
        checklist: [created, ...prev.checklist],
        checklistOrder: [created.id, ...baseOrder],
      }
    })
  }

  function handleUpdateTask(
    taskId,
    { title, classId = '', subject = '', dueDate = '', priority = 'none' },
  ) {
    const timestamp = new Date().toISOString()
    mutateStudyData((prev) => ({
      ...prev,
      checklist: prev.checklist.map((task) =>
        task.id === taskId
          ? {
              ...task,
              title,
              classId,
              subject,
              dueDate,
              priority: normalizePriority(priority),
              updatedAt: timestamp,
            }
          : task,
      ),
    }))
  }

  function handleToggleTask(taskId) {
    const timestamp = new Date().toISOString()
    mutateStudyData((prev) => ({
      ...prev,
      checklist: prev.checklist.map((task) => {
        if (task.id !== taskId) return task
        const nextStatus = nextCheckboxState(getTaskCheckboxState(task), '3-state')
        return {
          ...task,
          status: nextStatus,
          done: nextStatus === 'complete',
          updatedAt: timestamp,
        }
      }),
    }))
  }

  function handleDeleteTask(taskId) {
    mutateStudyData((prev) => ({
      ...prev,
      checklist: prev.checklist.filter((task) => task.id !== taskId),
      checklistOrder: prev.checklistOrder.filter((id) => id !== taskId),
    }))
  }

  function handleReorderTasks(sourceId, targetId, mode = 'move') {
    if (!sourceId || !targetId || sourceId === targetId) return
    mutateStudyData((prev) => {
      const allIds = prev.checklist.map((t) => t.id)
      const order = [
        ...prev.checklistOrder.filter((id) => allIds.includes(id)),
        ...allIds.filter((id) => !prev.checklistOrder.includes(id)),
      ]
      const fromIdx = order.indexOf(sourceId)
      const toIdx = order.indexOf(targetId)
      if (fromIdx === -1 || toIdx === -1) return prev
      if (mode === 'swap') {
        ;[order[fromIdx], order[toIdx]] = [order[toIdx], order[fromIdx]]
      } else {
        order.splice(fromIdx, 1)
        order.splice(toIdx, 0, sourceId)
      }
      return {
        ...prev,
        checklistOrder: order,
      }
    })
  }

  function handleAddNote({ title, classId = '', subject = '', body }) {
    const timestamp = new Date().toISOString()
    const created = {
      id: uid('note'),
      title,
      classId,
      subject,
      body,
      createdAt: timestamp,
      updatedAt: timestamp,
    }
    mutateStudyData((prev) => ({
      ...prev,
      notes: [created, ...prev.notes],
    }))
  }

  function handleUpdateNote(noteId, { title, classId = '', subject = '', body }) {
    const timestamp = new Date().toISOString()
    mutateStudyData((prev) => ({
      ...prev,
      notes: prev.notes.map((note) =>
        note.id === noteId
          ? { ...note, title, classId, subject, body, updatedAt: timestamp }
          : note,
      ),
    }))
  }

  function handleDeleteNote(noteId) {
    mutateStudyData((prev) => ({
      ...prev,
      notes: prev.notes.filter((note) => note.id !== noteId),
    }))
  }

  function handleAddBlock({ classId = '', subject, day, startTime, endTime, note, color }) {
    const timestamp = new Date().toISOString()
    const created = {
      id: uid('block'),
      classId,
      subject,
      day,
      startTime,
      endTime,
      note,
      color,
      createdAt: timestamp,
      updatedAt: timestamp,
    }
    mutateStudyData((prev) => ({
      ...prev,
      timetable: [...prev.timetable, created],
    }))
  }

  function handleUpdateBlock(
    blockId,
    { classId = '', subject, day, startTime, endTime, note, color },
  ) {
    const timestamp = new Date().toISOString()
    mutateStudyData((prev) => ({
      ...prev,
      timetable: prev.timetable.map((block) =>
        block.id === blockId
          ? { ...block, classId, subject, day, startTime, endTime, note, color, updatedAt: timestamp }
          : block,
      ),
    }))
  }

  function handleDeleteBlock(blockId) {
    mutateStudyData((prev) => ({
      ...prev,
      timetable: prev.timetable.filter((block) => block.id !== blockId),
    }))
  }

  function renderExamCard(exam, { compact = false } = {}) {
    const examClass = resolveStudyClass(exam, classes)
    const daysDiff = getDaysUntil(exam.date, now)
    const countdown = formatCountdown(daysDiff)
    const formattedTime = formatClockString(exam.time, timeFormat)

    return (
      <article
        key={exam.id}
        className={`study-exam-card study-context-target${countdown.tone === 'past' ? ' is-past' : ''}${compact ? ' is-compact' : ''}`}
        title="Right-click (or press and hold on touch) to edit or delete"
        {...studyContextTrigger.getHandlers({ kind: 'exam', target: exam, compact })}
      >
        <div className="study-exam-badges">
          <ClassBadge studyClass={examClass} fallbackLabel={exam.subject} iconSize={14} />
          <span className={`tag study-countdown is-${countdown.tone}`}>{countdown.label}</span>
        </div>

        <h3 className="study-exam-title">{exam.title}</h3>

        <div className="study-exam-meta">
          {!compact ? (
            <button
              type="button"
              className="study-date-link"
              title="Jump to this date on the calendar"
              onClick={() => jumpToDate(exam.date)}
            >
              {formatShortDate(exam.date)}
              {formattedTime ? ` · ${formattedTime}` : ''}
            </button>
          ) : (
            <span className="muted">
              {formattedTime || 'All day'}
            </span>
          )}
        </div>

        {exam.notes && <p className="study-exam-notes muted">{exam.notes}</p>}
      </article>
    )
  }

  return (
    <>
      <PixelWindow title="study_hub.exe">
        <div className="lists-header study-header">
          <div>
            <h2 className="progress">
              <PixelCalendar />
              Study Hub
            </h2>
            <p className="muted">
              Track exam dates, study checklists, quick notes, and your weekly timetable.
            </p>
          </div>
          <div className="tool-group">
            <button
              type="button"
              className="pixel-btn"
              disabled={!hydrated}
              onClick={() => setClassesModalOpen(true)}
            >
              ✿ Classes ({classes.length})
            </button>
            {activeSubTab === 'calendar' && (
              <button
                type="button"
                className="pixel-btn"
                disabled={!hydrated}
                onClick={() => openAddExamDialog(selectedDateKey)}
              >
                + Add Exam
              </button>
            )}
          </div>
        </div>

        <div className="study-subtab-bar">
          <div className="btn-segment" role="tablist" aria-label="Study sections">
            {STUDY_SUBTABS.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                className="pixel-btn"
                aria-selected={activeSubTab === item.id}
                aria-pressed={activeSubTab === item.id}
                onClick={() => handleSelectSubTab(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {activeSubTab === 'calendar' && (
          <>
            <div className="tracker-stats">
              <div className="stat-box">
                <span className="muted">Upcoming Exams</span>
                <strong>{upcomingExams.length}</strong>
              </div>
              <div className="stat-box">
                <span className="muted">Next Exam</span>
                <strong className="study-stat-text">
                  {nextExamCountdown ? nextExamCountdown.label : 'None'}
                </strong>
              </div>
              <div className="stat-box">
                <span className="muted">{monthName} Events</span>
                <strong>{monthExamCount + monthItemCount + monthDueTaskCount}</strong>
              </div>
              <div className="stat-box">
                <span className="muted">Study Items</span>
                <strong>{studyItems.length + checklist.length}</strong>
              </div>
            </div>

            <div className="study-calendar-layout">
              <div className="study-calendar-col">
                <div className="shelf-controls-panel study-nav-panel">
                  <div className="shelf-control-row">
                    <div className="shelf-control-group">
                      <div
                        className="btn-segment tracker-nav-segment"
                        role="group"
                        aria-label="Calendar navigation"
                      >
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
                            aria-label={`${monthName} — click to pick a month`}
                            aria-expanded={picker === 'month'}
                            aria-pressed={picker === 'month'}
                            aria-haspopup="menu"
                            onClick={() => setPicker((open) => (open === 'month' ? null : 'month'))}
                          >
                            {monthName} ▾
                          </button>

                          {picker === 'month' && (
                            <div
                              className="genre-popover month-picker"
                              role="menu"
                              aria-label="Pick a month"
                            >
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
                            aria-label={`${viewYear} — click to pick a year`}
                            aria-expanded={picker === 'year'}
                            aria-pressed={picker === 'year'}
                            aria-haspopup="menu"
                            onClick={() => setPicker((open) => (open === 'year' ? null : 'year'))}
                          >
                            {viewYear} ▾
                          </button>

                          {picker === 'year' && (
                            <div
                              className="genre-popover year-picker"
                              role="menu"
                              aria-label="Pick a year"
                            >
                              <div className="year-picker-list">
                                {yearOptions.map((year) => (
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

                      {(!isCurrentMonth || selectedDateKey !== todayKey) && (
                        <button
                          type="button"
                          className="pixel-btn shelf-compact-btn"
                          onClick={goToToday}
                        >
                          Today
                        </button>
                      )}
                    </div>

                    <div className="study-legend" aria-label="Calendar legend">
                      <span className="study-legend-chip is-exam">★ Exam</span>
                      <span className="study-legend-chip is-item">• Study item</span>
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

                <div
                  className="tracker-grid study-cal-grid"
                  role="grid"
                  aria-label={`Study calendar for ${monthLabel}`}
                >
                  {leadingBlanks.map((blank) => (
                    <div key={`blank-${blank}`} className="day-blank" aria-hidden="true" />
                  ))}
                  {monthDays.map((day) => {
                    const dateKey = toDateKey(viewYear, viewMonth, day)
                    const dayExams = examsByDate.get(dateKey) ?? []
                    const dayItems = itemsByDate.get(dateKey) ?? []
                    const dayTasks = tasksByDate.get(dateKey) ?? []
                    const totalStudyMarkers = dayItems.length + dayTasks.length
                    const hasExam = dayExams.length > 0
                    const hasItem = totalStudyMarkers > 0
                    const isToday = dateKey === todayKey
                    const isSelected = dateKey === selectedDateKey

                    const summaryParts = []
                    if (hasExam) {
                      summaryParts.push(
                        `${dayExams.length} ${dayExams.length === 1 ? 'exam' : 'exams'}`,
                      )
                    }
                    if (hasItem) {
                      summaryParts.push(
                        `${totalStudyMarkers} ${totalStudyMarkers === 1 ? 'study item' : 'study items'}`,
                      )
                    }

                    return (
                      <button
                        key={dateKey}
                        type="button"
                        className={`day-cell study-day-cell${hasExam ? ' study-has-exam' : hasItem ? ' study-has-item' : ''}${isToday ? ' today' : ''}`}
                        aria-pressed={isSelected}
                        aria-label={`${formatShortDate(dateKey)}${isToday ? ' (Today)' : ''}${summaryParts.length > 0 ? `: ${summaryParts.join(', ')}` : ': No events'}`}
                        onClick={() => {
                          setSelectedDateKey(dateKey)
                          setStudyMenu(null)
                        }}
                      >
                        <span className="day-num">{day}</span>
                        {hasExam || hasItem ? (
                          <span className="study-day-markers">
                            {hasExam && <span className="study-day-pill">★ {dayExams.length}</span>}
                            {hasItem && (
                              <span className="study-day-pill">• {totalStudyMarkers}</span>
                            )}
                          </span>
                        ) : (
                          <span className="day-mins" aria-hidden="true">
                            —
                          </span>
                        )}
                      </button>
                    )
                  })}
                </div>

                <section className="study-day-panel" aria-label="Selected day details">
                  <div className="study-panel-header">
                    <div className="study-day-heading">
                      <h3>{formatDateHeading(selectedDateKey)}</h3>
                      {selectedDateKey === todayKey && (
                        <span className="tag shelf-count-tag">Today</span>
                      )}
                    </div>
                    <div className="tool-group">
                      <button
                        type="button"
                        className="pixel-btn mini-btn"
                        disabled={!hydrated}
                        onClick={() => openAddExamDialog(selectedDateKey)}
                      >
                        + Exam
                      </button>
                      <button
                        type="button"
                        className="pixel-btn mini-btn"
                        disabled={!hydrated}
                        aria-pressed={showItemForm}
                        onClick={() => setShowItemForm((open) => !open)}
                      >
                        + Study Item
                      </button>
                    </div>
                  </div>

                  {showItemForm && (
                    <form className="study-item-form" onSubmit={handleAddStudyItem}>
                      <div className="study-item-form-grid">
                        <label className="book-edit-field">
                          <span className="muted">Study item *</span>
                          <input
                            type="text"
                            className="pixel-input"
                            placeholder="e.g. Review Chapter 4 flashcards"
                            value={itemDraft.title}
                            onChange={(event) =>
                              setItemDraft((prev) => ({ ...prev, title: event.target.value }))
                            }
                            autoFocus
                            required
                          />
                        </label>
                        <label className="book-edit-field">
                          <span className="muted">Subject</span>
                          <input
                            type="text"
                            className="pixel-input"
                            list="study-subject-suggestions"
                            placeholder="e.g. Biology"
                            value={itemDraft.subject}
                            onChange={(event) =>
                              setItemDraft((prev) => ({ ...prev, subject: event.target.value }))
                            }
                          />
                        </label>
                        <label className="book-edit-field">
                          <span className="muted">Time</span>
                          <input
                            type="time"
                            className="pixel-input"
                            value={itemDraft.time}
                            onChange={(event) =>
                              setItemDraft((prev) => ({ ...prev, time: event.target.value }))
                            }
                          />
                        </label>
                      </div>
                      <div className="modal-actions">
                        <button type="submit" className="pixel-btn mini-btn">
                          ♥ Save Item
                        </button>
                        <button
                          type="button"
                          className="pixel-btn mini-btn"
                          onClick={() => setShowItemForm(false)}
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  )}

                  {selectedDayExams.length === 0 &&
                  selectedDayItems.length === 0 &&
                  selectedDayTasks.length === 0 ? (
                    <p className="muted study-empty">
                      No exams or study items scheduled for this day yet.
                    </p>
                  ) : (
                    <div className="study-day-events">
                      {selectedDayExams.length > 0 && (
                        <div className="study-day-group">
                          <p className="study-group-label muted">
                            Exams ({selectedDayExams.length})
                          </p>
                          <div className="study-exam-list">
                            {selectedDayExams.map((exam) =>
                              renderExamCard(exam, { compact: true }),
                            )}
                          </div>
                        </div>
                      )}

                      {selectedDayTasks.length > 0 && (
                        <div className="study-day-group">
                          <p className="study-group-label muted">
                            Checklist Tasks Due ({selectedDayTasks.length})
                          </p>
                          <div className="study-items-list">
                            {selectedDayTasks.map((task) => {
                              const taskClass = resolveStudyClass(task, classes)
                              const taskPriority = normalizePriority(task.priority)
                              const taskState = getTaskCheckboxState(task)
                              const isDone = taskState === 'complete'
                              const isInProgress = taskState === 'in_progress'
                              const nextLabel = checkboxStateLabel(nextCheckboxState(taskState, '3-state'))
                              return (
                                <div
                                  key={task.id}
                                  className={`study-item-row study-context-target${isDone ? ' is-done' : ''}${isInProgress ? ' is-in-progress' : ''}`}
                                  title="Right-click (or press and hold on touch) for actions"
                                  {...studyContextTrigger.getHandlers({ kind: 'task', target: task })}
                                >
                                  <button
                                    type="button"
                                    role="checkbox"
                                    className={`pixel-btn mini-btn study-check-btn is-${taskState}`}
                                    aria-checked={isDone ? 'true' : isInProgress ? 'mixed' : 'false'}
                                    aria-label={`${task.title}: ${checkboxStateLabel(taskState)} — click to mark ${nextLabel}`}
                                    title={`${checkboxStateLabel(taskState)} — click to mark ${nextLabel}`}
                                    onClick={() => handleToggleTask(task.id)}
                                  >
                                    <PixelCheckboxIcon state={taskState} size={18} />
                                  </button>
                                  <div className="study-item-copy">
                                    <span className="study-item-title">{task.title}</span>
                                    {(isInProgress || taskClass || task.subject || taskPriority !== 'none') && (
                                      <div className="study-task-tags">
                                        {isInProgress && (
                                          <span className="tag study-in-progress-tag">In Progress</span>
                                        )}
                                        <ClassBadge
                                          studyClass={taskClass}
                                          fallbackLabel={task.subject}
                                          iconSize={13}
                                        />
                                        <PriorityBadge priority={taskPriority} />
                                      </div>
                                    )}
                                  </div>
                                </div>
                              )
                            })}
                          </div>
                        </div>
                      )}

                      {selectedDayItems.length > 0 && (
                        <div className="study-day-group">
                          <p className="study-group-label muted">
                            Study Items ({selectedDayItems.length})
                          </p>
                          <div className="study-items-list">
                            {selectedDayItems.map((item) => {
                              const formattedTime = formatClockString(item.time, timeFormat)
                              const itemState = getTaskCheckboxState(item)
                              const isDone = itemState === 'complete'
                              const isInProgress = itemState === 'in_progress'
                              const nextLabel = checkboxStateLabel(nextCheckboxState(itemState, '3-state'))
                              return (
                                <div
                                  key={item.id}
                                  className={`study-item-row study-context-target${isDone ? ' is-done' : ''}${isInProgress ? ' is-in-progress' : ''}`}
                                  title="Right-click (or press and hold on touch) to update or delete"
                                  {...studyContextTrigger.getHandlers({ kind: 'item', target: item })}
                                >
                                  <button
                                    type="button"
                                    role="checkbox"
                                    className={`pixel-btn mini-btn study-check-btn is-${itemState}`}
                                    aria-checked={isDone ? 'true' : isInProgress ? 'mixed' : 'false'}
                                    aria-label={`${item.title}: ${checkboxStateLabel(itemState)} — click to mark ${nextLabel}`}
                                    title={`${checkboxStateLabel(itemState)} — click to mark ${nextLabel}`}
                                    onClick={() => handleToggleStudyItem(item.id)}
                                  >
                                    <PixelCheckboxIcon state={itemState} size={18} />
                                  </button>
                                  <div className="study-item-copy">
                                    <span className="study-item-title">{item.title}</span>
                                    {(isInProgress || item.subject || formattedTime) && (
                                      <span className="muted study-item-meta">
                                        {[isInProgress ? 'In Progress' : '', item.subject, formattedTime]
                                          .filter(Boolean)
                                          .join(' · ')}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              )
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </section>
              </div>

              <aside className="study-exams-panel" aria-label="Exam Dates">
                <div className="study-panel-header">
                  <div className="study-day-heading">
                    <h3>Exam Dates</h3>
                    <span className="tag shelf-count-tag">{exams.length}</span>
                  </div>
                  <button
                    type="button"
                    className="pixel-btn mini-btn"
                    disabled={!hydrated}
                    onClick={() => openAddExamDialog(selectedDateKey)}
                  >
                    + Add
                  </button>
                </div>

                {exams.length > 0 && (
                  <p className="muted shelves-hint">
                    Tip: Right-click (or press and hold on touch) any exam or study item to edit or delete it.
                  </p>
                )}

                {exams.length === 0 ? (
                  <p className="muted study-empty">
                    No exams added yet. Click &ldquo;+ Add Exam&rdquo; to track exam dates and
                    countdowns.
                  </p>
                ) : (
                  <div className="study-exam-sections">
                    {upcomingExams.length > 0 && (
                      <div className="study-exam-list">
                        {upcomingExams.map((exam) => renderExamCard(exam))}
                      </div>
                    )}

                    {pastExams.length > 0 && (
                      <div className="study-past-section">
                        <p className="study-group-label muted">
                          Past Exams ({pastExams.length})
                        </p>
                        <div className="study-exam-list">
                          {pastExams.map((exam) => renderExamCard(exam))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </aside>
            </div>
          </>
        )}

        {activeSubTab === 'checklist' && (
          <StudyChecklistNotes
            classes={classes}
            tasks={checklist}
            checklistOrder={checklistOrder}
            notes={notes}
            hydrated={hydrated}
            subjectSuggestionsId="study-subject-suggestions"
            onOpenClassesModal={() => setClassesModalOpen(true)}
            onAddTask={handleAddTask}
            onUpdateTask={handleUpdateTask}
            onToggleTask={handleToggleTask}
            onDeleteTask={handleDeleteTask}
            onReorderTasks={handleReorderTasks}
            onAddNote={handleAddNote}
            onUpdateNote={handleUpdateNote}
            onDeleteNote={handleDeleteNote}
          />
        )}

        {activeSubTab === 'timetable' && (
          <StudyTimetable
            classes={classes}
            blocks={timetable}
            hydrated={hydrated}
            subjectSuggestionsId="study-subject-suggestions"
            onOpenClassesModal={() => setClassesModalOpen(true)}
            onAddBlock={handleAddBlock}
            onUpdateBlock={handleUpdateBlock}
            onDeleteBlock={handleDeleteBlock}
          />
        )}

        {activeSubTab === 'timer' && (
          <StudyTimer subjects={subjectSuggestions} tasks={checklist} />
        )}
      </PixelWindow>

      <datalist id="study-subject-suggestions">
        {subjectSuggestions.map((subject) => (
          <option key={subject} value={subject} />
        ))}
      </datalist>

      {studyMenu && (
        <PixelContextMenu
          x={studyMenu.x}
          y={studyMenu.y}
          openedAt={studyMenu.openedAt}
          ariaLabel="Study item actions"
          onClose={() => setStudyMenu(null)}
        >
          {studyMenu.kind === 'exam' ? (
            <>
              {!studyMenu.compact && (
                <button
                  type="button"
                  role="menuitem"
                  className="context-item"
                  onClick={() => jumpToDate(studyMenu.target.date)}
                >
                  <PixelCalendar /> Jump to date
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                className="context-item"
                onClick={() => openEditExamDialog(studyMenu.target)}
              >
                <PixelPencil /> Edit exam
              </button>
              <ContextDeleteItem
                label="Delete exam"
                confirmLabel="Delete this exam?"
                onConfirm={() => {
                  handleDeleteExam(studyMenu.target.id)
                  setStudyMenu(null)
                }}
              />
            </>
          ) : studyMenu.kind === 'item' ? (
            <>
              <button
                type="button"
                role="menuitem"
                className="context-item"
                onClick={() => {
                  handleToggleStudyItem(studyMenu.target.id)
                  setStudyMenu(null)
                }}
              >
                <PixelCheckboxIcon
                  state={nextCheckboxState(getTaskCheckboxState(studyMenu.target), '3-state')}
                  size={14}
                />
                <span>
                  Mark{' '}
                  {checkboxStateLabel(
                    nextCheckboxState(getTaskCheckboxState(studyMenu.target), '3-state'),
                  )}
                </span>
              </button>
              <ContextDeleteItem
                label="Delete item"
                confirmLabel="Delete this study item?"
                onConfirm={() => {
                  handleDeleteStudyItem(studyMenu.target.id)
                  setStudyMenu(null)
                }}
              />
            </>
          ) : (
            <>
              <button
                type="button"
                role="menuitem"
                className="context-item"
                onClick={() => {
                  handleToggleTask(studyMenu.target.id)
                  setStudyMenu(null)
                }}
              >
                <PixelCheckboxIcon
                  state={nextCheckboxState(getTaskCheckboxState(studyMenu.target), '3-state')}
                  size={14}
                />
                <span>
                  Mark{' '}
                  {checkboxStateLabel(
                    nextCheckboxState(getTaskCheckboxState(studyMenu.target), '3-state'),
                  )}
                </span>
              </button>
              <ContextDeleteItem
                label="Delete task"
                confirmLabel="Delete this task?"
                onConfirm={() => {
                  handleDeleteTask(studyMenu.target.id)
                  setStudyMenu(null)
                }}
              />
            </>
          )}
        </PixelContextMenu>
      )}

      {examDialog && (
        <div className="modal-backdrop" onClick={() => setExamDialog(null)}>
          <div
            className="modal-slot edit-dialog-slot"
            role="dialog"
            aria-modal="true"
            aria-labelledby="study-exam-dialog-title"
            onClick={(event) => event.stopPropagation()}
          >
            <PixelWindow
              title={examDialog.mode === 'add' ? 'add_exam.dlg' : 'edit_exam.dlg'}
              onClose={() => setExamDialog(null)}
            >
              <form className="shelf-dialog-form" onSubmit={handleSaveExam}>
                <h2 id="study-exam-dialog-title">
                  {examDialog.mode === 'add' ? 'Add Exam Date' : 'Edit Exam Date'}
                </h2>

                <div className="book-edit-field">
                  <div className="study-field-head">
                    <span className="muted">Class / Subject *</span>
                    <button
                      type="button"
                      className="study-date-link"
                      onClick={() => setClassesModalOpen(true)}
                    >
                      ✿ Manage Classes
                    </button>
                  </div>
                  <select
                    className="pixel-select"
                    value={examDialog.classSelect}
                    onChange={(event) => {
                      const val = event.target.value
                      if (val.startsWith('cls:')) {
                        const matched = classes.find((cls) => cls.id === val.slice(4))
                        setExamDialog((prev) => ({
                          ...prev,
                          classSelect: val,
                          subject: matched ? matched.name : '',
                        }))
                      } else {
                        setExamDialog((prev) => ({
                          ...prev,
                          classSelect: '__custom__',
                          subject: prev.classSelect.startsWith('cls:') ? '' : prev.subject,
                        }))
                      }
                    }}
                  >
                    {classes.map((cls) => (
                      <option key={cls.id} value={`cls:${cls.id}`}>
                        {cls.name}
                      </option>
                    ))}
                    <option value="__custom__">Custom subject…</option>
                  </select>
                </div>

                {examDialog.classSelect === '__custom__' && (
                  <label className="book-edit-field">
                    <span className="muted">Custom Subject *</span>
                    <input
                      type="text"
                      className="pixel-input"
                      list="study-subject-suggestions"
                      placeholder="e.g. Biology, Calculus, History"
                      value={examDialog.subject}
                      onChange={(event) =>
                        setExamDialog((prev) => ({ ...prev, subject: event.target.value }))
                      }
                      autoFocus
                      required
                    />
                  </label>
                )}

                <label className="book-edit-field">
                  <span className="muted">Exam Title *</span>
                  <input
                    type="text"
                    className="pixel-input"
                    placeholder="e.g. Midterm Exam, Chapter 5 Quiz"
                    value={examDialog.title}
                    onChange={(event) =>
                      setExamDialog((prev) => ({ ...prev, title: event.target.value }))
                    }
                    required
                  />
                </label>

                <div className="study-form-two-col">
                  <label className="book-edit-field">
                    <span className="muted">Date *</span>
                    <input
                      type="date"
                      className="pixel-input"
                      value={examDialog.date}
                      onChange={(event) =>
                        setExamDialog((prev) => ({ ...prev, date: event.target.value }))
                      }
                      required
                    />
                  </label>
                  <label className="book-edit-field">
                    <span className="muted">Time</span>
                    <input
                      type="time"
                      className="pixel-input"
                      value={examDialog.time}
                      onChange={(event) =>
                        setExamDialog((prev) => ({ ...prev, time: event.target.value }))
                      }
                    />
                  </label>
                </div>

                <label className="book-edit-field">
                  <span className="muted">Location / Notes</span>
                  <textarea
                    className="pixel-input book-edit-desc"
                    rows="3"
                    placeholder="e.g. Room 204 · Bring calculator & review chapters 1–4"
                    value={examDialog.notes}
                    onChange={(event) =>
                      setExamDialog((prev) => ({ ...prev, notes: event.target.value }))
                    }
                  />
                </label>

                <div className="modal-actions">
                  <button type="submit" className="pixel-btn">
                    {examDialog.mode === 'add' ? '♥ Add Exam' : '♥ Save Changes'}
                  </button>
                  <button
                    type="button"
                    className="pixel-btn"
                    onClick={() => setExamDialog(null)}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </PixelWindow>
          </div>
        </div>
      )}

      {classesModalOpen && (
        <StudyClassesModal
          classes={classes}
          onClose={() => setClassesModalOpen(false)}
          onAddClass={handleAddClass}
          onUpdateClass={handleUpdateClass}
          onDeleteClass={handleDeleteClass}
        />
      )}
    </>
  )
}
