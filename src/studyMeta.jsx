import { PIXEL_EMBLEMS, PixelEmblem } from './icons.jsx'

export const STUDY_COLORS = [
  { id: 'pink', label: 'Sakura', swatch: '#e8acc4' },
  { id: 'berry', label: 'Berry', swatch: '#dca0b2' },
  { id: 'peach', label: 'Peach', swatch: '#f2b99b' },
  { id: 'butter', label: 'Butter', swatch: '#f3de9c' },
  { id: 'matcha', label: 'Matcha', swatch: '#9ad4b8' },
  { id: 'sky', label: 'Sky', swatch: '#add7f5' },
  { id: 'periwinkle', label: 'Periwinkle', swatch: '#ced4f2' },
  { id: 'lavender', label: 'Lavender', swatch: '#c6a8eb' },
]

export const VALID_STUDY_COLOR_IDS = new Set(STUDY_COLORS.map((item) => item.id))
export const VALID_EMBLEM_IDS = new Set(PIXEL_EMBLEMS.map((item) => item.id))

export function normalizeStudyColor(colorId) {
  return VALID_STUDY_COLOR_IDS.has(colorId) ? colorId : 'pink'
}

export function normalizeStudyIcon(iconId) {
  return VALID_EMBLEM_IDS.has(iconId) ? iconId : 'none'
}

export const PRIORITY_OPTIONS = [
  { id: 'none', label: 'None', shortLabel: 'None', rank: 3 },
  { id: 'high', label: 'Red Flag (High)', shortLabel: 'High', rank: 0 },
  { id: 'medium', label: 'Yellow Flag (Medium)', shortLabel: 'Medium', rank: 1 },
  { id: 'low', label: 'Green Flag (Low)', shortLabel: 'Low', rank: 2 },
]

export const PRIORITY_MAP = Object.fromEntries(PRIORITY_OPTIONS.map((item) => [item.id, item]))

export function normalizePriority(value) {
  return value === 'high' || value === 'medium' || value === 'low' ? value : 'none'
}

export function priorityRank(value) {
  return PRIORITY_MAP[normalizePriority(value)]?.rank ?? 3
}

/**
 * Resolves the Study Class linked to an exam, checklist task, note, or timetable block.
 * Matches by explicit `classId` first, then falls back to case-insensitive `subject` name
 * so items created before classes existed automatically pick up matching class icons & colors.
 */
export function resolveStudyClass(item, classes = []) {
  if (!item || !Array.isArray(classes) || classes.length === 0) return null
  if (item.classId) {
    const byId = classes.find((cls) => cls.id === item.classId)
    if (byId) return byId
  }
  const subj = String(item.subject || '').trim().toLowerCase()
  if (subj) {
    const byName = classes.find((cls) => String(cls.name || '').trim().toLowerCase() === subj)
    if (byName) return byName
  }
  return null
}

const FLAG_COLORS = {
  high: { pole: '#5c2430', fill: '#e63956', hi: '#ff8da1', shade: '#b51d38' },
  medium: { pole: '#5e4710', fill: '#f2b824', hi: '#ffe484', shade: '#c98e0a' },
  low: { pole: '#1a4f31', fill: '#3cb86e', hi: '#8be8b0', shade: '#248a4e' },
}

export function PixelFlag({ priority, size = 14 }) {
  const palette = FLAG_COLORS[priority]
  if (!palette) return null
  return (
    <svg
      className="study-pixel-flag"
      width={size}
      height={size}
      viewBox="0 0 12 12"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      <rect x="2" y="1" width="1" height="10" fill={palette.pole} />
      <rect x="1" y="10" width="3" height="1" fill={palette.pole} />
      <rect x="3" y="1" width="7" height="1" fill={palette.hi} />
      <rect x="3" y="2" width="8" height="2" fill={palette.fill} />
      <rect x="3" y="4" width="7" height="2" fill={palette.fill} />
      <rect x="3" y="6" width="6" height="1" fill={palette.shade} />
      <rect x="9" y="2" width="1" height="2" fill={palette.shade} />
    </svg>
  )
}

export function ClassBadge({ studyClass, fallbackLabel = '', iconSize = 15 }) {
  if (studyClass) {
    const color = normalizeStudyColor(studyClass.color)
    const icon = normalizeStudyIcon(studyClass.icon)
    return (
      <span className="tag study-class-badge" data-color={color}>
        {icon !== 'none' && <PixelEmblem emblem={icon} size={iconSize} />}
        <span>{studyClass.name}</span>
      </span>
    )
  }
  const clean = String(fallbackLabel || '').trim()
  if (!clean) return null
  return <span className="tag study-subject-tag">{clean}</span>
}

export function PriorityBadge({ priority }) {
  const normalized = normalizePriority(priority)
  if (normalized === 'none') return null
  const meta = PRIORITY_MAP[normalized]
  return (
    <span className={`tag study-flag-badge is-${normalized}`}>
      <PixelFlag priority={normalized} size={13} />
      <span>{meta.shortLabel}</span>
    </span>
  )
}
