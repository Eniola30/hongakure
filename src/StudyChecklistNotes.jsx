import { useEffect, useMemo, useState } from 'react'
import { PixelPencil } from './icons.jsx'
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
import {
  ClassBadge,
  PRIORITY_OPTIONS,
  PixelFlag,
  PriorityBadge,
  normalizePriority,
  priorityRank,
  resolveStudyClass,
} from './studyMeta.jsx'
import { formatTimestamp, useTimeFormat } from './timeFormat.js'

const CHECKLIST_SORT_KEY = 'pink-shelf-study-checklist-sort'

const TASK_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'in_progress', label: 'In Progress' },
  { id: 'completed', label: 'Completed' },
]

const DATE_FILTERS = [
  { id: 'all', label: 'All Dates' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'today', label: 'Due Today' },
  { id: 'week', label: 'Next 7 Days' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'none', label: 'No Due Date' },
  { id: 'specific', label: 'Pick Date…' },
]

const SORT_OPTIONS = [
  { id: 'custom', label: 'Custom Order' },
  { id: 'priority', label: 'Priority' },
  { id: 'date', label: 'Due Date' },
  { id: 'class', label: 'Class' },
]

function loadChecklistSort() {
  try {
    const raw = localStorage.getItem(CHECKLIST_SORT_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (
        parsed &&
        SORT_OPTIONS.some((opt) => opt.id === parsed.sortBy) &&
        (parsed.sortDir === 'asc' || parsed.sortDir === 'desc')
      ) {
        return parsed
      }
    }
  } catch {
    /* Fall back to default custom order. */
  }
  return { sortBy: 'custom', sortDir: 'asc' }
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

function getDateDiffDays(dateStr) {
  const target = parseDateKey(dateStr)
  if (!target) return null
  const now = new Date()
  const targetUtc = Date.UTC(target.getFullYear(), target.getMonth(), target.getDate())
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.round((targetUtc - todayUtc) / 86400000)
}

function getDueMeta(dateStr, done) {
  const target = parseDateKey(dateStr)
  if (!target) return null
  const now = new Date()
  const diff = getDateDiffDays(dateStr)
  const shortDate = target.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: target.getFullYear() === now.getFullYear() ? undefined : 'numeric',
  })

  if (done) return { label: `Due ${shortDate}`, tone: 'past' }
  if (diff < 0) return { label: `Overdue · ${shortDate}`, tone: 'today' }
  if (diff === 0) return { label: 'Due today', tone: 'today' }
  if (diff === 1) return { label: 'Due tomorrow', tone: 'soon' }
  if (diff <= 7) return { label: `Due ${shortDate}`, tone: 'soon' }
  return { label: `Due ${shortDate}`, tone: 'upcoming' }
}

function formatEditedTimestamp(isoStr, timeFormat) {
  return formatTimestamp(isoStr, timeFormat, {
    todayPrefix: true,
    separator: ' · ',
    includeYearIfDifferent: true,
  })
}

export function StudyChecklistNotes({
  classes = [],
  tasks,
  checklistOrder = [],
  notes,
  hydrated,
  subjectSuggestionsId,
  onOpenClassesModal,
  onAddTask,
  onUpdateTask,
  onToggleTask,
  onDeleteTask,
  onReorderTasks,
  onAddNote,
  onUpdateNote,
  onDeleteNote,
}) {
  const timeFormat = useTimeFormat()
  useCheckboxStyle()
  const [taskFilter, setTaskFilter] = useState('all')
  const [classFilter, setClassFilter] = useState('all')
  const [dateFilter, setDateFilter] = useState('all')
  const [specificDate, setSpecificDate] = useState('')
  const [priorityFilter, setPriorityFilter] = useState('all')
  const [sortState, setSortState] = useState(loadChecklistSort)

  const [taskDialog, setTaskDialog] = useState(null)
  const [noteDialog, setNoteDialog] = useState(null)
  const [itemMenu, setItemMenu] = useState(null)
  const [expandedNotes, setExpandedNotes] = useState({})
  const [draggingId, setDraggingId] = useState(null)
  const [dragOverId, setDragOverId] = useState(null)

  const itemContextTrigger = useItemContextTrigger((x, y, payload) => {
    setItemMenu({ x, y, openedAt: Date.now(), ...payload })
  })

  useEffect(() => {
    try {
      localStorage.setItem(CHECKLIST_SORT_KEY, JSON.stringify(sortState))
    } catch {
      /* Ignore storage restrictions. */
    }
  }, [sortState])

  useEffect(() => {
    if (!taskDialog && !noteDialog) return undefined
    const onKey = (event) => {
      if (event.key === 'Escape') {
        setTaskDialog(null)
        setNoteDialog(null)
      }
    }
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = ''
      window.removeEventListener('keydown', onKey)
    }
  }, [taskDialog, noteDialog])

  const orderIndexMap = useMemo(() => {
    const map = new Map()
    let idx = 0
    for (const id of checklistOrder) {
      if (!map.has(id)) {
        map.set(id, idx)
        idx += 1
      }
    }
    for (const task of tasks) {
      if (!map.has(task.id)) {
        map.set(task.id, idx)
        idx += 1
      }
    }
    return map
  }, [checklistOrder, tasks])

  const extraTaskSubjects = useMemo(() => {
    const set = new Set()
    for (const task of tasks) {
      const cls = resolveStudyClass(task, classes)
      if (!cls && task.subject?.trim()) {
        set.add(task.subject.trim())
      }
    }
    return [...set].sort((a, b) => a.localeCompare(b))
  }, [tasks, classes])

  const completedCount = tasks.filter((task) => getTaskCheckboxState(task) === 'complete').length
  const inProgressCount = tasks.filter((task) => getTaskCheckboxState(task) === 'in_progress').length
  const activeCount = tasks.length - completedCount

  const visibleTasks = useMemo(() => {
    const filtered = tasks.filter((task) => {
      const taskState = getTaskCheckboxState(task)
      if (taskFilter === 'active' && taskState === 'complete') return false
      if (taskFilter === 'in_progress' && taskState !== 'in_progress') return false
      if (taskFilter === 'completed' && taskState !== 'complete') return false

      const cls = resolveStudyClass(task, classes)
      if (classFilter === 'none') {
        if (cls || task.subject?.trim()) return false
      } else if (classFilter.startsWith('cls:')) {
        const targetId = classFilter.slice(4)
        if (!cls || cls.id !== targetId) return false
      } else if (classFilter.startsWith('subj:')) {
        const targetSubj = classFilter.slice(5).toLowerCase()
        if (cls || String(task.subject || '').trim().toLowerCase() !== targetSubj) return false
      }

      const taskPriority = normalizePriority(task.priority)
      if (priorityFilter !== 'all' && taskPriority !== priorityFilter) return false

      if (dateFilter !== 'all') {
        const diff = getDateDiffDays(task.dueDate)
        if (dateFilter === 'none') {
          if (diff !== null) return false
        } else if (dateFilter === 'overdue') {
          if (diff === null || diff >= 0) return false
        } else if (dateFilter === 'today') {
          if (diff !== 0) return false
        } else if (dateFilter === 'week') {
          if (diff === null || diff < 0 || diff > 7) return false
        } else if (dateFilter === 'upcoming') {
          if (diff === null || diff < 0) return false
        } else if (dateFilter === 'specific' && specificDate) {
          if (task.dueDate !== specificDate) return false
        }
      }

      return true
    })

    const dir = sortState.sortDir === 'desc' ? -1 : 1
    return [...filtered].sort((a, b) => {
      if (sortState.sortBy === 'custom') {
        return (orderIndexMap.get(a.id) ?? 0) - (orderIndexMap.get(b.id) ?? 0)
      }
      if (sortState.sortBy === 'priority') {
        const aRank = priorityRank(a.priority)
        const bRank = priorityRank(b.priority)
        if (aRank !== bRank) {
          if (aRank === 3) return 1
          if (bRank === 3) return -1
          return (aRank - bRank) * dir
        }
      } else if (sortState.sortBy === 'date') {
        const aHas = Boolean(parseDateKey(a.dueDate))
        const bHas = Boolean(parseDateKey(b.dueDate))
        if (aHas !== bHas) return aHas ? -1 : 1
        if (aHas && bHas && a.dueDate !== b.dueDate) {
          return a.dueDate.localeCompare(b.dueDate) * dir
        }
      } else if (sortState.sortBy === 'class') {
        const aLabel = (resolveStudyClass(a, classes)?.name || a.subject || '').trim()
        const bLabel = (resolveStudyClass(b, classes)?.name || b.subject || '').trim()
        const aHas = Boolean(aLabel)
        const bHas = Boolean(bLabel)
        if (aHas !== bHas) return aHas ? -1 : 1
        const cmp = aLabel.localeCompare(bLabel)
        if (cmp !== 0) return cmp * dir
      }
      return (orderIndexMap.get(a.id) ?? 0) - (orderIndexMap.get(b.id) ?? 0)
    })
  }, [
    tasks,
    classes,
    taskFilter,
    classFilter,
    dateFilter,
    specificDate,
    priorityFilter,
    sortState,
    orderIndexMap,
  ])

  const sortedNotes = useMemo(() => {
    return [...notes].sort((a, b) =>
      String(b.updatedAt || b.createdAt || '').localeCompare(
        String(a.updatedAt || a.createdAt || ''),
      ),
    )
  }, [notes])

  const hasExtraFilters =
    classFilter !== 'all' ||
    dateFilter !== 'all' ||
    priorityFilter !== 'all' ||
    taskFilter !== 'all'

  const isCustomSort = sortState.sortBy === 'custom'

  function moveVisibleTask(taskId, delta) {
    const idx = visibleTasks.findIndex((item) => item.id === taskId)
    const targetIdx = idx + delta
    if (idx < 0 || targetIdx < 0 || targetIdx >= visibleTasks.length) return
    const targetId = visibleTasks[targetIdx].id
    onReorderTasks(taskId, targetId, 'swap')
  }

  function openAddTaskDialog() {
    setItemMenu(null)
    setTaskDialog({
      mode: 'add',
      id: null,
      title: '',
      classSelect: classes[0]?.id ? `cls:${classes[0].id}` : '',
      customSubject: '',
      dueDate: '',
      priority: 'none',
    })
  }

  function openEditTaskDialog(task) {
    setItemMenu(null)
    const cls = resolveStudyClass(task, classes)
    const cleanSubj = String(task.subject || '').trim()
    setTaskDialog({
      mode: 'edit',
      id: task.id,
      title: task.title || '',
      classSelect: cls ? `cls:${cls.id}` : cleanSubj ? '__custom__' : '',
      customSubject: cls ? '' : cleanSubj,
      dueDate: task.dueDate || '',
      priority: normalizePriority(task.priority),
    })
  }

  function handleSaveTask(event) {
    event.preventDefault()
    if (!taskDialog) return
    const cleanTitle = taskDialog.title.trim()
    if (!cleanTitle) return

    let classId = ''
    let subject = ''
    if (taskDialog.classSelect.startsWith('cls:')) {
      const targetId = taskDialog.classSelect.slice(4)
      const matched = classes.find((cls) => cls.id === targetId)
      if (matched) {
        classId = matched.id
        subject = matched.name
      }
    } else if (taskDialog.classSelect === '__custom__') {
      subject = taskDialog.customSubject.trim()
    }

    const payload = {
      title: cleanTitle,
      classId,
      subject,
      dueDate: parseDateKey(taskDialog.dueDate) ? taskDialog.dueDate.trim() : '',
      priority: normalizePriority(taskDialog.priority),
    }

    if (taskDialog.mode === 'add') {
      onAddTask(payload)
    } else {
      onUpdateTask(taskDialog.id, payload)
    }
    setTaskDialog(null)
  }

  function openAddNoteDialog() {
    setItemMenu(null)
    setNoteDialog({
      mode: 'add',
      id: null,
      title: '',
      classSelect: classes[0]?.id ? `cls:${classes[0].id}` : '',
      customSubject: '',
      body: '',
    })
  }

  function openEditNoteDialog(note) {
    setItemMenu(null)
    const cls = resolveStudyClass(note, classes)
    const cleanSubj = String(note.subject || '').trim()
    setNoteDialog({
      mode: 'edit',
      id: note.id,
      title: note.title || '',
      classSelect: cls ? `cls:${cls.id}` : cleanSubj ? '__custom__' : '',
      customSubject: cls ? '' : cleanSubj,
      body: note.body || '',
    })
  }

  function handleSaveNote(event) {
    event.preventDefault()
    if (!noteDialog) return
    const cleanTitle = noteDialog.title.trim()
    if (!cleanTitle) return

    let classId = ''
    let subject = ''
    if (noteDialog.classSelect.startsWith('cls:')) {
      const targetId = noteDialog.classSelect.slice(4)
      const matched = classes.find((cls) => cls.id === targetId)
      if (matched) {
        classId = matched.id
        subject = matched.name
      }
    } else if (noteDialog.classSelect === '__custom__') {
      subject = noteDialog.customSubject.trim()
    }

    const payload = {
      title: cleanTitle,
      classId,
      subject,
      body: noteDialog.body,
    }

    if (noteDialog.mode === 'add') {
      onAddNote(payload)
    } else {
      onUpdateNote(noteDialog.id, payload)
    }
    setNoteDialog(null)
  }

  function filterCount(id) {
    if (id === 'active') return activeCount
    if (id === 'in_progress') return inProgressCount
    if (id === 'completed') return completedCount
    return tasks.length
  }

  return (
    <>
      <div className="tracker-stats">
        <div className="stat-box">
          <span className="muted">Active Tasks</span>
          <strong>{activeCount}</strong>
        </div>
        <div className="stat-box">
          <span className="muted">In Progress</span>
          <strong>{inProgressCount}</strong>
        </div>
        <div className="stat-box">
          <span className="muted">Completed</span>
          <strong>
            {completedCount} / {tasks.length}
          </strong>
        </div>
        <div className="stat-box">
          <span className="muted">Study Notes</span>
          <strong>{notes.length}</strong>
        </div>
      </div>

      <div className="study-split-layout">
        <section className="study-day-panel" aria-label="Study Checklist">
          <div className="study-panel-header">
            <div className="study-day-heading">
              <h3>Study Checklist</h3>
              <span className="tag shelf-count-tag">
                {visibleTasks.length === tasks.length
                  ? tasks.length
                  : `${visibleTasks.length} / ${tasks.length}`}
              </span>
            </div>
            <button
              type="button"
              className="pixel-btn mini-btn"
              disabled={!hydrated}
              onClick={openAddTaskDialog}
            >
              + Add Task
            </button>
          </div>

          <div className="study-checklist-controls">
            <div className="study-filter-bar">
              <div className="btn-segment" role="group" aria-label="Filter study tasks by status">
                {TASK_FILTERS.map((filter) => (
                  <button
                    key={filter.id}
                    type="button"
                    className="pixel-btn"
                    aria-pressed={taskFilter === filter.id}
                    onClick={() => setTaskFilter(filter.id)}
                  >
                    {filter.label} ({filterCount(filter.id)})
                  </button>
                ))}
              </div>
              {hasExtraFilters && (
                <button
                  type="button"
                  className="pixel-btn mini-btn"
                  onClick={() => {
                    setTaskFilter('all')
                    setClassFilter('all')
                    setDateFilter('all')
                    setSpecificDate('')
                    setPriorityFilter('all')
                  }}
                >
                  × Reset
                </button>
              )}
            </div>

            <div className="study-filter-selects">
              <label className="study-compact-field">
                <span className="muted">Class</span>
                <select
                  className="pixel-select"
                  aria-label="Filter by class"
                  value={classFilter}
                  onChange={(event) => setClassFilter(event.target.value)}
                >
                  <option value="all">All Classes</option>
                  {classes.map((cls) => (
                    <option key={cls.id} value={`cls:${cls.id}`}>
                      {cls.name}
                    </option>
                  ))}
                  {extraTaskSubjects.map((subj) => (
                    <option key={subj} value={`subj:${subj}`}>
                      {subj}
                    </option>
                  ))}
                  <option value="none">No Class</option>
                </select>
              </label>

              <label className="study-compact-field">
                <span className="muted">Date</span>
                <select
                  className="pixel-select"
                  aria-label="Filter by due date"
                  value={dateFilter}
                  onChange={(event) => setDateFilter(event.target.value)}
                >
                  {DATE_FILTERS.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="study-compact-field">
                <span className="muted">Priority</span>
                <select
                  className="pixel-select"
                  aria-label="Filter by priority"
                  value={priorityFilter}
                  onChange={(event) => setPriorityFilter(event.target.value)}
                >
                  <option value="all">All Priorities</option>
                  <option value="high">Red Flag (High)</option>
                  <option value="medium">Yellow Flag (Medium)</option>
                  <option value="low">Green Flag (Low)</option>
                  <option value="none">No Priority</option>
                </select>
              </label>
            </div>

            {dateFilter === 'specific' && (
              <label className="study-compact-field">
                <span className="muted">Specific Due Date</span>
                <input
                  type="date"
                  className="pixel-input"
                  value={specificDate}
                  onChange={(event) => setSpecificDate(event.target.value)}
                />
              </label>
            )}

            <div className="study-sort-row">
              <label className="sort-label study-sort-label">
                <span className="muted control-caption">Sort</span>
                <select
                  className="pixel-select"
                  aria-label="Sort checklist tasks by"
                  value={sortState.sortBy}
                  onChange={(event) =>
                    setSortState((prev) => ({ ...prev, sortBy: event.target.value }))
                  }
                >
                  {SORT_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              {!isCustomSort && (
                <button
                  type="button"
                  className="pixel-btn mini-btn sort-dir-btn"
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
              )}
            </div>

            <p className="muted shelves-hint">
              Tip: Right-click (or press and hold on touch) any task or note to edit or delete it.
              {isCustomSort ? ' Drag tasks or use ↑ / ↓ to reorder.' : ''}
            </p>
          </div>

          {visibleTasks.length === 0 ? (
            <p className="muted study-empty">
              {tasks.length === 0
                ? 'No study tasks yet. Click “+ Add Task” to build your study checklist.'
                : 'No tasks match your current filters.'}
            </p>
          ) : (
            <div className="study-items-list">
              {visibleTasks.map((task, idx) => {
                const taskClass = resolveStudyClass(task, classes)
                const taskState = getTaskCheckboxState(task)
                const isDone = taskState === 'complete'
                const isInProgress = taskState === 'in_progress'
                const nextLabel = checkboxStateLabel(nextCheckboxState(taskState, '3-state'))
                const dueMeta = getDueMeta(task.dueDate, isDone)
                const taskPriority = normalizePriority(task.priority)
                const isDragging = draggingId === task.id
                const isDragOver = dragOverId === task.id && draggingId !== task.id

                return (
                  <article
                    key={task.id}
                    className={`study-task-card study-task-touch study-context-target${isDone ? ' is-done' : ''}${isInProgress ? ' is-in-progress' : ''}${isDragging ? ' is-dragging' : ''}${isDragOver ? ' is-drag-over' : ''}`}
                    draggable={isCustomSort}
                    {...itemContextTrigger.getHandlers({ kind: 'task', target: task })}
                    onDragStart={(event) => {
                      if (!isCustomSort) return
                      setDraggingId(task.id)
                      event.dataTransfer.effectAllowed = 'move'
                      event.dataTransfer.setData('text/plain', task.id)
                    }}
                    onDragOver={(event) => {
                      if (!isCustomSort || !draggingId || draggingId === task.id) return
                      event.preventDefault()
                      event.dataTransfer.dropEffect = 'move'
                      if (dragOverId !== task.id) setDragOverId(task.id)
                    }}
                    onDragLeave={() => {
                      if (dragOverId === task.id) setDragOverId(null)
                    }}
                    onDrop={(event) => {
                      if (!isCustomSort) return
                      event.preventDefault()
                      const sourceId = draggingId || event.dataTransfer.getData('text/plain')
                      if (sourceId && sourceId !== task.id) {
                        onReorderTasks(sourceId, task.id, 'move')
                      }
                      setDraggingId(null)
                      setDragOverId(null)
                    }}
                    onDragEnd={() => {
                      setDraggingId(null)
                      setDragOverId(null)
                    }}
                  >
                    <div className="study-task-row-layout">
                      <div className="study-task-main">
                        {isCustomSort && (
                          <span
                            className="study-drag-grip muted"
                            title="Drag to reorder"
                            aria-hidden="true"
                          >
                            ⋮⋮
                          </span>
                        )}

                        <button
                          type="button"
                          role="checkbox"
                          className={`pixel-btn mini-btn study-check-btn is-${taskState}`}
                          aria-checked={isDone ? 'true' : isInProgress ? 'mixed' : 'false'}
                          aria-label={`${task.title}: ${checkboxStateLabel(taskState)} — click to mark ${nextLabel}`}
                          title={`${checkboxStateLabel(taskState)} — click to mark ${nextLabel}`}
                          onClick={() => onToggleTask(task.id)}
                        >
                          <PixelCheckboxIcon state={taskState} size={18} />
                        </button>

                        <div className="study-item-copy">
                          <span className="study-item-title">{task.title}</span>
                          {(isInProgress || taskClass || task.subject || taskPriority !== 'none' || dueMeta) && (
                            <div className="study-task-tags">
                              {isInProgress && (
                                <span className="tag study-in-progress-tag">In Progress</span>
                              )}
                              <ClassBadge
                                studyClass={taskClass}
                                fallbackLabel={task.subject}
                                iconSize={14}
                              />
                              <PriorityBadge priority={taskPriority} />
                              {dueMeta && (
                                <span className={`tag study-countdown is-${dueMeta.tone}`}>
                                  {dueMeta.label}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      {isCustomSort && visibleTasks.length > 1 && (
                        <div className="study-reorder-btns" aria-label="Reorder task">
                          <button
                            type="button"
                            className="pixel-btn mini-btn study-reorder-btn"
                            disabled={idx === 0}
                            aria-label={`Move ${task.title} up`}
                            title="Move up"
                            onClick={() => moveVisibleTask(task.id, -1)}
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            className="pixel-btn mini-btn study-reorder-btn"
                            disabled={idx === visibleTasks.length - 1}
                            aria-label={`Move ${task.title} down`}
                            title="Move down"
                            onClick={() => moveVisibleTask(task.id, 1)}
                          >
                            ↓
                          </button>
                        </div>
                      )}
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </section>

        <section className="study-day-panel" aria-label="Study Notes">
          <div className="study-panel-header">
            <div className="study-day-heading">
              <h3>Study Notes</h3>
              <span className="tag shelf-count-tag">{notes.length}</span>
            </div>
            <button
              type="button"
              className="pixel-btn mini-btn"
              disabled={!hydrated}
              onClick={openAddNoteDialog}
            >
              + New Note
            </button>
          </div>

          {sortedNotes.length === 0 ? (
            <p className="muted study-empty">
              No study notes yet. Click &ldquo;+ New Note&rdquo; to jot down key formulas,
              summaries, or revision reminders.
            </p>
          ) : (
            <div className="study-exam-list">
              {sortedNotes.map((note) => {
                const noteClass = resolveStudyClass(note, classes)
                const bodyText = String(note.body || '').trim()
                const isLong = bodyText.length > 260 || bodyText.split('\n').length > 6
                const isExpanded = Boolean(expandedNotes[note.id])
                const editedLabel = formatEditedTimestamp(
                  note.updatedAt || note.createdAt,
                  timeFormat,
                )

                return (
                  <article
                    key={note.id}
                    className="study-exam-card study-note-card study-context-target"
                    title="Right-click (or press and hold on touch) to edit or delete"
                    {...itemContextTrigger.getHandlers({ kind: 'note', target: note })}
                  >
                    <div className="study-exam-badges">
                      {noteClass || note.subject ? (
                        <ClassBadge
                          studyClass={noteClass}
                          fallbackLabel={note.subject}
                          iconSize={14}
                        />
                      ) : (
                        <span className="muted study-note-time">General</span>
                      )}
                      {editedLabel && (
                        <span className="muted study-note-time">Edited {editedLabel}</span>
                      )}
                    </div>

                    <h3 className="study-exam-title">{note.title}</h3>

                    {bodyText ? (
                      <>
                        <p
                          className={`study-note-body${isLong && !isExpanded ? ' is-clamped' : ''}`}
                        >
                          {bodyText}
                        </p>
                        {isLong && (
                          <button
                            type="button"
                            className="study-date-link"
                            onClick={() =>
                              setExpandedNotes((prev) => ({
                                ...prev,
                                [note.id]: !prev[note.id],
                              }))
                            }
                          >
                            {isExpanded ? 'Show less' : 'Read full note'}
                          </button>
                        )}
                      </>
                    ) : (
                      <p className="muted study-empty">No note body yet.</p>
                    )}
                  </article>
                )
              })}
            </div>
          )}
        </section>
      </div>

      {itemMenu && (
        <PixelContextMenu
          x={itemMenu.x}
          y={itemMenu.y}
          openedAt={itemMenu.openedAt}
          ariaLabel={itemMenu.kind === 'note' ? 'Study note actions' : 'Task actions'}
          onClose={() => setItemMenu(null)}
        >
          {itemMenu.kind === 'note' ? (
            <>
              <button
                type="button"
                role="menuitem"
                className="context-item"
                onClick={() => openEditNoteDialog(itemMenu.target)}
              >
                <PixelPencil /> Edit note
              </button>
              <ContextDeleteItem
                label="Delete note"
                confirmLabel="Delete this note?"
                onConfirm={() => {
                  onDeleteNote(itemMenu.target.id)
                  setItemMenu(null)
                }}
              />
            </>
          ) : (
            <>
              <button
                type="button"
                role="menuitem"
                className="context-item"
                onClick={() => openEditTaskDialog(itemMenu.target)}
              >
                <PixelPencil /> Edit task
              </button>
              <ContextDeleteItem
                label="Delete task"
                confirmLabel="Delete this task?"
                onConfirm={() => {
                  onDeleteTask(itemMenu.target.id)
                  setItemMenu(null)
                }}
              />
            </>
          )}
        </PixelContextMenu>
      )}

      {taskDialog && (
        <div className="modal-backdrop" onClick={() => setTaskDialog(null)}>
          <div
            className="modal-slot edit-dialog-slot"
            role="dialog"
            aria-modal="true"
            aria-labelledby="study-task-dialog-title"
            onClick={(event) => event.stopPropagation()}
          >
            <PixelWindow
              title={taskDialog.mode === 'add' ? 'add_task.dlg' : 'edit_task.dlg'}
              onClose={() => setTaskDialog(null)}
            >
              <form className="shelf-dialog-form" onSubmit={handleSaveTask}>
                <h2 id="study-task-dialog-title">
                  {taskDialog.mode === 'add' ? 'Add Study Task' : 'Edit Study Task'}
                </h2>

                <label className="book-edit-field">
                  <span className="muted">Task *</span>
                  <input
                    type="text"
                    className="pixel-input"
                    placeholder="e.g. Practice Chapter 3 problems"
                    value={taskDialog.title}
                    onChange={(event) =>
                      setTaskDialog((prev) => ({ ...prev, title: event.target.value }))
                    }
                    autoFocus
                    required
                  />
                </label>

                <div className="study-form-two-col">
                  <div className="book-edit-field">
                    <div className="study-field-head">
                      <span className="muted">Class (optional)</span>
                      <button
                        type="button"
                        className="study-date-link"
                        onClick={onOpenClassesModal}
                      >
                        ✿ Manage Classes
                      </button>
                    </div>
                    <select
                      className="pixel-select"
                      value={taskDialog.classSelect}
                      onChange={(event) =>
                        setTaskDialog((prev) => ({ ...prev, classSelect: event.target.value }))
                      }
                    >
                      <option value="">No Class</option>
                      {classes.map((cls) => (
                        <option key={cls.id} value={`cls:${cls.id}`}>
                          {cls.name}
                        </option>
                      ))}
                      <option value="__custom__">Custom subject…</option>
                    </select>
                  </div>

                  <label className="book-edit-field">
                    <span className="muted">Due Date (optional)</span>
                    <input
                      type="date"
                      className="pixel-input"
                      value={taskDialog.dueDate}
                      onChange={(event) =>
                        setTaskDialog((prev) => ({ ...prev, dueDate: event.target.value }))
                      }
                    />
                  </label>
                </div>

                {taskDialog.classSelect === '__custom__' && (
                  <label className="book-edit-field">
                    <span className="muted">Custom Subject</span>
                    <input
                      type="text"
                      className="pixel-input"
                      list={subjectSuggestionsId}
                      placeholder="e.g. Biology"
                      value={taskDialog.customSubject}
                      onChange={(event) =>
                        setTaskDialog((prev) => ({ ...prev, customSubject: event.target.value }))
                      }
                    />
                  </label>
                )}

                <div className="book-edit-field">
                  <span className="muted">Priority Flag</span>
                  <div className="study-priority-grid" role="group" aria-label="Task priority flag">
                    {PRIORITY_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        className={`pixel-btn mini-btn study-priority-btn is-${opt.id}`}
                        aria-pressed={taskDialog.priority === opt.id}
                        onClick={() =>
                          setTaskDialog((prev) => ({ ...prev, priority: opt.id }))
                        }
                      >
                        {opt.id !== 'none' && <PixelFlag priority={opt.id} size={14} />}
                        <span>{opt.shortLabel}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="modal-actions">
                  <button type="submit" className="pixel-btn">
                    {taskDialog.mode === 'add' ? '♥ Add Task' : '♥ Save Changes'}
                  </button>
                  <button
                    type="button"
                    className="pixel-btn"
                    onClick={() => setTaskDialog(null)}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </PixelWindow>
          </div>
        </div>
      )}

      {noteDialog && (
        <div className="modal-backdrop" onClick={() => setNoteDialog(null)}>
          <div
            className="modal-slot edit-dialog-slot"
            role="dialog"
            aria-modal="true"
            aria-labelledby="study-note-dialog-title"
            onClick={(event) => event.stopPropagation()}
          >
            <PixelWindow
              title={noteDialog.mode === 'add' ? 'new_note.dlg' : 'edit_note.dlg'}
              onClose={() => setNoteDialog(null)}
            >
              <form className="shelf-dialog-form" onSubmit={handleSaveNote}>
                <h2 id="study-note-dialog-title">
                  {noteDialog.mode === 'add' ? 'New Study Note' : 'Edit Study Note'}
                </h2>

                <label className="book-edit-field">
                  <span className="muted">Title *</span>
                  <input
                    type="text"
                    className="pixel-input"
                    placeholder="e.g. Cell Mitosis Summary"
                    value={noteDialog.title}
                    onChange={(event) =>
                      setNoteDialog((prev) => ({ ...prev, title: event.target.value }))
                    }
                    autoFocus
                    required
                  />
                </label>

                <div className="book-edit-field">
                  <div className="study-field-head">
                    <span className="muted">Class (optional)</span>
                    <button
                      type="button"
                      className="study-date-link"
                      onClick={onOpenClassesModal}
                    >
                      ✿ Manage Classes
                    </button>
                  </div>
                  <select
                    className="pixel-select"
                    value={noteDialog.classSelect}
                    onChange={(event) =>
                      setNoteDialog((prev) => ({ ...prev, classSelect: event.target.value }))
                    }
                  >
                    <option value="">General (No Class)</option>
                    {classes.map((cls) => (
                      <option key={cls.id} value={`cls:${cls.id}`}>
                        {cls.name}
                      </option>
                    ))}
                    <option value="__custom__">Custom subject…</option>
                  </select>
                </div>

                {noteDialog.classSelect === '__custom__' && (
                  <label className="book-edit-field">
                    <span className="muted">Custom Subject</span>
                    <input
                      type="text"
                      className="pixel-input"
                      list={subjectSuggestionsId}
                      placeholder="e.g. Biology"
                      value={noteDialog.customSubject}
                      onChange={(event) =>
                        setNoteDialog((prev) => ({ ...prev, customSubject: event.target.value }))
                      }
                    />
                  </label>
                )}

                <label className="book-edit-field">
                  <span className="muted">Body</span>
                  <textarea
                    className="pixel-input book-edit-desc study-note-textarea"
                    rows="8"
                    placeholder="Write key concepts, formulas, or revision notes..."
                    value={noteDialog.body}
                    onChange={(event) =>
                      setNoteDialog((prev) => ({ ...prev, body: event.target.value }))
                    }
                  />
                </label>

                <div className="modal-actions">
                  <button type="submit" className="pixel-btn">
                    {noteDialog.mode === 'add' ? '♥ Save Note' : '♥ Save Changes'}
                  </button>
                  <button
                    type="button"
                    className="pixel-btn"
                    onClick={() => setNoteDialog(null)}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </PixelWindow>
          </div>
        </div>
      )}
    </>
  )
}
