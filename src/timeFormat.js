import { useEffect, useState } from 'react'

export const TIME_FORMAT_KEY = 'pink-shelf-time-format'
export const TIME_FORMAT_EVENT = 'pink-time-format-changed'

export function normalizeTimeFormat(value) {
  return value === '12h' ? '12h' : '24h'
}

export function loadTimeFormat() {
  try {
    return normalizeTimeFormat(localStorage.getItem(TIME_FORMAT_KEY))
  } catch {
    return '24h'
  }
}

export function saveTimeFormat(nextFormat) {
  const clean = normalizeTimeFormat(nextFormat)
  try {
    localStorage.setItem(TIME_FORMAT_KEY, clean)
  } catch {
    /* Ignore storage restrictions. */
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(TIME_FORMAT_EVENT))
    window.dispatchEvent(new Event('village-data-dirty'))
  }
  return clean
}

export function useTimeFormat() {
  const [timeFormat, setTimeFormat] = useState(loadTimeFormat)

  useEffect(() => {
    const sync = () => setTimeFormat(loadTimeFormat())
    window.addEventListener(TIME_FORMAT_EVENT, sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener(TIME_FORMAT_EVENT, sync)
      window.removeEventListener('storage', sync)
    }
  }, [])

  return timeFormat
}

/**
 * Formats an hour (0–23) and minute (0–59) strictly according to the chosen time format:
 * - '24h': always pads hours and minutes to 2 digits (e.g., "09:00", "09:05", "21:00")
 * - '12h': never puts a leading zero before single-digit hours, keeps 2-digit minutes
 *          with lowercase am/pm (e.g., "9:05 am", "9:05 pm", "12:00 pm")
 */
export function formatTimeParts(hours24, minutes, format = loadTimeFormat()) {
  const h = Number(hours24)
  const m = Number(minutes)
  if (!Number.isInteger(h) || h < 0 || h > 23 || !Number.isInteger(m) || m < 0 || m > 59) {
    return ''
  }
  const mm = String(m).padStart(2, '0')
  if (normalizeTimeFormat(format) === '12h') {
    const suffix = h >= 12 ? 'pm' : 'am'
    const hours12 = h % 12 || 12
    return `${hours12}:${mm} ${suffix}`
  }
  const hh = String(h).padStart(2, '0')
  return `${hh}:${mm}`
}

/**
 * Formats an "HH:MM" (or "H:MM") clock string stored by `<input type="time">`.
 */
export function formatClockString(timeStr, format = loadTimeFormat()) {
  const raw = String(timeStr || '').trim()
  if (!raw) return ''
  const match = /^(\d{1,2}):(\d{2})$/.exec(raw)
  if (!match) return raw
  const formatted = formatTimeParts(Number(match[1]), Number(match[2]), format)
  return formatted || raw
}

/**
 * Formats the clock time portion of a Date, timestamp number, or ISO date string.
 */
export function formatClockFromDate(input, format = loadTimeFormat()) {
  if (input === null || input === undefined || input === '') return ''
  const date = input instanceof Date ? input : new Date(input)
  if (Number.isNaN(date.getTime())) return ''
  return formatTimeParts(date.getHours(), date.getMinutes(), format)
}

/**
 * Formats a date+time timestamp (e.g., Sync time, Note last-edited, Study session time)
 * using the active 24-hour or 12-hour preference.
 */
export function formatTimestamp(
  input,
  format = loadTimeFormat(),
  { todayPrefix = false, separator = ', ', includeYearIfDifferent = false } = {},
) {
  if (input === null || input === undefined || input === '') return ''
  const date = input instanceof Date ? input : new Date(input)
  if (Number.isNaN(date.getTime())) return ''
  const now = new Date()
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  const timeText = formatTimeParts(date.getHours(), date.getMinutes(), format)
  if (sameDay) {
    return todayPrefix ? `Today, ${timeText}` : timeText
  }
  const dateText = date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year:
      includeYearIfDifferent && date.getFullYear() !== now.getFullYear()
        ? 'numeric'
        : undefined,
  })
  return `${dateText}${separator}${timeText}`
}
