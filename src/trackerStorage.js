/**
 * Shared Tracker storage & session logging helpers used by both Study Timer
 * and TrackerView. All keys start with `pink-shelf-` so they are automatically
 * included in manual Export/Import backups and Google Drive sync.
 */

export const TRACKER_STORAGE_KEY = 'pink-shelf-tracker'
export const TRACKER_SESSIONS_KEY = 'pink-shelf-tracker-sessions'
export const TRACKER_UPDATED_EVENT = 'pink-tracker-updated'
export const MIN_TRACKED_SESSION_SECONDS = 10

const STUDY_KEY_PREFIX = 'study:'
const MAX_STORED_SESSIONS = 500

export function isStudyEntryKey(key) {
  return key === 'studying' || String(key || '').startsWith(STUDY_KEY_PREFIX)
}

export function getEntryType(key) {
  return isStudyEntryKey(key) ? 'study' : 'reading'
}

export function makeStudyEntryKey(subject) {
  const clean = String(subject || '').trim()
  return clean ? `${STUDY_KEY_PREFIX}${clean}` : 'studying'
}

export function formatStudyEntryLabel(key) {
  if (key === 'studying') return 'Studying'
  const str = String(key || '')
  if (str.startsWith(STUDY_KEY_PREFIX)) {
    const subject = str.slice(STUDY_KEY_PREFIX.length).trim()
    return subject ? `Study · ${subject}` : 'Studying'
  }
  return str
}

export function formatDurationClock(totalSeconds) {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0))
  const hrs = Math.floor(safe / 3600)
  const mins = Math.floor((safe % 3600) / 60)
  const secs = safe % 60
  const mm = String(mins).padStart(2, '0')
  const ss = String(secs).padStart(2, '0')
  return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`
}

export function loadTrackerSessions() {
  try {
    const raw = localStorage.getItem(TRACKER_SESSIONS_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed)
      ? parsed.filter((item) => item && typeof item === 'object' && typeof item.id === 'string')
      : []
  } catch {
    return []
  }
}

export function saveTrackerSessions(sessions) {
  try {
    const clean = Array.isArray(sessions) ? sessions.slice(0, MAX_STORED_SESSIONS) : []
    localStorage.setItem(TRACKER_SESSIONS_KEY, JSON.stringify(clean))
  } catch {
    /* Ignore storage restrictions. */
  }
}

export function clearTrackerSessionsForDate(dateKey, { silent = false } = {}) {
  if (!dateKey) return
  const sessions = loadTrackerSessions()
  const filtered = sessions.filter((session) => session.date !== dateKey)
  if (filtered.length !== sessions.length) {
    saveTrackerSessions(filtered)
    if (!silent) {
      window.dispatchEvent(new Event(TRACKER_UPDATED_EVENT))
    }
    window.dispatchEvent(new Event('village-data-dirty'))
  }
}

/**
 * Logs a completed or manually saved Study session directly into the existing
 * Tracker data (`pink-shelf-tracker`) plus detailed session history
 * (`pink-shelf-tracker-sessions`).
 *
 * Enforces the same 10-second minimum rule as the Reading Tracker so accidental
 * clicks are ignored.
 */
export function logStudySessionToTracker({
  durationSeconds,
  subject = '',
  taskTitle = '',
  mode = 'stopwatch',
  endedAt = new Date(),
}) {
  const secs = Math.floor(Number(durationSeconds) || 0)
  if (secs < MIN_TRACKED_SESSION_SECONDS) {
    return { logged: false, reason: 'too-short', durationSeconds: secs }
  }

  const when = endedAt instanceof Date && !Number.isNaN(endedAt.getTime()) ? endedAt : new Date()
  const year = when.getFullYear()
  const month = when.getMonth() + 1
  const day = when.getDate()
  const monthKey = `${year}-${String(month).padStart(2, '0')}`
  const dateKey = `${monthKey}-${String(day).padStart(2, '0')}`
  const cleanSubject = String(subject || '').trim()
  const cleanTask = String(taskTitle || '').trim()
  const entryKey = makeStudyEntryKey(cleanSubject)
  const durationMinutes = Math.max(1, Math.round(secs / 60))

  try {
    const raw = localStorage.getItem(TRACKER_STORAGE_KEY)
    const all = raw ? JSON.parse(raw) : {}
    const monthObj =
      all[monthKey] && typeof all[monthKey] === 'object' ? { ...all[monthKey] } : {}
    const dayData = monthObj[day]
    const entries =
      dayData && typeof dayData === 'object'
        ? { ...dayData }
        : typeof dayData === 'number' && dayData > 0
          ? { general: dayData }
          : {}
    entries[entryKey] = (Number(entries[entryKey]) || 0) + durationMinutes
    monthObj[day] = entries
    all[monthKey] = monthObj
    localStorage.setItem(TRACKER_STORAGE_KEY, JSON.stringify(all))
  } catch {
    /* Ignore storage restrictions. */
  }

  const record = {
    id: `sess-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    type: 'study',
    subject: cleanSubject || 'Studying',
    taskTitle: cleanTask,
    entryKey,
    mode,
    durationSeconds: secs,
    durationMinutes,
    date: dateKey,
    timestamp: when.toISOString(),
  }

  const existing = loadTrackerSessions()
  saveTrackerSessions([record, ...existing])

  window.dispatchEvent(new Event(TRACKER_UPDATED_EVENT))
  window.dispatchEvent(new Event('village-data-dirty'))

  return { logged: true, session: record }
}
