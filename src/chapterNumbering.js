/**
 * Shared chapter numbering & TOC display helpers used by the EPUB Editor,
 * EPUB importer/exporter, and built-in Reader side Table of Contents.
 */

const ROMAN_TABLE = [
  [1000, 'M'],
  [900, 'CM'],
  [500, 'D'],
  [400, 'CD'],
  [100, 'C'],
  [90, 'XC'],
  [50, 'L'],
  [40, 'XL'],
  [10, 'X'],
  [9, 'IX'],
  [5, 'V'],
  [4, 'IV'],
  [1, 'I'],
]

const VALID_ROMAN_RE = /^M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/i

export function toRomanNumeral(num) {
  let n = Math.floor(Number(num))
  if (!Number.isFinite(n) || n <= 0 || n >= 4000) return String(num || '')
  let out = ''
  for (const [val, sym] of ROMAN_TABLE) {
    while (n >= val) {
      out += sym
      n -= val
    }
  }
  return out
}

export function fromRomanNumeral(raw) {
  const clean = String(raw || '').trim().toUpperCase()
  if (!clean || !VALID_ROMAN_RE.test(clean)) return 0
  const map = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 }
  let total = 0
  for (let i = 0; i < clean.length; i += 1) {
    const cur = map[clean[i]] || 0
    const next = map[clean[i + 1]] || 0
    if (cur < next) total -= cur
    else total += cur
  }
  return total > 0 && toRomanNumeral(total) === clean ? total : 0
}

export function suggestNextNumberLabel(currentLabel) {
  const clean = String(currentLabel || '').trim()
  if (!clean) return ''
  const bare = clean.replace(/[.):\-–—]+$/, '').trim()
  if (/^\d+$/.test(bare)) {
    return String(Number(bare) + 1)
  }
  const romanVal = fromRomanNumeral(bare)
  if (romanVal > 0 && romanVal < 3999) {
    const nextRoman = toRomanNumeral(romanVal + 1)
    return bare === bare.toLowerCase() ? nextRoman.toLowerCase() : nextRoman
  }
  return ''
}

export function formatNumberPrefix(numberLabel) {
  const clean = String(numberLabel ?? '').replace(/\s+/g, ' ').trim()
  if (!clean) return ''
  return /[.:)\-–—]$/.test(clean) ? clean : `${clean}.`
}

export function formatChapterTocDisplay(numberLabel, title, fallbackTitle = '') {
  const cleanLabel = String(numberLabel ?? '').replace(/\s+/g, ' ').trim()
  const cleanTitle = String(title ?? '').replace(/\s+/g, ' ').trim()
  if (!cleanLabel) return cleanTitle || fallbackTitle
  if (!cleanTitle) return cleanLabel
  const prefix = formatNumberPrefix(cleanLabel)
  if (cleanTitle.toLowerCase().startsWith(`${prefix.toLowerCase()} `)) {
    return cleanTitle
  }
  return `${prefix} ${cleanTitle}`
}

/**
 * Returns true if a chapter title already starts with an explicit numbering
 * prefix such as "I. Prologue", "III. Contents", "1. Chapter 1", or "02 - Act".
 */
export function hasExplicitLeadingNumber(title) {
  const clean = String(title || '').replace(/\s+/g, ' ').trim()
  const match = clean.match(/^(\d+|[ivxlcdm]+)\s*[.):\-–—]\s+\S/i)
  if (!match) return false
  const token = match[1]
  if (/^\d+$/.test(token)) return true
  return fromRomanNumeral(token) > 0
}

export function bookUsesCustomChapterNumbering(chapters, explicitFlag = false) {
  if (explicitFlag) return true
  if (!Array.isArray(chapters) || chapters.length === 0) return false
  return chapters.some(
    (ch) =>
      Boolean(ch?.customNumbered) ||
      (typeof ch?.numberLabel === 'string' && ch.numberLabel.trim() !== '') ||
      hasExplicitLeadingNumber(ch?.title),
  )
}

/**
 * Computes how a chapter entry should render in both the EPUB Editor's live
 * side-tab preview and the built-in EPUB Reader's Table of Contents drawer.
 */
export function getChapterTocDisplayParts(chapter, index, usesCustomNumbering) {
  const fallback = `Chapter ${index + 1}`
  const rawLabel = typeof chapter?.numberLabel === 'string' ? chapter.numberLabel.trim() : ''
  const rawBase = typeof chapter?.baseTitle === 'string' ? chapter.baseTitle.trim() : ''
  const rawTitle = typeof chapter?.title === 'string' ? chapter.title.trim() : ''

  if (rawLabel) {
    const prefix = formatNumberPrefix(rawLabel)
    let text = rawBase || rawTitle || fallback
    if (!rawBase && text.toLowerCase().startsWith(`${prefix.toLowerCase()} `)) {
      text = text.slice(prefix.length).trim() || fallback
    }
    return {
      prefix,
      title: text,
      fullText: `${prefix} ${text}`,
    }
  }

  if (usesCustomNumbering) {
    const text = rawBase || rawTitle || fallback
    return {
      prefix: '',
      title: text,
      fullText: text,
    }
  }

  const prefix = `${index + 1}.`
  const text = rawTitle || fallback
  return {
    prefix,
    title: text,
    fullText: `${prefix} ${text}`,
  }
}
