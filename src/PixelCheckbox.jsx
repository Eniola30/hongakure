import { useEffect, useState } from 'react'
import {
  CHECKBOX_STYLE_EVENT,
  CHECKBOX_STYLE_KEY,
  WRITING_CHECK_MODE_EVENT,
  WRITING_CHECK_MODE_KEY,
  applyCheckboxStyleAttribute,
  buildChecklistItemHtml,
  buildPixelCheckboxSvgMarkup,
  checkboxAriaChecked,
  checkboxStateLabel,
  checkboxTooltip,
  getTaskCheckboxState,
  loadCheckboxStyle,
  loadWritingCheckMode,
  nextCheckboxState,
  normalizeCheckboxState,
  normalizeCheckboxStyle,
  normalizeWritingCheckMode,
  richHtmlToMarkdown,
  saveCheckboxStyle,
  saveWritingCheckMode,
  upgradeLegacyChecklistsInHtml,
} from './checkboxHelpers.js'

export {
  CHECKBOX_STYLE_EVENT,
  CHECKBOX_STYLE_KEY,
  WRITING_CHECK_MODE_EVENT,
  WRITING_CHECK_MODE_KEY,
  applyCheckboxStyleAttribute,
  buildChecklistItemHtml,
  buildPixelCheckboxSvgMarkup,
  checkboxAriaChecked,
  checkboxStateLabel,
  checkboxTooltip,
  getTaskCheckboxState,
  loadCheckboxStyle,
  loadWritingCheckMode,
  nextCheckboxState,
  normalizeCheckboxState,
  normalizeCheckboxStyle,
  normalizeWritingCheckMode,
  richHtmlToMarkdown,
  saveCheckboxStyle,
  saveWritingCheckMode,
  upgradeLegacyChecklistsInHtml,
}

export function useCheckboxStyle() {
  const [cbStyle, setCbStyle] = useState(loadCheckboxStyle)

  useEffect(() => {
    applyCheckboxStyleAttribute(cbStyle)
  }, [cbStyle])

  useEffect(() => {
    const sync = () => {
      const next = loadCheckboxStyle()
      applyCheckboxStyleAttribute(next)
      setCbStyle(next)
    }
    window.addEventListener(CHECKBOX_STYLE_EVENT, sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener(CHECKBOX_STYLE_EVENT, sync)
      window.removeEventListener('storage', sync)
    }
  }, [])

  return cbStyle
}

export function useWritingCheckMode() {
  const [mode, setMode] = useState(loadWritingCheckMode)

  useEffect(() => {
    const sync = () => setMode(loadWritingCheckMode())
    window.addEventListener(WRITING_CHECK_MODE_EVENT, sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener(WRITING_CHECK_MODE_EVENT, sync)
      window.removeEventListener('storage', sync)
    }
  }, [])

  return mode
}

/**
 * Reusable React component rendering the crisp 12x12 pixel-art checkbox SVG.
 */
export function PixelCheckboxIcon({ state = 'todo', completeStyle = null, size = 18 }) {
  const clean = normalizeCheckboxState(state)
  const bgFill =
    clean === 'complete'
      ? 'var(--pink)'
      : clean === 'in_progress'
        ? 'var(--soft)'
        : 'var(--window)'

  const forceStyleClass =
    completeStyle === 'cross'
      ? ' force-cross'
      : completeStyle === 'check'
        ? ' force-check'
        : ''

  return (
    <svg
      className={`px-cb-svg is-${clean}${forceStyleClass}`}
      width={size}
      height={size}
      viewBox="0 0 12 12"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      <rect x="0" y="0" width="12" height="12" fill="var(--edge)" />
      <rect x="1" y="1" width="10" height="10" fill={bgFill} />

      {clean === 'in_progress' && (
        <>
          <rect x="1" y="9" width="10" height="2" fill="var(--pink)" />
          <rect x="2" y="5" width="2" height="2" fill="var(--ink)" />
          <rect x="5" y="5" width="2" height="2" fill="var(--ink)" />
          <rect x="8" y="5" width="2" height="2" fill="var(--ink)" />
        </>
      )}

      {clean === 'complete' && (
        <>
          <g className="px-cb-mark-check" fill="var(--cb-mark, #3a202c)">
            <rect x="9" y="3" width="1" height="2" />
            <rect x="8" y="4" width="1" height="2" />
            <rect x="7" y="5" width="1" height="2" />
            <rect x="6" y="6" width="1" height="2" />
            <rect x="4" y="7" width="2" height="2" />
            <rect x="3" y="6" width="1" height="2" />
            <rect x="2" y="5" width="1" height="2" />
          </g>
          <g className="px-cb-mark-cross" fill="var(--cb-mark, #3a202c)">
            <rect x="2" y="2" width="2" height="1" />
            <rect x="8" y="2" width="2" height="1" />
            <rect x="3" y="3" width="2" height="1" />
            <rect x="7" y="3" width="2" height="1" />
            <rect x="4" y="4" width="4" height="1" />
            <rect x="5" y="5" width="2" height="2" />
            <rect x="4" y="7" width="4" height="1" />
            <rect x="3" y="8" width="2" height="1" />
            <rect x="7" y="8" width="2" height="1" />
            <rect x="2" y="9" width="2" height="1" />
            <rect x="8" y="9" width="2" height="1" />
          </g>
        </>
      )}
    </svg>
  )
}
