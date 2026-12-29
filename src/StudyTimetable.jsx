import { useEffect, useMemo, useState } from 'react'
import { PixelEmblem, PixelPencil } from './icons.jsx'
import {
  ContextDeleteItem,
  PixelContextMenu,
  useItemContextTrigger,
} from './PixelContextMenu.jsx'
import { PixelWindow } from './PixelWindow.jsx'
import {
  STUDY_COLORS,
  VALID_STUDY_COLOR_IDS,
  normalizeStudyColor,
  normalizeStudyIcon,
  resolveStudyClass,
} from './studyMeta.jsx'
import { formatClockString, useTimeFormat } from './timeFormat.js'

export const TIMETABLE_DAYS = [
  { id: 'mon', short: 'Mon', label: 'Monday' },
  { id: 'tue', short: 'Tue', label: 'Tuesday' },
  { id: 'wed', short: 'Wed', label: 'Wednesday' },
  { id: 'thu', short: 'Thu', label: 'Thursday' },
  { id: 'fri', short: 'Fri', label: 'Friday' },
  { id: 'sat', short: 'Sat', label: 'Saturday' },
  { id: 'sun', short: 'Sun', label: 'Sunday' },
]

export const TIMETABLE_COLORS = STUDY_COLORS

function getTodayDayId() {
  const map = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
  return map[new Date().getDay()] || 'mon'
}

function parseMinutes(timeStr) {
  const match = /^(\d{2}):(\d{2})$/.exec(String(timeStr || '').trim())
  if (!match) return null
  const hours = Number(match[1])
  const mins = Number(match[2])
  if (hours < 0 || hours > 23 || mins < 0 || mins > 59) return null
  return hours * 60 + mins
}

function formatDuration(mins) {
  if (!Number.isFinite(mins) || mins <= 0) return ''
  const hours = Math.floor(mins / 60)
  const rem = mins % 60
  if (hours === 0) return `${rem}m`
  if (rem === 0) return `${hours}h`
  return `${hours}h ${rem}m`
}

export function StudyTimetable({
  classes = [],
  blocks,
  hydrated,
  subjectSuggestionsId,
  onOpenClassesModal,
  onAddBlock,
  onUpdateBlock,
  onDeleteBlock,
}) {
  const timeFormat = useTimeFormat()
  const todayDayId = getTodayDayId()
  const todayDayObj = TIMETABLE_DAYS.find((d) => d.id === todayDayId) ?? TIMETABLE_DAYS[0]

  const [dayFilter, setDayFilter] = useState('all')
  const [blockDialog, setBlockDialog] = useState(null)
  const [formError, setFormError] = useState('')
  const [blockMenu, setBlockMenu] = useState(null)

  const blockContextTrigger = useItemContextTrigger((x, y, block) => {
    setBlockMenu({ x, y, openedAt: Date.now(), block })
  })

  useEffect(() => {
    if (!blockDialog) return undefined
    const onKey = (event) => {
      if (event.key === 'Escape') {
        setBlockDialog(null)
        setFormError('')
      }
    }
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = ''
      window.removeEventListener('keydown', onKey)
    }
  }, [blockDialog])

  const blocksByDay = useMemo(() => {
    const map = new Map(TIMETABLE_DAYS.map((day) => [day.id, []]))
    for (const block of blocks) {
      const key = map.has(block.day) ? block.day : 'mon'
      map.get(key).push(block)
    }
    for (const list of map.values()) {
      list.sort((a, b) => {
        const startCmp = String(a.startTime || '').localeCompare(String(b.startTime || ''))
        if (startCmp !== 0) return startCmp
        const endCmp = String(a.endTime || '').localeCompare(String(b.endTime || ''))
        if (endCmp !== 0) return endCmp
        return String(a.subject || '').localeCompare(String(b.subject || ''))
      })
    }
    return map
  }, [blocks])

  const totalWeeklyMinutes = useMemo(() => {
    return blocks.reduce((sum, block) => {
      const start = parseMinutes(block.startTime)
      const end = parseMinutes(block.endTime)
      if (start !== null && end !== null && end > start) {
        return sum + (end - start)
      }
      return sum
    }, 0)
  }, [blocks])

  const todayBlocksCount = (blocksByDay.get(todayDayId) ?? []).length
  const visibleDays =
    dayFilter === 'all'
      ? TIMETABLE_DAYS
      : TIMETABLE_DAYS.filter((day) => day.id === dayFilter)

  function openAddBlockDialog(defaultDay = dayFilter === 'all' ? todayDayId : dayFilter) {
    setBlockMenu(null)
    setFormError('')
    const firstClass = classes[0] ?? null
    setBlockDialog({
      mode: 'add',
      id: null,
      classSelect: firstClass ? `cls:${firstClass.id}` : '__custom__',
      subject: firstClass ? firstClass.name : '',
      day: defaultDay || 'mon',
      startTime: '09:00',
      endTime: '10:00',
      note: '',
      color: firstClass ? normalizeStudyColor(firstClass.color) : 'pink',
    })
  }

  function openEditBlockDialog(block) {
    setBlockMenu(null)
    setFormError('')
    const matchedClass = resolveStudyClass(block, classes)
    setBlockDialog({
      mode: 'edit',
      id: block.id,
      classSelect: matchedClass ? `cls:${matchedClass.id}` : '__custom__',
      subject: matchedClass ? matchedClass.name : block.subject || '',
      day: TIMETABLE_DAYS.some((d) => d.id === block.day) ? block.day : 'mon',
      startTime: block.startTime || '09:00',
      endTime: block.endTime || '10:00',
      note: block.note || '',
      color: VALID_STUDY_COLOR_IDS.has(block.color)
        ? block.color
        : matchedClass
          ? normalizeStudyColor(matchedClass.color)
          : 'pink',
    })
  }

  function handleBlockClassChange(nextVal) {
    setFormError('')
    if (nextVal.startsWith('cls:')) {
      const targetId = nextVal.slice(4)
      const matched = classes.find((cls) => cls.id === targetId)
      if (matched) {
        setBlockDialog((prev) => ({
          ...prev,
          classSelect: nextVal,
          subject: matched.name,
          color: normalizeStudyColor(matched.color),
        }))
        return
      }
    }
    setBlockDialog((prev) => ({
      ...prev,
      classSelect: '__custom__',
      subject: prev.classSelect.startsWith('cls:') ? '' : prev.subject,
    }))
  }

  function handleSaveBlock(event) {
    event.preventDefault()
    if (!blockDialog) return

    let classId = ''
    let cleanSubject = ''
    if (blockDialog.classSelect.startsWith('cls:')) {
      const targetId = blockDialog.classSelect.slice(4)
      const matched = classes.find((cls) => cls.id === targetId)
      if (matched) {
        classId = matched.id
        cleanSubject = matched.name
      }
    } else {
      cleanSubject = blockDialog.subject.trim()
    }

    if (!cleanSubject) {
      setFormError('Please pick a class or enter a subject name.')
      return
    }

    const startMins = parseMinutes(blockDialog.startTime)
    const endMins = parseMinutes(blockDialog.endTime)
    if (startMins === null || endMins === null) {
      setFormError('Please enter both a start time and an end time.')
      return
    }
    if (endMins <= startMins) {
      setFormError('End time must be later than start time.')
      return
    }

    const payload = {
      classId,
      subject: cleanSubject,
      day: blockDialog.day,
      startTime: blockDialog.startTime,
      endTime: blockDialog.endTime,
      note: blockDialog.note.trim(),
      color: VALID_STUDY_COLOR_IDS.has(blockDialog.color) ? blockDialog.color : 'pink',
    }

    if (blockDialog.mode === 'add') {
      onAddBlock(payload)
    } else {
      onUpdateBlock(blockDialog.id, payload)
    }
    setFormError('')
    setBlockDialog(null)
  }

  return (
    <>
      <div className="tracker-stats">
        <div className="stat-box">
          <span className="muted">Weekly Blocks</span>
          <strong>{blocks.length}</strong>
        </div>
        <div className="stat-box">
          <span className="muted">Today ({todayDayObj.short})</span>
          <strong>{todayBlocksCount}</strong>
        </div>
        <div className="stat-box">
          <span className="muted">Weekly Total</span>
          <strong>{totalWeeklyMinutes > 0 ? formatDuration(totalWeeklyMinutes) : '0m'}</strong>
        </div>
      </div>

      <div className="shelf-controls-panel study-tt-toolbar">
        <div className="shelf-control-row">
          <div className="btn-segment study-tt-day-filter" role="group" aria-label="Filter timetable day">
            <button
              type="button"
              className="pixel-btn"
              aria-pressed={dayFilter === 'all'}
              onClick={() => setDayFilter('all')}
            >
              All Week
            </button>
            {TIMETABLE_DAYS.map((day) => (
              <button
                key={day.id}
                type="button"
                className="pixel-btn"
                aria-pressed={dayFilter === day.id}
                onClick={() => setDayFilter(day.id)}
              >
                {day.short}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="pixel-btn shelf-compact-btn"
            disabled={!hydrated}
            onClick={() => openAddBlockDialog()}
          >
            + Add Block
          </button>
        </div>
        <p className="muted shelves-hint">
          Tip: Right-click (or press and hold on touch) any timetable block to edit or delete it.
          {dayFilter === 'all' ? ' Swipe or scroll sideways on narrow screens, or tap a day above.' : ''}
        </p>
      </div>

      <div className="study-tt-scroll" role="region" aria-label="Weekly study timetable">
        <div className={`study-tt-grid${dayFilter !== 'all' ? ' is-single-day' : ''}`}>
          {visibleDays.map((day) => {
            const dayBlocks = blocksByDay.get(day.id) ?? []
            const isToday = day.id === todayDayId

            return (
              <section
                key={day.id}
                className={`study-tt-col${isToday ? ' is-today' : ''}`}
                aria-label={day.label}
              >
                <header className="study-tt-col-head">
                  <div className="study-tt-col-title">
                    <h3>{dayFilter === 'all' ? day.short : day.label}</h3>
                    {isToday && <span className="tag study-tt-today-tag">Today</span>}
                  </div>
                  <button
                    type="button"
                    className="pixel-btn mini-btn study-tt-add-btn"
                    disabled={!hydrated}
                    aria-label={`Add block on ${day.label}`}
                    title={`Add block on ${day.label}`}
                    onClick={() => openAddBlockDialog(day.id)}
                  >
                    +
                  </button>
                </header>

                <div className="study-tt-col-body">
                  {dayBlocks.length === 0 ? (
                    <p className="muted study-tt-empty">No blocks</p>
                  ) : (
                    dayBlocks.map((block) => {
                      const blockClass = resolveStudyClass(block, classes)
                      const blockIcon = blockClass ? normalizeStudyIcon(blockClass.icon) : 'none'
                      const startMins = parseMinutes(block.startTime)
                      const endMins = parseMinutes(block.endTime)
                      const durationText =
                        startMins !== null && endMins !== null && endMins > startMins
                          ? formatDuration(endMins - startMins)
                          : ''
                      const colorKey = VALID_STUDY_COLOR_IDS.has(block.color)
                        ? block.color
                        : blockClass
                          ? normalizeStudyColor(blockClass.color)
                          : 'pink'

                      return (
                        <article
                          key={block.id}
                          className="study-tt-block study-context-target"
                          data-color={colorKey}
                          title="Right-click (or press and hold on touch) to edit or delete"
                          {...blockContextTrigger.getHandlers(block)}
                        >
                          <div className="study-tt-block-time">
                            <span>
                              {formatClockString(block.startTime, timeFormat)} –{' '}
                              {formatClockString(block.endTime, timeFormat)}
                            </span>
                            {durationText && (
                              <span className="study-tt-duration">{durationText}</span>
                            )}
                          </div>

                          <div className="study-tt-subject-row">
                            {blockIcon !== 'none' && (
                              <PixelEmblem emblem={blockIcon} size={16} />
                            )}
                            <strong className="study-tt-subject">
                              {blockClass?.name || block.subject}
                            </strong>
                          </div>

                          {block.note && <p className="study-tt-note">{block.note}</p>}
                        </article>
                      )
                    })
                  )}
                </div>
              </section>
            )
          })}
        </div>
      </div>

      {blockMenu && (
        <PixelContextMenu
          x={blockMenu.x}
          y={blockMenu.y}
          openedAt={blockMenu.openedAt}
          ariaLabel="Timetable block actions"
          onClose={() => setBlockMenu(null)}
        >
          <button
            type="button"
            role="menuitem"
            className="context-item"
            onClick={() => openEditBlockDialog(blockMenu.block)}
          >
            <PixelPencil /> Edit block
          </button>
          <ContextDeleteItem
            label="Delete block"
            confirmLabel="Delete this block?"
            onConfirm={() => {
              onDeleteBlock(blockMenu.block.id)
              setBlockMenu(null)
            }}
          />
        </PixelContextMenu>
      )}

      {blockDialog && (
        <div
          className="modal-backdrop"
          onClick={() => {
            setBlockDialog(null)
            setFormError('')
          }}
        >
          <div
            className="modal-slot edit-dialog-slot"
            role="dialog"
            aria-modal="true"
            aria-labelledby="study-block-dialog-title"
            onClick={(event) => event.stopPropagation()}
          >
            <PixelWindow
              title={blockDialog.mode === 'add' ? 'add_block.dlg' : 'edit_block.dlg'}
              onClose={() => {
                setBlockDialog(null)
                setFormError('')
              }}
            >
              <form className="shelf-dialog-form" onSubmit={handleSaveBlock}>
                <h2 id="study-block-dialog-title">
                  {blockDialog.mode === 'add' ? 'Add Timetable Block' : 'Edit Timetable Block'}
                </h2>

                <div className="study-form-two-col">
                  <div className="book-edit-field">
                    <div className="study-field-head">
                      <span className="muted">Class / Subject *</span>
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
                      value={blockDialog.classSelect}
                      onChange={(event) => handleBlockClassChange(event.target.value)}
                    >
                      {classes.map((cls) => (
                        <option key={cls.id} value={`cls:${cls.id}`}>
                          {cls.name}
                        </option>
                      ))}
                      <option value="__custom__">Custom subject…</option>
                    </select>
                  </div>

                  <label className="book-edit-field">
                    <span className="muted">Day *</span>
                    <select
                      className="pixel-select"
                      value={blockDialog.day}
                      onChange={(event) =>
                        setBlockDialog((prev) => ({ ...prev, day: event.target.value }))
                      }
                    >
                      {TIMETABLE_DAYS.map((day) => (
                        <option key={day.id} value={day.id}>
                          {day.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {blockDialog.classSelect === '__custom__' && (
                  <label className="book-edit-field">
                    <span className="muted">Custom Subject *</span>
                    <input
                      type="text"
                      className="pixel-input"
                      list={subjectSuggestionsId}
                      placeholder="e.g. Biology, Math Study"
                      value={blockDialog.subject}
                      onChange={(event) => {
                        setFormError('')
                        setBlockDialog((prev) => ({ ...prev, subject: event.target.value }))
                      }}
                      autoFocus
                      required
                    />
                  </label>
                )}

                <div className="study-form-two-col">
                  <label className="book-edit-field">
                    <span className="muted">Start Time *</span>
                    <input
                      type="time"
                      className="pixel-input"
                      value={blockDialog.startTime}
                      onChange={(event) => {
                        setFormError('')
                        setBlockDialog((prev) => ({ ...prev, startTime: event.target.value }))
                      }}
                      required
                    />
                  </label>
                  <label className="book-edit-field">
                    <span className="muted">End Time *</span>
                    <input
                      type="time"
                      className="pixel-input"
                      value={blockDialog.endTime}
                      onChange={(event) => {
                        setFormError('')
                        setBlockDialog((prev) => ({ ...prev, endTime: event.target.value }))
                      }}
                      required
                    />
                  </label>
                </div>

                {formError && <p className="upload-error">{formError}</p>}

                <label className="book-edit-field">
                  <span className="muted">Room / Note (optional)</span>
                  <input
                    type="text"
                    className="pixel-input"
                    placeholder="e.g. Room 204 · Lecture Hall or Lab"
                    value={blockDialog.note}
                    onChange={(event) =>
                      setBlockDialog((prev) => ({ ...prev, note: event.target.value }))
                    }
                  />
                </label>

                <div className="book-edit-field">
                  <span className="muted">Color Tag</span>
                  <div className="study-color-grid" role="group" aria-label="Block color tag">
                    {TIMETABLE_COLORS.map((color) => (
                      <button
                        key={color.id}
                        type="button"
                        className="pixel-btn mini-btn study-color-btn"
                        aria-pressed={blockDialog.color === color.id}
                        onClick={() =>
                          setBlockDialog((prev) => ({ ...prev, color: color.id }))
                        }
                      >
                        <span
                          className="study-color-swatch"
                          style={{ backgroundColor: color.swatch }}
                          aria-hidden="true"
                        />
                        {color.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="modal-actions">
                  <button type="submit" className="pixel-btn">
                    {blockDialog.mode === 'add' ? '♥ Add Block' : '♥ Save Changes'}
                  </button>
                  <button
                    type="button"
                    className="pixel-btn"
                    onClick={() => {
                      setBlockDialog(null)
                      setFormError('')
                    }}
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
