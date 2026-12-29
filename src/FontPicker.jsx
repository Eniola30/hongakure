import { useEffect, useRef, useState } from 'react'

export function PixelPicker({
  options,
  value,
  onChange,
  ariaLabel = 'Choose option',
  className = '',
  placeholder = '',
}) {
  const [open, setOpen] = useState(false)
  const [openUp, setOpenUp] = useState(false)
  const wrapRef = useRef(null)
  const active = options.find((item) => item.id === value) ?? (placeholder ? null : options[0])

  function toggleOpen() {
    setOpen((prev) => {
      if (!prev && wrapRef.current) {
        const rect = wrapRef.current.getBoundingClientRect()
        const spaceBelow = window.innerHeight - rect.bottom
        setOpenUp(spaceBelow < 240 && rect.top > spaceBelow)
      }
      return !prev
    })
  }

  useEffect(() => {
    if (!open) return undefined
    const onPointerDown = (event) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target)) {
        setOpen(false)
      }
    }
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  return (
    <div ref={wrapRef} className={`font-picker-wrap${className ? ` ${className}` : ''}`}>
      <button
        type="button"
        className="pixel-select font-picker-btn"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={toggleOpen}
      >
        <span
          className="font-picker-sample"
          style={active?.fontFamily ? { fontFamily: active.fontFamily } : undefined}
        >
          {active?.swatch && (
            <span
              className="tone-swatch"
              style={{ backgroundColor: active.swatch }}
              aria-hidden="true"
            />
          )}
          {active?.icon && (
            <span className="picker-option-icon" aria-hidden="true">
              {active.icon}
            </span>
          )}
          <span className="font-picker-text">{active ? active.label : placeholder}</span>
        </span>
        <span className="font-picker-caret" aria-hidden="true">
          ▾
        </span>
      </button>

      {open && (
        <div
          className={`font-picker-menu${openUp ? ' open-up' : ''}`}
          role="listbox"
          aria-label={ariaLabel}
        >
          {options.map((item) => {
            const isSelected = active && item.id === active.id
            return (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={Boolean(isSelected)}
                className={`context-item font-picker-option${isSelected ? ' active' : ''}`}
                style={item.fontFamily ? { fontFamily: item.fontFamily } : undefined}
                onClick={() => {
                  onChange(item.id)
                  setOpen(false)
                }}
              >
                {item.swatch && (
                  <span
                    className="tone-swatch"
                    style={{ backgroundColor: item.swatch }}
                    aria-hidden="true"
                  />
                )}
                {item.icon && (
                  <span className="picker-option-icon" aria-hidden="true">
                    {item.icon}
                  </span>
                )}
                <span>{item.label}</span>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

export function FontPicker({ fonts, value, onChange, ariaLabel = 'Choose font', className = '' }) {
  const options = fonts.map((item) => ({
    id: item.id,
    label: item.label,
    fontFamily: item.family,
  }))
  return (
    <PixelPicker
      options={options}
      value={value}
      onChange={onChange}
      ariaLabel={ariaLabel}
      className={className}
    />
  )
}
