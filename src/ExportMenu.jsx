import { useEffect, useRef, useState } from 'react'

/**
 * Reusable pixel-styled Export dropdown popover.
 * Supports flat `formats` or grouped `groups` ([{ heading, formats }]),
 * async export feedback ("Exporting…"), and click-outside / Escape dismissal.
 */
export function ExportMenu({
  label = '↓ Export',
  buttonClassName = 'pixel-btn',
  formats = null,
  groups = null,
  onSelect,
  align = 'right',
  direction = 'down',
  disabled = false,
  title = 'Export in multiple formats',
}) {
  const [open, setOpen] = useState(false)
  const [busyFormat, setBusyFormat] = useState('')
  const [errorMsg, setErrorMsg] = useState('')
  const wrapRef = useRef(null)

  const resolvedGroups = Array.isArray(groups)
    ? groups.filter((g) => Array.isArray(g.formats) && g.formats.length > 0)
    : Array.isArray(formats) && formats.length > 0
      ? [{ heading: '', formats }]
      : []

  useEffect(() => {
    if (!open) return undefined
    const onPointerDown = (event) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target)) {
        setOpen(false)
      }
    }
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  async function handleChoose(fmt) {
    if (busyFormat) return
    setErrorMsg('')
    setBusyFormat(fmt.id)
    try {
      await onSelect(fmt.id)
      setOpen(false)
    } catch (error) {
      setErrorMsg(error?.message || `Could not export .${fmt.ext}`)
    } finally {
      setBusyFormat('')
    }
  }

  return (
    <div
      ref={wrapRef}
      className="export-menu-wrap"
      onClick={(event) => event.stopPropagation()}
    >
      <button
        type="button"
        className={buttonClassName}
        disabled={disabled || Boolean(busyFormat)}
        aria-expanded={open}
        aria-haspopup="menu"
        title={title}
        onClick={() => {
          setErrorMsg('')
          setOpen((v) => !v)
        }}
      >
        {busyFormat ? `Exporting .${busyFormat}…` : `${label} ▾`}
      </button>

      {open && (
        <div
          className={`export-menu-pop align-${align} dir-${direction}`}
          role="menu"
          aria-label="Export formats"
        >
          {resolvedGroups.map((group, gIdx) => (
            <div key={group.heading || gIdx} className="export-menu-group">
              {group.heading && <p className="export-menu-heading">{group.heading}</p>}
              {group.formats.map((fmt) => (
                <button
                  key={fmt.id}
                  type="button"
                  role="menuitem"
                  className="context-item export-menu-item"
                  disabled={Boolean(busyFormat)}
                  onClick={() => handleChoose(fmt)}
                >
                  <span>{fmt.label.replace(/\s*\(\.[^)]+\)$/, '')}</span>
                  <span className="export-ext-badge">.{fmt.ext}</span>
                </button>
              ))}
            </div>
          ))}
          {errorMsg && <p className="upload-error export-menu-err">{errorMsg}</p>}
        </div>
      )}
    </div>
  )
}
