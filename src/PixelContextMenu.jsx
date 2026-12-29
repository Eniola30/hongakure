import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { PixelBin } from './icons.jsx'

const VIEWPORT_PAD = 8

/**
 * Clamps context menu coordinates safely inside the viewport edges.
 */
export function clampContextMenuPos(
  clientX,
  clientY,
  menuWidth = 204,
  menuHeight = 220,
  viewportW = typeof window !== 'undefined' ? window.innerWidth : 1024,
  viewportH = typeof window !== 'undefined' ? window.innerHeight : 768,
) {
  const maxX = Math.max(VIEWPORT_PAD, viewportW - menuWidth - VIEWPORT_PAD)
  const maxY = Math.max(VIEWPORT_PAD, viewportH - menuHeight - VIEWPORT_PAD)
  return {
    x: Math.round(Math.min(Math.max(VIEWPORT_PAD, Number(clientX) || 0), maxX)),
    y: Math.round(Math.min(Math.max(VIEWPORT_PAD, Number(clientY) || 0), maxY)),
  }
}

/**
 * Reusable hook attaching both desktop right-click (`onContextMenu`) and
 * Android/touchscreen 500ms press-and-hold (`onTouchStart/Move/End/Cancel`)
 * to item cards, list rows, or category chips.
 */
export function useItemContextTrigger(onOpenAt, { delay = 500, moveThreshold = 10 } = {}) {
  const timerRef = useRef(null)
  const originRef = useRef(null)
  const longPressAtRef = useRef(0)
  const openRef = useRef(onOpenAt)
  openRef.current = onOpenAt

  const clearTimer = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }

  useEffect(() => {
    return () => clearTimer()
  }, [])

  function wasLongPress() {
    return Date.now() - longPressAtRef.current < 450
  }

  function getHandlers(payload, { allowInteractive = false, ignoreSelector = '' } = {}) {
    return {
      onContextMenu: (event) => {
        event.preventDefault()
        event.stopPropagation()
        clearTimer()
        openRef.current?.(event.clientX, event.clientY, payload, { viaTouch: false })
      },
      onTouchStart: (event) => {
        if (!event.touches || event.touches.length !== 1) return
        if (ignoreSelector && event.target?.closest?.(ignoreSelector)) return
        if (
          !allowInteractive &&
          event.target?.closest?.('button, input, select, textarea, a, label')
        ) {
          return
        }
        const touch = event.touches[0]
        originRef.current = { x: touch.clientX, y: touch.clientY }
        clearTimer()
        timerRef.current = setTimeout(() => {
          timerRef.current = null
          longPressAtRef.current = Date.now()
          try {
            if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
              navigator.vibrate(15)
            }
          } catch {
            /* Haptic feedback is optional. */
          }
          openRef.current?.(touch.clientX, touch.clientY, payload, { viaTouch: true })
        }, delay)
      },
      onTouchMove: (event) => {
        if (!timerRef.current || !originRef.current) return
        const touch = event.touches?.[0]
        if (!touch) return
        const dx = touch.clientX - originRef.current.x
        const dy = touch.clientY - originRef.current.y
        if (Math.hypot(dx, dy) > moveThreshold) {
          clearTimer()
        }
      },
      onTouchEnd: (event) => {
        clearTimer()
        if (Date.now() - longPressAtRef.current < 450) {
          event.preventDefault()
        }
      },
      onTouchCancel: () => {
        clearTimer()
      },
    }
  }

  return { getHandlers, wasLongPress, cancelLongPress: clearTimer }
}

/**
 * Reusable inline-confirmation Delete action inside a PixelContextMenu.
 * Clicking once asks for confirmation right inside the menu so users never
 * accidentally delete an item.
 */
export function ContextDeleteItem({
  label = 'Delete',
  confirmLabel = 'Delete this item?',
  confirmActionLabel = 'Yes, Delete',
  onConfirm,
}) {
  const [confirming, setConfirming] = useState(false)

  if (confirming) {
    return (
      <div className="context-confirm-box" role="group" aria-label={confirmLabel}>
        <span className="context-confirm-label">{confirmLabel}</span>
        <div className="context-confirm-actions">
          <button
            type="button"
            role="menuitem"
            className="pixel-btn mini-btn danger-btn"
            onClick={() => {
              setConfirming(false)
              onConfirm?.()
            }}
          >
            {confirmActionLabel}
          </button>
          <button
            type="button"
            role="menuitem"
            className="pixel-btn mini-btn"
            onClick={() => setConfirming(false)}
          >
            Cancel
          </button>
        </div>
      </div>
    )
  }

  return (
    <button
      type="button"
      role="menuitem"
      className="context-item danger"
      onClick={() => setConfirming(true)}
    >
      <PixelBin /> {label}
    </button>
  )
}

/**
 * Reusable retro pixel-styled floating context menu rendered in a body portal
 * with live viewport edge clamping and safe Escape / outside-click dismissal.
 */
export function PixelContextMenu({
  x,
  y,
  openedAt = 0,
  ariaLabel = 'Item actions',
  onClose,
  children,
}) {
  const menuRef = useRef(null)
  const [pos, setPos] = useState(() => clampContextMenuPos(x, y))

  useLayoutEffect(() => {
    const el = menuRef.current
    if (!el) {
      setPos(clampContextMenuPos(x, y))
      return
    }
    const rect = el.getBoundingClientRect()
    setPos(
      clampContextMenuPos(
        x,
        y,
        Math.ceil(rect.width) || 190,
        Math.ceil(rect.height) || 140,
      ),
    )
  }, [x, y, children])

  useEffect(() => {
    const onOutsideClick = () => {
      if (openedAt && Date.now() - openedAt < 380) return
      onClose?.()
    }
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onClose?.()
      }
    }
    const onScroll = (event) => {
      if (event.target?.closest?.('.context-menu')) return
      onClose?.()
    }
    const onResize = () => {
      onClose?.()
    }

    window.addEventListener('click', onOutsideClick)
    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('click', onOutsideClick)
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onResize)
    }
  }, [onClose, openedAt])

  const menuEl = (
    <div
      ref={menuRef}
      className="context-menu"
      role="menu"
      aria-label={ariaLabel}
      style={{ left: `${pos.x}px`, top: `${pos.y}px` }}
      onClick={(event) => event.stopPropagation()}
      onContextMenu={(event) => {
        event.preventDefault()
        event.stopPropagation()
      }}
    >
      {children}
    </div>
  )

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(menuEl, document.body)
  }
  return menuEl
}
