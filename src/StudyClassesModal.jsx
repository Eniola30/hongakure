import { useEffect, useState } from 'react'
import {
  EMBLEM_GROUPS,
  PIXEL_EMBLEMS,
  PixelEmblem,
  PixelPencil,
} from './icons.jsx'
import {
  ContextDeleteItem,
  PixelContextMenu,
  useItemContextTrigger,
} from './PixelContextMenu.jsx'
import { PixelWindow } from './PixelWindow.jsx'
import {
  ClassBadge,
  STUDY_COLORS,
  normalizeStudyColor,
  normalizeStudyIcon,
} from './studyMeta.jsx'

export function StudyClassesModal({
  classes,
  onClose,
  onAddClass,
  onUpdateClass,
  onDeleteClass,
}) {
  const [editing, setEditing] = useState(null)
  const [emblemGroup, setEmblemGroup] = useState('all')
  const [classMenu, setClassMenu] = useState(null)
  const [nameError, setNameError] = useState('')

  const classContextTrigger = useItemContextTrigger((x, y, cls) => {
    setClassMenu({ x, y, openedAt: Date.now(), cls })
  })

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        if (classMenu) {
          setClassMenu(null)
        } else if (editing) {
          setEditing(null)
          setNameError('')
        } else {
          onClose()
        }
      }
    }
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey, true)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKey, true)
    }
  }, [editing, classMenu, onClose])

  function startNewClass() {
    setClassMenu(null)
    setNameError('')
    setEmblemGroup('all')
    setEditing({
      mode: 'add',
      id: null,
      name: '',
      icon: 'book',
      color: 'pink',
    })
  }

  function startEditClass(cls) {
    setClassMenu(null)
    setNameError('')
    setEmblemGroup('all')
    setEditing({
      mode: 'edit',
      id: cls.id,
      name: cls.name || '',
      icon: normalizeStudyIcon(cls.icon),
      color: normalizeStudyColor(cls.color),
    })
  }

  function handleSubmit(event) {
    event.preventDefault()
    if (!editing) return
    const cleanName = editing.name.trim()
    if (!cleanName) {
      setNameError('Please enter a class name.')
      return
    }
    const duplicate = classes.find(
      (cls) =>
        cls.id !== editing.id &&
        String(cls.name || '').trim().toLowerCase() === cleanName.toLowerCase(),
    )
    if (duplicate) {
      setNameError(`A class named "${duplicate.name}" already exists.`)
      return
    }

    const payload = {
      name: cleanName,
      icon: normalizeStudyIcon(editing.icon),
      color: normalizeStudyColor(editing.color),
    }

    if (editing.mode === 'add') {
      onAddClass(payload)
    } else {
      onUpdateClass(editing.id, payload)
    }
    setNameError('')
    setEditing(null)
  }

  const previewClass = editing
    ? {
        name: editing.name.trim() || 'Class Name',
        icon: normalizeStudyIcon(editing.icon),
        color: normalizeStudyColor(editing.color),
      }
    : null

  return (
    <div
      className="modal-backdrop study-classes-backdrop"
      onClick={() => {
        setEditing(null)
        onClose()
      }}
    >
      <div
        className="modal-slot edit-dialog-slot study-classes-slot"
        role="dialog"
        aria-modal="true"
        aria-labelledby="study-classes-title"
        onClick={(event) => event.stopPropagation()}
      >
        <PixelWindow title="study_classes.dlg" onClose={onClose}>
          <div className="shelf-dialog-form">
            <div className="study-panel-header">
              <div className="study-day-heading">
                <h2 id="study-classes-title">Study Classes</h2>
                <span className="tag shelf-count-tag">{classes.length}</span>
              </div>
              {!editing && (
                <button type="button" className="pixel-btn mini-btn" onClick={startNewClass}>
                  + New Class
                </button>
              )}
            </div>

            <p className="muted study-empty">
              Create classes with custom pixel icons and colors to tag checklist tasks, exams,
              notes, and timetable blocks.
            </p>

            {editing ? (
              <form className="study-class-form" onSubmit={handleSubmit}>
                <div className="study-class-preview-row">
                  <span className="muted control-caption">Preview</span>
                  <ClassBadge studyClass={previewClass} iconSize={16} />
                </div>

                <label className="book-edit-field">
                  <span className="muted">Class Name *</span>
                  <input
                    type="text"
                    className="pixel-input"
                    placeholder="e.g. Biology, Calculus II, Anatomy"
                    value={editing.name}
                    onChange={(event) => {
                      setNameError('')
                      setEditing((prev) => ({ ...prev, name: event.target.value }))
                    }}
                    autoFocus
                    required
                  />
                </label>

                {nameError && <p className="upload-error">{nameError}</p>}

                <div className="book-edit-field">
                  <span className="muted">Color Tag</span>
                  <div className="study-color-grid" role="group" aria-label="Class color tag">
                    {STUDY_COLORS.map((color) => (
                      <button
                        key={color.id}
                        type="button"
                        className="pixel-btn mini-btn study-color-btn"
                        aria-pressed={editing.color === color.id}
                        onClick={() =>
                          setEditing((prev) => ({ ...prev, color: color.id }))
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

                <div className="book-edit-field">
                  <div className="nb-emblem-header">
                    <span className="muted">
                      Pixel Icon
                      {normalizeStudyIcon(editing.icon) !== 'none' &&
                        ` · ${PIXEL_EMBLEMS.find((e) => e.id === normalizeStudyIcon(editing.icon))?.label ?? ''}`}
                    </span>
                  </div>
                  <div
                    className="btn-segment nb-emblem-tabs"
                    role="group"
                    aria-label="Filter icons by category"
                  >
                    {EMBLEM_GROUPS.map((group) => (
                      <button
                        key={group.id}
                        type="button"
                        className="pixel-btn"
                        aria-pressed={emblemGroup === group.id}
                        onClick={() => setEmblemGroup(group.id)}
                      >
                        {group.label}
                      </button>
                    ))}
                  </div>
                  <div className="nb-emblem-grid" role="group" aria-label="Class pixel icon">
                    {PIXEL_EMBLEMS.filter(
                      (item) =>
                        item.id === 'none' ||
                        emblemGroup === 'all' ||
                        (item.groups ?? []).includes(emblemGroup),
                    ).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className="pixel-btn nb-emblem-btn"
                        title={item.label}
                        aria-label={item.label}
                        aria-pressed={normalizeStudyIcon(editing.icon) === item.id}
                        onClick={() =>
                          setEditing((prev) => ({ ...prev, icon: item.id }))
                        }
                      >
                        {item.id === 'none' ? (
                          '× None'
                        ) : (
                          <PixelEmblem emblem={item.id} size={22} />
                        )}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="modal-actions">
                  <button type="submit" className="pixel-btn">
                    {editing.mode === 'add' ? '♥ Create Class' : '♥ Save Class'}
                  </button>
                  <button
                    type="button"
                    className="pixel-btn"
                    onClick={() => {
                      setEditing(null)
                      setNameError('')
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : classes.length === 0 ? (
              <div className="study-classes-empty-box">
                <p className="muted">
                  No Study Classes created yet. Click &ldquo;+ New Class&rdquo; to create your
                  first class!
                </p>
              </div>
            ) : (
              <div className="study-classes-list">
                {classes.map((cls) => (
                  <div
                    key={cls.id}
                    className="study-class-manage-row study-context-target"
                    title="Right-click (or press and hold on touch) to edit or delete"
                    {...classContextTrigger.getHandlers(cls)}
                  >
                    <ClassBadge studyClass={cls} iconSize={18} />
                  </div>
                ))}
                <p className="muted shelves-hint">
                  Tip: Right-click (or press and hold on touch) any class to edit or delete it.
                </p>
              </div>
            )}

            {!editing && (
              <div className="modal-actions">
                <button type="button" className="pixel-btn" onClick={onClose}>
                  Done
                </button>
              </div>
            )}
          </div>
        </PixelWindow>
      </div>

      {classMenu && (
        <PixelContextMenu
          x={classMenu.x}
          y={classMenu.y}
          openedAt={classMenu.openedAt}
          ariaLabel="Study class actions"
          onClose={() => setClassMenu(null)}
        >
          <button
            type="button"
            role="menuitem"
            className="context-item"
            onClick={() => startEditClass(classMenu.cls)}
          >
            <PixelPencil /> Edit class
          </button>
          <ContextDeleteItem
            label="Delete class"
            confirmLabel={`Delete “${classMenu.cls.name}”?`}
            onConfirm={() => {
              onDeleteClass(classMenu.cls.id)
              setClassMenu(null)
            }}
          />
        </PixelContextMenu>
      )}
    </div>
  )
}
