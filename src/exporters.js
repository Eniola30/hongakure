/**
 * Lightweight client-side export engine for Hidden Book Village.
 *
 * Supported formats:
 * - Written books / notebooks / pages: .pdf, .docx, .pptx, .odt, .txt, .html, .epub (plus .md)
 * - Reading lists: .pdf, .docx, .pptx, .odt, .txt, .html, .epub, .xml, .json
 * - Lists (shelves / reading lists): .pdf, .xml, .txt, .json
 *
 * Heavy libraries (`jspdf`, `jszip`) are loaded dynamically on demand so initial
 * bundle load stays fast.
 */

import JSZip from 'jszip'
import { jsPDF } from 'jspdf'
import { exportFileToDevice } from './nativeFileExport.js'
import {
  buildExportCornerSvg,
  buildExportEdgeSvg,
  buildHtmlPageDecorMarkup,
  renderSvgToPngDataUrl,
  resolveDecorExportHex,
} from './PageDecor.jsx'
import { normalizeCheckboxState } from './checkboxHelpers.js'
import { normalizePageDecor } from './storage.js'

const EXPORT_PAPER_COLORS = {
  white: { bg: '#fffdf9', text: '#3c2731' },
  ivory: { bg: '#fbf3e4', text: '#3d2e22' },
  blush: { bg: '#fff2f7', text: '#4a2436' },
  mint: { bg: '#f1fbf5', text: '#244034' },
  lavender: { bg: '#f6f1ff', text: '#35244d' },
  night: { bg: '#1c151a', text: '#f4e8ee' },
}

function hexToRgbTuple(hex, fallback = [217, 137, 170]) {
  if (typeof hex !== 'string' || !/^#[0-9a-f]{6}$/i.test(hex.trim())) return fallback
  const h = hex.trim()
  return [
    parseInt(h.slice(1, 3), 16),
    parseInt(h.slice(3, 5), 16),
    parseInt(h.slice(5, 7), 16),
  ]
}

export const BOOK_EXPORT_FORMATS = [
  { id: 'pdf', ext: 'pdf', label: 'PDF (.pdf)' },
  { id: 'docx', ext: 'docx', label: 'Word (.docx)' },
  { id: 'pptx', ext: 'pptx', label: 'PowerPoint (.pptx)' },
  { id: 'odt', ext: 'odt', label: 'OpenDocument (.odt)' },
  { id: 'epub', ext: 'epub', label: 'EPUB (.epub)' },
  { id: 'html', ext: 'html', label: 'HTML (.html)' },
  { id: 'txt', ext: 'txt', label: 'Plain Text (.txt)' },
]

export const LIST_DATA_EXPORT_FORMATS = [
  { id: 'pdf', ext: 'pdf', label: 'PDF (.pdf)' },
  { id: 'xml', ext: 'xml', label: 'XML (.xml)' },
  { id: 'txt', ext: 'txt', label: 'Plain Text (.txt)' },
  { id: 'json', ext: 'json', label: 'JSON (.json)' },
]

export const READING_LIST_DOC_FORMATS = [
  { id: 'pdf', ext: 'pdf', label: 'PDF (.pdf)' },
  { id: 'docx', ext: 'docx', label: 'Word (.docx)' },
  { id: 'pptx', ext: 'pptx', label: 'PowerPoint (.pptx)' },
  { id: 'odt', ext: 'odt', label: 'OpenDocument (.odt)' },
  { id: 'epub', ext: 'epub', label: 'EPUB (.epub)' },
  { id: 'html', ext: 'html', label: 'HTML (.html)' },
  { id: 'txt', ext: 'txt', label: 'Plain Text (.txt)' },
]

export const READING_LIST_DATA_FORMATS = [
  { id: 'json', ext: 'json', label: 'JSON (.json)' },
  { id: 'xml', ext: 'xml', label: 'XML (.xml)' },
]

export function slugifyFilename(title, fallback = 'export') {
  return (
    String(title || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || fallback
  )
}

export function triggerBlobDownload(blob, filename) {
  return exportFileToDevice(blob, filename, {
    mimeType: blob?.type || 'application/octet-stream',
  })
}

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function sanitizePdfText(str) {
  return String(str ?? '')
    .replace(/\u00a0/g, ' ')
    .replace(/[•◦▪▫◆]/g, '-')
    .replace(/[▸→]/g, '->')
    .replace(/[–—]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/…/g, '...')
    .replace(/☐/g, '[ ]')
    .replace(/◧/g, '[~]')
    .replace(/☑/g, '[x]')
    .replace(/[★✦✿❀☀※]/g, '*')
    .replace(/[♥♡]/g, '<3')
    .replace(/[✖]/g, 'x')
    .replace(/·/g, ' | ')
    .replace(/[^\x20-\x7E\xA0-\xFF\n]/g, '')
}

function runsToPlainText(runs = []) {
  return runs.map((r) => r.text || '').join('')
}

function extractIndent(el) {
  if (!el || el.nodeType !== 1) return 0
  const attr = Number.parseInt(el.getAttribute?.('data-indent') || '', 10)
  if (Number.isFinite(attr) && attr > 0) return Math.min(8, attr)
  const ml = el.style?.marginLeft || ''
  const em = ml.match(/^(\d+(?:\.\d+)?)em$/)
  if (em) return Math.min(8, Math.max(0, Math.round(Number(em[1]) / 2)))
  return 0
}

/**
 * Convert Writing Studio richHtml (or fallback plain text) into structured
 * document blocks: [{ type, indent, runs: [{ text, bold, italic, underline, strike, code, highlight }] }]
 */
export function htmlToDocBlocks(richHtml, fallbackText = '') {
  if (typeof richHtml !== 'string' || !richHtml.trim() || typeof DOMParser === 'undefined') {
    const raw = String(fallbackText || '').replace(/\r\n?/g, '\n')
    if (!raw.trim()) return []
    return raw.split('\n').map((line) => {
      const trimmed = line.trim()
      if (!trimmed) return { type: 'p', indent: 0, runs: [] }
      if (trimmed === '---') return { type: 'hr', indent: 0, runs: [] }
      const leading = line.match(/^([ \t]*)/)?.[1] ?? ''
      const indent = Math.min(8, Math.floor(leading.replace(/\t/g, '    ').length / 4))
      return { type: 'p', indent, runs: [{ text: line.slice(leading.length) }] }
    })
  }

  const parser = new DOMParser()
  const doc = parser.parseFromString(richHtml, 'text/html')
  const blocks = []

  function collectRuns(node, fmt = {}, out = []) {
    if (!node) return out
    if (node.nodeType === 3) {
      const text = (node.nodeValue || '').replace(/\u00a0/g, ' ')
      if (text) out.push({ text, ...fmt })
      return out
    }
    if (node.nodeType !== 1) return out
    const tag = node.tagName.toLowerCase()
    if (tag === 'br') {
      out.push({ text: '\n', ...fmt })
      return out
    }
    if (
      tag === 'figure' ||
      tag === 'img' ||
      tag === 'script' ||
      tag === 'style' ||
      tag === 'svg' ||
      node.classList?.contains('nb-check-box')
    ) {
      return out
    }
    const nextFmt = { ...fmt }
    if (tag === 'strong' || tag === 'b') nextFmt.bold = true
    if (tag === 'em' || tag === 'i') nextFmt.italic = true
    if (tag === 'u') nextFmt.underline = true
    if (tag === 's' || tag === 'del' || tag === 'strike') nextFmt.strike = true
    if (tag === 'code') nextFmt.code = true
    if (tag === 'mark' || (node.style?.backgroundColor && node.style.backgroundColor !== 'transparent')) {
      nextFmt.highlight = true
    }
    for (const child of [...node.childNodes]) {
      collectRuns(child, nextFmt, out)
    }
    return out
  }

  let looseRuns = []
  const flushLoose = () => {
    if (looseRuns.some((r) => r.text && r.text !== '\n')) {
      blocks.push({ type: 'p', indent: 0, runs: looseRuns })
    }
    looseRuns = []
  }

  const blockTags = new Set(['div', 'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'li'])
  const nestedBlockSelector = 'div, p, h1, h2, h3, h4, h5, h6, blockquote, ul, ol, hr'

  function walkChildren(parentEl, inheritedIndent = 0) {
    for (const child of [...parentEl.childNodes]) {
      if (child.nodeType === 3) {
        const t = (child.nodeValue || '').replace(/\u00a0/g, ' ')
        if (t) looseRuns.push({ text: t })
        continue
      }
      if (child.nodeType !== 1) continue
      const tag = child.tagName.toLowerCase()
      if (tag === 'hr') {
        flushLoose()
        blocks.push({ type: 'hr', indent: 0, runs: [] })
        continue
      }
      if (tag === 'figure' || tag === 'img' || tag === 'script' || tag === 'style') {
        continue
      }
      if (tag === 'ul' || tag === 'ol') {
        flushLoose()
        const items = [...child.children].filter((el) => el.tagName?.toLowerCase() === 'li')
        items.forEach((li, idx) => {
          const prefix = tag === 'ol' ? `${idx + 1}. ` : '• '
          const runs = collectRuns(li)
          blocks.push({
            type: 'p',
            indent: Math.min(8, Math.max(1, inheritedIndent + extractIndent(li))),
            runs: [{ text: prefix }, ...runs],
          })
        })
        continue
      }
      if (
        (tag === 'div' || tag === 'section' || tag === 'article' || tag === 'main') &&
        child.querySelector?.(nestedBlockSelector)
      ) {
        flushLoose()
        walkChildren(child, Math.min(8, inheritedIndent + extractIndent(child)))
        flushLoose()
        continue
      }
      if (blockTags.has(tag)) {
        flushLoose()
        const indent = Math.min(8, inheritedIndent + extractIndent(child))
        const isCheckItem =
          child.classList?.contains('nb-check-item') || child.hasAttribute?.('data-check')
        const checkState = isCheckItem
          ? normalizeCheckboxState(child.getAttribute?.('data-check'))
          : null
        const runs = collectRuns(child, checkState === 'complete' ? { strike: true } : {})
        // Remove a single trailing placeholder newline from <div><br></div>
        if (runs.length === 1 && runs[0].text === '\n') runs.length = 0
        if (isCheckItem) {
          const prefix =
            checkState === 'complete' ? '☑ ' : checkState === 'in_progress' ? '◧ ' : '☐ '
          runs.unshift({ text: prefix })
        }
        const type =
          tag === 'h1' || tag === 'h2'
            ? 'h2'
            : tag === 'h3'
              ? 'h3'
              : tag === 'h4' || tag === 'h5' || tag === 'h6'
                ? 'h4'
                : tag === 'blockquote'
                  ? 'quote'
                  : 'p'
        blocks.push({ type, indent, runs })
      } else {
        collectRuns(child, {}, looseRuns)
      }
    }
  }

  walkChildren(doc.body, 0)
  flushLoose()

  return blocks
}

/* ==========================================================================
 * Adapters: Notebook, Single Page, Bookshelf Book, Reading List(s), Shelf List
 * ========================================================================== */

export function notebookToExportDoc(nb) {
  const chaptersList = Array.isArray(nb.chapters) ? nb.chapters : []
  const entries = Array.isArray(nb.entries) ? nb.entries : []
  const sections = []

  const pushEntrySection = (entry, chapterPrefix = '') => {
    const meta = [chapterPrefix, entry.mood, entry.tags].filter(Boolean).join(' · ')
    sections.push({
      title: entry.title || 'Untitled Page',
      meta,
      blocks: htmlToDocBlocks(entry.richHtml, entry.content),
    })
  }

  if (chaptersList.length > 0) {
    const assigned = new Set()
    chaptersList.forEach((ch) => {
      const chEntries = entries.filter((e) => e.chapterId === ch.id)
      chEntries.forEach((e) => {
        assigned.add(e.id)
        pushEntrySection(e, ch.title)
      })
    })
    const loose = entries.filter((e) => !assigned.has(e.id))
    loose.forEach((e) => pushEntrySection(e, ''))
  } else {
    entries.forEach((e) => pushEntrySection(e, ''))
  }

  const paperPalette = EXPORT_PAPER_COLORS[nb?.paper] ?? EXPORT_PAPER_COLORS.blush
  return {
    title: nb.title || 'Untitled Notebook',
    subtitle: nb.description || '',
    author: 'Hidden Book Village',
    pageSize: nb.pageSize || 'a4',
    orientation: nb.orientation || 'portrait',
    pageDecor: normalizePageDecor(nb),
    paperBg: paperPalette.bg,
    paperText: paperPalette.text,
    sections:
      sections.length > 0
        ? sections
        : [{ title: 'Page 1', meta: '', blocks: [{ type: 'p', indent: 0, runs: [] }] }],
  }
}

export function singlePageToExportDoc(nb, entry) {
  const meta = [entry.mood, entry.tags].filter(Boolean).join(' · ')
  const paperPalette = EXPORT_PAPER_COLORS[nb?.paper] ?? EXPORT_PAPER_COLORS.blush
  return {
    title: entry.title || nb?.title || 'Untitled Page',
    subtitle: nb?.title ? `From ${nb.title}` : '',
    author: 'Hidden Book Village',
    pageSize: nb?.pageSize || 'a4',
    orientation: nb?.orientation || 'portrait',
    pageDecor: normalizePageDecor(nb),
    paperBg: paperPalette.bg,
    paperText: paperPalette.text,
    sections: [
      {
        title: entry.title || 'Untitled Page',
        meta,
        blocks: htmlToDocBlocks(entry.richHtml, entry.content),
      },
    ],
  }
}

export function libraryBookToExportDoc(book) {
  const chapters = Array.isArray(book.chapters) ? book.chapters : []
  const extractTextBlocks = (list) => {
    const out = []
    for (const p of list ?? []) {
      if (typeof p === 'string' && p.trim()) {
        out.push({ type: 'p', indent: 0, runs: [{ text: p }] })
      } else if (p && typeof p === 'object') {
        if ((p.type === 'rich-text' || p.type === 'heading') && String(p.text || '').trim()) {
          out.push({ type: 'p', indent: 0, runs: [{ text: String(p.text).trim() }] })
        } else if (p.type === 'single-page' && Array.isArray(p.items)) {
          out.push(...extractTextBlocks(p.items))
        }
      }
    }
    return out
  }
  const sections = chapters.map((ch, idx) => ({
    title: ch.title || `Chapter ${idx + 1}`,
    meta: '',
    blocks: extractTextBlocks(ch.paragraphs),
  }))
  return {
    title: book.title || 'Untitled Book',
    subtitle: book.description || '',
    author: book.author || 'Unknown Author',
    pageSize: 'a4',
    orientation: 'portrait',
    sections:
      sections.length > 0
        ? sections
        : [{ title: 'Chapter 1', meta: '', blocks: [] }],
  }
}

export function readingListToExportData(list) {
  const items = (list.items ?? []).map((item) => ({
    title: item.title || 'Untitled',
    author: item.author || '',
    status: item.status || 'Planned',
    releaseStatus: item.releaseStatus || 'Unconfirmed',
    releaseDate: item.releaseDate || '',
    length: item.progress || item.length || '',
    genre: item.genre || '',
    rating: item.rating || '—',
    description: item.description || '',
    notes: item.notes || '',
  }))
  return {
    kind: 'reading-list',
    title: list.name || 'Reading List',
    description: list.description || '',
    exportedAt: new Date().toISOString(),
    lists: [
      {
        name: list.name || 'Reading List',
        description: list.description || '',
        items,
      },
    ],
  }
}

export function allReadingListsToExportData(lists) {
  return {
    kind: 'reading-lists',
    title: 'Reading Lists',
    description: `${lists.length} reading ${lists.length === 1 ? 'list' : 'lists'}`,
    exportedAt: new Date().toISOString(),
    lists: lists.map((list) => readingListToExportData(list).lists[0]),
  }
}

export function shelfToExportData(shelfName, shelfBooks) {
  return {
    kind: 'bookshelf',
    title: shelfName || 'Bookshelf',
    description: `${shelfBooks.length} ${shelfBooks.length === 1 ? 'book' : 'books'}`,
    exportedAt: new Date().toISOString(),
    lists: [
      {
        name: shelfName || 'Bookshelf',
        description: `${shelfBooks.length} ${shelfBooks.length === 1 ? 'book' : 'books'}`,
        items: shelfBooks.map((book) => ({
          title: book.title || 'Untitled',
          author: book.author || '',
          status: book.status || 'Unread',
          releaseStatus: '',
          releaseDate: book.dateAdded || '',
          length: book.progress || '0%',
          genre: book.genre || '',
          rating: book.rating || '—',
          description: book.description || '',
          notes: book.lastRead ? `Last read: ${book.lastRead}` : '',
        })),
      },
    ],
  }
}

export function allShelvesToExportData(shelves, allBooks) {
  const mapBook = (book) => ({
    title: book.title || 'Untitled',
    author: book.author || '',
    status: book.status || 'Unread',
    releaseStatus: '',
    releaseDate: book.dateAdded || '',
    length: book.progress || '0%',
    genre: book.genre || '',
    rating: book.rating || '—',
    description: book.description || '',
    notes: book.lastRead ? `Last read: ${book.lastRead}` : '',
  })

  const shelfIds = new Set(shelves.map((s) => s.id))
  const groups = shelves.map((shelf) => {
    const items = allBooks.filter((book) => book.shelf === shelf.id).map(mapBook)
    return {
      name: shelf.label || 'Shelf',
      description: `${items.length} ${items.length === 1 ? 'book' : 'books'}`,
      items,
    }
  })

  const unassigned = allBooks
    .filter((book) => !book.shelf || !shelfIds.has(book.shelf))
    .map(mapBook)
  if (unassigned.length > 0 || groups.length === 0) {
    groups.push({
      name: groups.length === 0 ? 'All Books' : 'Unassigned',
      description: `${unassigned.length} ${unassigned.length === 1 ? 'book' : 'books'}`,
      items: unassigned,
    })
  }

  return {
    kind: 'bookshelves',
    title: 'Bookshelves',
    description: `${allBooks.length} ${allBooks.length === 1 ? 'book' : 'books'} across ${shelves.length} ${shelves.length === 1 ? 'shelf' : 'shelves'}`,
    exportedAt: new Date().toISOString(),
    lists: groups,
  }
}

export function listDataToExportDoc(listData) {
  const sections = listData.lists.map((group) => {
    const blocks = []
    if (group.items.length === 0) {
      blocks.push({ type: 'p', indent: 0, runs: [{ text: '(No items in this list yet.)', italic: true }] })
    } else {
      group.items.forEach((item, idx) => {
        blocks.push({
          type: 'h3',
          indent: 0,
          runs: [{ text: `${idx + 1}. ${item.title}`, bold: true }],
        })
        const metaParts = [
          item.author && `Author/Studio: ${item.author}`,
          item.status && `Status: ${item.status}`,
          item.releaseStatus && `Release: ${item.releaseStatus}`,
          item.releaseDate && `Release Date: ${item.releaseDate}`,
          item.length && `Length/Progress: ${item.length}`,
          item.genre && `Genre: ${item.genre}`,
          item.rating && item.rating !== '—' && `Rating: ${item.rating}`,
        ].filter(Boolean)
        if (metaParts.length > 0) {
          blocks.push({
            type: 'p',
            indent: 1,
            runs: [{ text: metaParts.join(' · ') }],
          })
        }
        if (item.description) {
          blocks.push({
            type: 'p',
            indent: 1,
            runs: [{ text: item.description }],
          })
        }
        if (item.notes) {
          blocks.push({
            type: 'quote',
            indent: 1,
            runs: [
              { text: 'Notes: ', bold: true },
              { text: item.notes, italic: true },
            ],
          })
        }
      })
    }

    return {
      title: group.name,
      meta: [group.description, `${group.items.length} ${group.items.length === 1 ? 'item' : 'items'}`]
        .filter(Boolean)
        .join(' · '),
      blocks,
    }
  })

  return {
    title: listData.title,
    subtitle: listData.description || '',
    author: 'Hidden Book Village',
    pageSize: 'a4',
    orientation: 'portrait',
    sections,
  }
}

/* ==========================================================================
 * 1. Plain Text (.txt)
 * ========================================================================== */

export function buildTxtContent(doc) {
  const lines = [doc.title.toUpperCase(), '='.repeat(Math.min(60, Math.max(8, doc.title.length)))]
  if (doc.subtitle) lines.push(doc.subtitle)
  lines.push('')

  doc.sections.forEach((sec, idx) => {
    if (doc.sections.length > 1 || sec.title !== doc.title) {
      if (idx > 0) lines.push('')
      lines.push(sec.title)
      lines.push('-'.repeat(Math.min(48, Math.max(4, sec.title.length))))
    }
    if (sec.meta) lines.push(`[${sec.meta}]`)
    lines.push('')

    sec.blocks.forEach((blk) => {
      if (blk.type === 'hr') {
        lines.push('---')
        return
      }
      const pad = '    '.repeat(blk.indent || 0)
      const text = runsToPlainText(blk.runs)
      if (!text.trim()) {
        lines.push('')
        return
      }
      if (blk.type === 'quote') lines.push(`${pad}> ${text}`)
      else lines.push(`${pad}${text}`)
    })
  })

  return `${lines.join('\n').trim()}\n`
}

/* ==========================================================================
 * 2. Standalone HTML (.html)
 * ========================================================================== */

function runsToHtml(runs = []) {
  return runs
    .map((r) => {
      let html = escapeHtml(r.text || '').replace(/\n/g, '<br />')
      if (!html) return ''
      if (r.code) html = `<code>${html}</code>`
      if (r.highlight) html = `<mark>${html}</mark>`
      if (r.strike) html = `<s>${html}</s>`
      if (r.underline) html = `<u>${html}</u>`
      if (r.italic) html = `<em>${html}</em>`
      if (r.bold) html = `<strong>${html}</strong>`
      return html
    })
    .join('')
}

function blockToHtml(blk, xhtml = false) {
  if (blk.type === 'hr') return xhtml ? '<hr />' : '<hr>'
  const indentStyle = blk.indent > 0 ? ` style="margin-left: ${blk.indent * 2}em;"` : ''
  const inner = runsToHtml(blk.runs)
  if (!inner.trim()) return `<p${indentStyle}>${xhtml ? '&#160;' : '&nbsp;'}</p>`
  if (blk.type === 'h2') return `<h2${indentStyle}>${inner}</h2>`
  if (blk.type === 'h3') return `<h3${indentStyle}>${inner}</h3>`
  if (blk.type === 'h4') return `<h4${indentStyle}>${inner}</h4>`
  if (blk.type === 'quote') return `<blockquote${indentStyle}>${inner}</blockquote>`
  return `<p${indentStyle}>${inner}</p>`
}

export function buildHtmlContent(doc) {
  const sectionHtml = doc.sections
    .map(
      (sec, idx) => `
    <section id="sec-${idx + 1}">
      ${doc.sections.length > 1 || sec.title !== doc.title ? `<h2 class="sec-title">${escapeHtml(sec.title)}</h2>` : ''}
      ${sec.meta ? `<p class="sec-meta">${escapeHtml(sec.meta)}</p>` : ''}
      ${sec.blocks.map((b) => blockToHtml(b, false)).join('\n      ')}
    </section>`,
    )
    .join('\n')

  const sheetBg = doc.paperBg || '#fff9fb'
  const sheetText = doc.paperText || '#3c2731'
  const decorHex = doc.pageDecor
    ? resolveDecorExportHex(doc.pageDecor.pageDecorColor, {
        paperTextHex: sheetText,
        themeFallbackHex: '#d989aa',
      })
    : '#d989aa'
  const decorBuilt = doc.pageDecor ? buildHtmlPageDecorMarkup(doc.pageDecor, decorHex, sheetBg) : null

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(doc.title)}</title>
  <style>
    body { font-family: Georgia, 'Times New Roman', serif; max-width: 820px; margin: 32px auto; padding: 0 20px 56px; color: ${sheetText}; background: ${sheetBg}; line-height: 1.7; }
    .export-sheet { position: relative; min-height: 520px; padding: ${decorBuilt ? '58px 54px' : '16px 20px'}; background: ${sheetBg}; }
    .export-content { position: relative; z-index: 2; }
    .export-decor-overlay { position: absolute; inset: 0; pointer-events: none; z-index: 1; overflow: hidden; }
    .export-decor-corner { position: absolute; width: 78px; height: 78px; display: block; }
    .export-decor-corner.corner-tl { top: 10px; left: 10px; }
    .export-decor-corner.corner-tr { top: 10px; right: 10px; transform: scaleX(-1); }
    .export-decor-corner.corner-bl { bottom: 10px; left: 10px; transform: scaleY(-1); }
    .export-decor-corner.corner-br { bottom: 10px; right: 10px; transform: scale(-1, -1); }
    .export-decor-edge { position: absolute; left: 50%; width: 220px; height: 34px; display: block; }
    .export-decor-edge.edge-top { top: 10px; transform: translateX(-50%); }
    .export-decor-edge.edge-bottom { bottom: 10px; transform: translateX(-50%) scaleY(-1); }
    .export-decor-edge.edge-bottom.edge-bottom-upright { transform: translateX(-50%); }
    .export-decor-frame { position: absolute; inset: 18px; pointer-events: none; }
    .export-decor-frame.rule-double { border: 3px double currentColor; opacity: 0.55; }
    .export-decor-frame.rule-single { border: 1.5px solid currentColor; opacity: 0.55; }
    .export-decor-frame.rule-thin { border: 1px solid currentColor; opacity: 0.48; }
    .export-decor-frame.rule-dotted { border: 1.5px dotted currentColor; opacity: 0.6; }
    .export-decor-frame.rule-dashed { border: 1.5px dashed currentColor; opacity: 0.52; }
    header { border-bottom: 2px solid #e8acc4; padding-bottom: 14px; margin-bottom: 28px; }
    h1 { margin: 0 0 6px; font-size: 2rem; }
    .subtitle { margin: 0; opacity: 0.78; font-style: italic; }
    section { margin-bottom: 34px; }
    .sec-title { margin: 0 0 6px; border-bottom: 1px dashed #e8acc4; padding-bottom: 4px; }
    .sec-meta { margin: 0 0 14px; font-size: 0.9rem; opacity: 0.76; }
    p { margin: 0 0 10px; }
    blockquote { margin: 8px 0 12px; padding: 6px 14px; border-left: 4px solid #d989aa; background: rgba(232, 172, 196, 0.18); }
    hr { border: 0; border-top: 2px dashed #e8acc4; margin: 18px 0; }
    mark { background: rgba(255, 235, 130, 0.65); padding: 0 2px; color: inherit; }
    code { background: rgba(232, 172, 196, 0.22); padding: 1px 5px; font-family: monospace; font-size: 0.92em; }
    @media print {
      body { margin: 0; padding: 0; max-width: none; }
      .export-sheet { min-height: 92vh; }
    }
  </style>
</head>
<body>
  <div class="export-sheet">
    ${decorBuilt ? decorBuilt.html : ''}
    <div class="export-content">
      <header>
        <h1>${escapeHtml(doc.title)}</h1>
        ${doc.subtitle ? `<p class="subtitle">${escapeHtml(doc.subtitle)}</p>` : ''}
      </header>
      ${sectionHtml}
    </div>
  </div>
</body>
</html>
`
}

/* ==========================================================================
 * 3. JSON (.json) & XML (.xml) for Lists
 * ========================================================================== */

export function buildListJsonContent(listData) {
  return `${JSON.stringify(listData, null, 2)}\n`
}

export function buildListXmlContent(listData) {
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<export kind="${escapeXml(listData.kind)}" exportedAt="${escapeXml(listData.exportedAt)}">`,
    `  <title>${escapeXml(listData.title)}</title>`,
  ]
  if (listData.description) {
    lines.push(`  <description>${escapeXml(listData.description)}</description>`)
  }
  lines.push('  <lists>')
  for (const list of listData.lists) {
    lines.push('    <list>')
    lines.push(`      <name>${escapeXml(list.name)}</name>`)
    if (list.description) lines.push(`      <description>${escapeXml(list.description)}</description>`)
    lines.push('      <items>')
    for (const item of list.items) {
      lines.push('        <item>')
      lines.push(`          <title>${escapeXml(item.title)}</title>`)
      if (item.author) lines.push(`          <author>${escapeXml(item.author)}</author>`)
      if (item.status) lines.push(`          <status>${escapeXml(item.status)}</status>`)
      if (item.releaseStatus) {
        lines.push(`          <releaseStatus>${escapeXml(item.releaseStatus)}</releaseStatus>`)
      }
      if (item.releaseDate) {
        lines.push(`          <releaseDate>${escapeXml(item.releaseDate)}</releaseDate>`)
      }
      if (item.length) lines.push(`          <length>${escapeXml(item.length)}</length>`)
      if (item.genre) lines.push(`          <genre>${escapeXml(item.genre)}</genre>`)
      if (item.rating && item.rating !== '—') {
        lines.push(`          <rating>${escapeXml(item.rating)}</rating>`)
      }
      if (item.description) {
        lines.push(`          <description>${escapeXml(item.description)}</description>`)
      }
      if (item.notes) lines.push(`          <notes>${escapeXml(item.notes)}</notes>`)
      lines.push('        </item>')
    }
    lines.push('      </items>')
    lines.push('    </list>')
  }
  lines.push('  </lists>')
  lines.push('</export>')
  return `${lines.join('\n')}\n`
}

/* ==========================================================================
 * 4. PDF (.pdf) via dynamic jsPDF
 * ========================================================================== */

export async function buildPdfBlob(doc) {
  const format = ['a4', 'a5', 'a6'].includes(doc.pageSize) ? doc.pageSize : 'a4'
  const orientation = doc.orientation === 'landscape' ? 'landscape' : 'portrait'

  const pdf = new jsPDF({ orientation, unit: 'pt', format })
  const pageW = pdf.internal.pageSize.getWidth()
  const pageH = pdf.internal.pageSize.getHeight()
  const activeDecor = doc.pageDecor?.pageDecorStyle && doc.pageDecor.pageDecorStyle !== 'none'
    ? doc.pageDecor
    : null
  const marginX = activeDecor ? (format === 'a6' ? 38 : 56) : (format === 'a6' ? 28 : 44)
  const marginTop = activeDecor ? (format === 'a6' ? 42 : 60) : (format === 'a6' ? 32 : 48)
  const marginBottom = activeDecor ? (format === 'a6' ? 42 : 56) : (format === 'a6' ? 32 : 44)
  const usableW = pageW - marginX * 2
  let y = marginTop

  const ensureSpace = (needed) => {
    if (y + needed > pageH - marginBottom) {
      pdf.addPage()
      y = marginTop
    }
  }

  // Document Title Banner
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(format === 'a6' ? 16 : 20)
  pdf.setTextColor(74, 36, 54)
  const titleLines = pdf.splitTextToSize(sanitizePdfText(doc.title), usableW)
  pdf.text(titleLines, marginX, y)
  y += titleLines.length * (format === 'a6' ? 20 : 25)

  if (doc.subtitle) {
    pdf.setFont('helvetica', 'italic')
    pdf.setFontSize(format === 'a6' ? 9.5 : 11)
    pdf.setTextColor(141, 92, 114)
    const subLines = pdf.splitTextToSize(sanitizePdfText(doc.subtitle), usableW)
    pdf.text(subLines, marginX, y)
    y += subLines.length * 14 + 4
  }

  pdf.setDrawColor(217, 137, 170)
  pdf.setLineWidth(1.2)
  pdf.line(marginX, y, pageW - marginX, y)
  y += 18

  doc.sections.forEach((sec, sIdx) => {
    if (sIdx > 0) {
      y += 10
      ensureSpace(36)
    }

    if (doc.sections.length > 1 || sec.title !== doc.title) {
      ensureSpace(28)
      pdf.setFont('helvetica', 'bold')
      pdf.setFontSize(format === 'a6' ? 12 : 14)
      pdf.setTextColor(74, 36, 54)
      const hLines = pdf.splitTextToSize(sanitizePdfText(sec.title), usableW)
      pdf.text(hLines, marginX, y)
      y += hLines.length * 18 + 2
    }

    if (sec.meta) {
      ensureSpace(16)
      pdf.setFont('helvetica', 'italic')
      pdf.setFontSize(9.5)
      pdf.setTextColor(141, 92, 114)
      const cleanMeta = sanitizePdfText(sec.meta).replace(/\s{2,}/g, ' ').trim()
      const mLines = pdf.splitTextToSize(cleanMeta, usableW)
      pdf.text(mLines, marginX, y)
      y += mLines.length * 13 + 6
    }

    sec.blocks.forEach((blk) => {
      if (blk.type === 'hr') {
        ensureSpace(16)
        pdf.setDrawColor(232, 172, 196)
        pdf.setLineWidth(0.8)
        pdf.line(marginX, y, pageW - marginX, y)
        y += 14
        return
      }

      const raw = sanitizePdfText(runsToPlainText(blk.runs))
      if (!raw.trim()) {
        y += 10
        return
      }

      const indentPx = Math.min(usableW * 0.45, (blk.indent || 0) * (format === 'a6' ? 14 : 20))
      const isHeading = blk.type === 'h2' || blk.type === 'h3' || blk.type === 'h4'
      const isQuote = blk.type === 'quote'
      const allBold = blk.runs.length > 0 && blk.runs.every((r) => r.bold)
      const allItalic = blk.runs.length > 0 && blk.runs.every((r) => r.italic)

      const fontSize =
        blk.type === 'h2'
          ? format === 'a6'
            ? 12
            : 14
          : blk.type === 'h3'
            ? format === 'a6'
              ? 11
              : 12.5
            : format === 'a6'
              ? 9.5
              : 11
      const lineH = fontSize * 1.42
      const fontStyle =
        isHeading || allBold
          ? allItalic
            ? 'bolditalic'
            : 'bold'
          : isQuote || allItalic
            ? 'italic'
            : 'normal'

      pdf.setFont('helvetica', fontStyle)
      pdf.setFontSize(fontSize)
      pdf.setTextColor(isQuote ? 110 : 60, isQuote ? 66 : 39, isQuote ? 88 : 49)

      const x = marginX + indentPx + (isQuote ? 10 : 0)
      const maxW = Math.max(80, usableW - indentPx - (isQuote ? 12 : 0))
      const wrapped = pdf.splitTextToSize(raw, maxW)

      wrapped.forEach((lineText) => {
        ensureSpace(lineH)
        if (isQuote) {
          pdf.setDrawColor(217, 137, 170)
          pdf.setLineWidth(2)
          pdf.line(marginX + indentPx + 2, y - fontSize + 2, marginX + indentPx + 2, y + 3)
        }
        pdf.text(lineText, x, y)
        y += lineH
      })
      y += isHeading ? 4 : 5
    })
  })

  // Pre-render Page Decor ornaments (if enabled) so every PDF page receives crisp vector-derived margins
  let pdfDecorAssets = null
  if (activeDecor) {
    try {
      const styleId = activeDecor.pageDecorStyle
      const placement = activeDecor.pageDecorPlacement || 'corners'
      const opacity = activeDecor.pageDecorOpacity ?? 0.65
      const rawHex = resolveDecorExportHex(activeDecor.pageDecorColor, {
        paperTextHex: '#4a2436',
        themeFallbackHex: '#d989aa',
      })
      // Avoid invisible pure white ornaments on white PDF pages
      const pdfHex = rawHex.toLowerCase() === '#fff9fc' || rawHex.toLowerCase() === '#ffffff'
        ? '#b8a0ad'
        : rawHex
      const showCorners = placement === 'corners' || placement === 'full'
      const showDiagonal = placement === 'diagonal'
      const showEdges = placement === 'edges' || placement === 'full'

      const [tl, tr, bl, br, topEdge, bottomEdge] = await Promise.all([
        showCorners || showDiagonal
          ? renderSvgToPngDataUrl(buildExportCornerSvg(styleId, pdfHex, '#ffffff'), 240, 240, opacity)
          : null,
        showCorners
          ? renderSvgToPngDataUrl(
              buildExportCornerSvg(styleId, pdfHex, '#ffffff', 'translate(120,0) scale(-1,1)'),
              240,
              240,
              opacity,
            )
          : null,
        showCorners
          ? renderSvgToPngDataUrl(
              buildExportCornerSvg(styleId, pdfHex, '#ffffff', 'translate(0,120) scale(1,-1)'),
              240,
              240,
              opacity,
            )
          : null,
        showCorners || showDiagonal
          ? renderSvgToPngDataUrl(
              buildExportCornerSvg(styleId, pdfHex, '#ffffff', 'translate(120,120) scale(-1,-1)'),
              240,
              240,
              opacity,
            )
          : null,
        showEdges
          ? renderSvgToPngDataUrl(buildExportEdgeSvg(styleId, pdfHex, '#ffffff', false), 560, 84, opacity)
          : null,
        showEdges
          ? renderSvgToPngDataUrl(buildExportEdgeSvg(styleId, pdfHex, '#ffffff', true), 560, 84, opacity)
          : null,
      ])

      const rgb = hexToRgbTuple(pdfHex)
      const blendedRgb = rgb.map((ch) => Math.round(255 - (255 - ch) * opacity * 0.65))
      pdfDecorAssets = { placement, tl, tr, bl, br, topEdge, bottomEdge, blendedRgb }
    } catch {
      pdfDecorAssets = null
    }
  }

  // Footer page numbers & Page Decor overlay on every page
  const totalPages = pdf.getNumberOfPages()
  for (let p = 1; p <= totalPages; p += 1) {
    pdf.setPage(p)
    if (pdfDecorAssets) {
      try {
        const inset = format === 'a6' ? 10 : 14
        const cornerSz = format === 'a6' ? 38 : 54
        const edgeW = Math.min(pageW - inset * 2 - cornerSz * 2, format === 'a6' ? 120 : 185)
        const edgeH = Math.round((edgeW * 42) / 280)
        if (pdfDecorAssets.placement === 'full') {
          pdf.setDrawColor(...pdfDecorAssets.blendedRgb)
          pdf.setLineWidth(0.75)
          pdf.rect(inset + 6, inset + 6, pageW - (inset + 6) * 2, pageH - (inset + 6) * 2)
        }
        if (pdfDecorAssets.tl) pdf.addImage(pdfDecorAssets.tl, 'PNG', inset, inset, cornerSz, cornerSz)
        if (pdfDecorAssets.tr)
          pdf.addImage(pdfDecorAssets.tr, 'PNG', pageW - inset - cornerSz, inset, cornerSz, cornerSz)
        if (pdfDecorAssets.bl)
          pdf.addImage(pdfDecorAssets.bl, 'PNG', inset, pageH - inset - cornerSz, cornerSz, cornerSz)
        if (pdfDecorAssets.br)
          pdf.addImage(
            pdfDecorAssets.br,
            'PNG',
            pageW - inset - cornerSz,
            pageH - inset - cornerSz,
            cornerSz,
            cornerSz,
          )
        if (pdfDecorAssets.topEdge && edgeW > 40) {
          pdf.addImage(pdfDecorAssets.topEdge, 'PNG', (pageW - edgeW) / 2, inset, edgeW, edgeH)
        }
        if (pdfDecorAssets.bottomEdge && edgeW > 40) {
          pdf.addImage(
            pdfDecorAssets.bottomEdge,
            'PNG',
            (pageW - edgeW) / 2,
            pageH - inset - edgeH,
            edgeW,
            edgeH,
          )
        }
      } catch {
        /* Never block PDF export if decor drawing fails. */
      }
    }
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(8.5)
    pdf.setTextColor(141, 92, 114)
    pdf.text(`Page ${p} of ${totalPages}`, pageW / 2, pageH - 18, { align: 'center' })
  }

  return pdf.output('blob')
}

/* ==========================================================================
 * 5. Word (.docx) via dynamic JSZip
 * ========================================================================== */

function docxPageSizeXml(pageSize, orientation) {
  // Dimensions in twips (1 inch = 1440 twips)
  const dims = {
    a4: [11906, 16838],
    a5: [8391, 11906],
    a6: [5953, 8391],
  }
  const [pw, ph] = dims[pageSize] || dims.a4
  if (orientation === 'landscape') {
    return `<w:pgSz w:w="${ph}" w:h="${pw}" w:orient="landscape"/>`
  }
  return `<w:pgSz w:w="${pw}" w:h="${ph}"/>`
}

function docxRunXml(run) {
  const rPrParts = []
  if (run.bold) rPrParts.push('<w:b/>')
  if (run.italic) rPrParts.push('<w:i/>')
  if (run.underline) rPrParts.push('<w:u w:val="single"/>')
  if (run.strike) rPrParts.push('<w:strike/>')
  if (run.highlight) rPrParts.push('<w:highlight w:val="yellow"/>')
  if (run.code) rPrParts.push('<w:rFonts w:ascii="Courier New" w:hAnsi="Courier New"/>')
  const rPr = rPrParts.length > 0 ? `<w:rPr>${rPrParts.join('')}</w:rPr>` : ''

  const parts = String(run.text || '').split('\n')
  const body = parts
    .map((part, idx) => {
      const textNode = part ? `<w:t xml:space="preserve">${escapeXml(part)}</w:t>` : ''
      return idx > 0 ? `<w:br/>${textNode}` : textNode
    })
    .join('')
  return `<w:r>${rPr}${body}</w:r>`
}

function docxBlockXml(blk) {
  if (blk.type === 'hr') {
    return '<w:p><w:pPr><w:pBdr><w:bottom w:val="dashed" w:sz="6" w:space="4" w:color="D989AA"/></w:pBdr></w:pPr></w:p>'
  }
  const pPrParts = []
  if (blk.type === 'h2') pPrParts.push('<w:pStyle w:val="Heading1"/>')
  else if (blk.type === 'h3') pPrParts.push('<w:pStyle w:val="Heading2"/>')
  else if (blk.type === 'h4') pPrParts.push('<w:pStyle w:val="Heading3"/>')
  else if (blk.type === 'quote') {
    pPrParts.push('<w:pStyle w:val="Quote"/>')
    pPrParts.push('<w:pBdr><w:left w:val="single" w:sz="18" w:space="8" w:color="D989AA"/></w:pBdr>')
  }
  if (blk.indent > 0) {
    pPrParts.push(`<w:ind w:left="${blk.indent * 720}"/>`)
  }
  const pPr = pPrParts.length > 0 ? `<w:pPr>${pPrParts.join('')}</w:pPr>` : ''
  const runs = (blk.runs || []).map(docxRunXml).join('')
  return `<w:p>${pPr}${runs}</w:p>`
}

export async function buildDocxBlob(doc) {
  const zip = new JSZip()

  const bodyParas = [
    `<w:p><w:pPr><w:pStyle w:val="Title"/></w:pPr><w:r><w:t xml:space="preserve">${escapeXml(doc.title)}</w:t></w:r></w:p>`,
  ]
  if (doc.subtitle) {
    bodyParas.push(
      `<w:p><w:r><w:rPr><w:i/><w:color w:val="8D5C72"/></w:rPr><w:t xml:space="preserve">${escapeXml(doc.subtitle)}</w:t></w:r></w:p>`,
    )
  }

  doc.sections.forEach((sec) => {
    if (doc.sections.length > 1 || sec.title !== doc.title) {
      bodyParas.push(
        `<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t xml:space="preserve">${escapeXml(sec.title)}</w:t></w:r></w:p>`,
      )
    }
    if (sec.meta) {
      bodyParas.push(
        `<w:p><w:r><w:rPr><w:i/><w:sz w:val="20"/><w:color w:val="8D5C72"/></w:rPr><w:t xml:space="preserve">${escapeXml(sec.meta)}</w:t></w:r></w:p>`,
      )
    }
    sec.blocks.forEach((blk) => bodyParas.push(docxBlockXml(blk)))
  })

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
</Types>`,
  )

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
</Relationships>`,
  )

  zip.file(
    'word/_rels/document.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`,
  )

  zip.file(
    'word/styles.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr>
    <w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/><w:sz w:val="22"/><w:color w:val="3C2731"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Title">
    <w:name w:val="Title"/>
    <w:pPr><w:spacing w:after="160"/></w:pPr>
    <w:rPr><w:b/><w:sz w:val="44"/><w:color w:val="4A2436"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading1">
    <w:name w:val="heading 1"/>
    <w:pPr><w:spacing w:before="240" w:after="100"/></w:pPr>
    <w:rPr><w:b/><w:sz w:val="32"/><w:color w:val="4A2436"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading2">
    <w:name w:val="heading 2"/>
    <w:pPr><w:spacing w:before="180" w:after="80"/></w:pPr>
    <w:rPr><w:b/><w:sz w:val="26"/><w:color w:val="4A2436"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading3">
    <w:name w:val="heading 3"/>
    <w:pPr><w:spacing w:before="140" w:after="60"/></w:pPr>
    <w:rPr><w:b/><w:sz w:val="23"/><w:color w:val="8D5C72"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Quote">
    <w:name w:val="Quote"/>
    <w:pPr><w:ind w:left="360"/><w:spacing w:before="80" w:after="120"/></w:pPr>
    <w:rPr><w:i/><w:color w:val="6E4258"/></w:rPr>
  </w:style>
</w:styles>`,
  )

  zip.file(
    'docProps/core.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <dc:title>${escapeXml(doc.title)}</dc:title>
  <dc:creator>${escapeXml(doc.author || 'Hidden Book Village')}</dc:creator>
</cp:coreProperties>`,
  )

  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${bodyParas.join('\n    ')}
    <w:sectPr>
      ${docxPageSizeXml(doc.pageSize, doc.orientation)}
      <w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/>
    </w:sectPr>
  </w:body>
</w:document>`,
  )

  return zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  })
}

/* ==========================================================================
 * 6. PowerPoint (.pptx) via dynamic JSZip
 * ========================================================================== */

function buildPptxParagraphXml(blk) {
  if (blk.type === 'hr') {
    return '<a:p><a:r><a:rPr lang="en-US" sz="1200"><a:solidFill><a:srgbClr val="D989AA"/></a:solidFill></a:rPr><a:t>────────────────────</a:t></a:r></a:p>'
  }
  const lvl = Math.min(8, Math.max(0, blk.indent || 0))
  const marL = lvl * 342900
  const sz = blk.type === 'h2' ? 2000 : blk.type === 'h3' ? 1700 : blk.type === 'h4' ? 1500 : 1400
  const isHeading = blk.type === 'h2' || blk.type === 'h3' || blk.type === 'h4'
  const color = blk.type === 'quote' ? '8D5C72' : '4A2436'

  const runsXml = (blk.runs || [])
    .map((r) => {
      const text = String(r.text || '')
      if (!text) return ''
      const b = r.bold || isHeading ? ' b="1"' : ''
      const i = r.italic || blk.type === 'quote' ? ' i="1"' : ''
      const u = r.underline ? ' u="sng"' : ''
      const s = r.strike ? ' strike="sngStrike"' : ''
      const rPr = `<a:rPr lang="en-US" sz="${sz}"${b}${i}${u}${s}><a:solidFill><a:srgbClr val="${color}"/></a:solidFill></a:rPr>`
      return text
        .split('\n')
        .map((seg, idx) => {
          const br = idx > 0 ? `<a:br>${rPr}</a:br>` : ''
          const run = seg ? `<a:r>${rPr}<a:t>${escapeXml(seg)}</a:t></a:r>` : ''
          return `${br}${run}`
        })
        .join('')
    })
    .join('')

  return `<a:p><a:pPr marL="${marL}"/>${runsXml}<a:endParaRPr lang="en-US" sz="${sz}"/></a:p>`
}

function buildPptxSlideXml({ isCover = false, heading = '', subtitle = '', blocks = [] }) {
  if (isCover) {
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFF5F8"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="2" name="Title"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>
        <p:spPr><a:xfrm><a:off x="914400" y="2100000"/><a:ext cx="10363200" cy="1400000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>
        <p:txBody><a:bodyPr wrap="square" anchor="ctr"/><a:lstStyle/><a:p><a:pPr algn="ctr"/><a:r><a:rPr lang="en-US" sz="4000" b="1"><a:solidFill><a:srgbClr val="4A2436"/></a:solidFill></a:rPr><a:t>${escapeXml(heading)}</a:t></a:r></a:p></p:txBody>
      </p:sp>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="3" name="Subtitle"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>
        <p:spPr><a:xfrm><a:off x="1371600" y="3650000"/><a:ext cx="9448800" cy="1000000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>
        <p:txBody><a:bodyPr wrap="square"/><a:lstStyle/><a:p><a:pPr algn="ctr"/><a:r><a:rPr lang="en-US" sz="2000" i="1"><a:solidFill><a:srgbClr val="8D5C72"/></a:solidFill></a:rPr><a:t>${escapeXml(subtitle || 'Exported from Hidden Book Village')}</a:t></a:r></a:p></p:txBody>
      </p:sp>
    </p:spTree>
  </p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sld>`
  }

  const bodyParas =
    blocks.length > 0
      ? blocks.map(buildPptxParagraphXml).join('')
      : '<a:p><a:endParaRPr lang="en-US" sz="1400"/></a:p>'

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFFDFD"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="2" name="Slide Title"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>
        <p:spPr><a:xfrm><a:off x="685800" y="420000"/><a:ext cx="10820400" cy="760000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="FDE8F1"/></a:solidFill><a:ln w="19050"><a:solidFill><a:srgbClr val="D989AA"/></a:solidFill></a:ln></p:spPr>
        <p:txBody><a:bodyPr lIns="150000" tIns="80000" rIns="150000" bIns="80000" anchor="ctr"/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="2400" b="1"><a:solidFill><a:srgbClr val="4A2436"/></a:solidFill></a:rPr><a:t>${escapeXml(heading)}</a:t></a:r></a:p></p:txBody>
      </p:sp>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="3" name="Content"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>
        <p:spPr><a:xfrm><a:off x="685800" y="1350000"/><a:ext cx="10820400" cy="5100000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>
        <p:txBody><a:bodyPr wrap="square" lIns="91440" tIns="45720" rIns="91440" bIns="45720"/><a:lstStyle/>${bodyParas}</p:txBody>
      </p:sp>
    </p:spTree>
  </p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sld>`
}

export async function buildPptxBlob(doc) {
  const zip = new JSZip()

  // Paginate sections cleanly into slides (~11 visual lines / ~680 chars per slide)
  const slides = [{ isCover: true, heading: doc.title, subtitle: doc.subtitle || '' }]

  doc.sections.forEach((sec) => {
    const nonEmptyBlocks = sec.blocks.filter((b) => b.type === 'hr' || runsToPlainText(b.runs).trim())
    if (nonEmptyBlocks.length === 0) {
      slides.push({ isCover: false, heading: sec.title, blocks: [] })
      return
    }

    let chunk = []
    let weight = 0
    let pageNum = 1

    const flush = () => {
      if (chunk.length === 0) return
      slides.push({
        isCover: false,
        heading: pageNum === 1 ? sec.title : `${sec.title} (${pageNum})`,
        blocks: chunk,
      })
      chunk = []
      weight = 0
      pageNum += 1
    }

    if (sec.meta) {
      chunk.push({ type: 'quote', indent: 0, runs: [{ text: sec.meta, italic: true }] })
      weight += 2
    }

    nonEmptyBlocks.forEach((blk) => {
      const len = runsToPlainText(blk.runs).length
      const linesEst = Math.max(1, Math.ceil(len / 75))
      if (chunk.length > 0 && weight + linesEst > 13) {
        flush()
      }
      chunk.push(blk)
      weight += linesEst + 0.5
    })
    flush()
  })

  const slideOverrides = slides
    .map(
      (_, i) =>
        `  <Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`,
    )
    .join('\n')

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
  <Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>
  <Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>
  <Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>
${slideOverrides}
</Types>`,
  )

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
</Relationships>`,
  )

  const presRels = [
    '  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>',
    ...slides.map(
      (_, i) =>
        `  <Relationship Id="rId${i + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i + 1}.xml"/>`,
    ),
  ].join('\n')

  zip.file(
    'ppt/_rels/presentation.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${presRels}
</Relationships>`,
  )

  const sldIdLst = slides
    .map((_, i) => `    <p:sldId id="${256 + i}" r:id="rId${i + 2}"/>`)
    .join('\n')

  zip.file(
    'ppt/presentation.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>
  <p:sldIdLst>
${sldIdLst}
  </p:sldIdLst>
  <p:sldSz cx="12192000" cy="6858000"/>
  <p:notesSz cx="6858000" cy="9144000"/>
</p:presentation>`,
  )

  zip.file(
    'ppt/slideMasters/_rels/slideMaster1.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>
</Relationships>`,
  )

  zip.file(
    'ppt/slideMasters/slideMaster1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld>
  <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
  <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>
</p:sldMaster>`,
  )

  zip.file(
    'ppt/slideLayouts/_rels/slideLayout1.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>
</Relationships>`,
  )

  zip.file(
    'ppt/slideLayouts/slideLayout1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank" preserve="1">
  <p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sldLayout>`,
  )

  zip.file(
    'ppt/theme/theme1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Sakura Pastel">
  <a:themeElements>
    <a:clrScheme name="Sakura Pastel">
      <a:dk1><a:srgbClr val="4A2436"/></a:dk1><a:lt1><a:srgbClr val="FFFDFD"/></a:lt1>
      <a:dk2><a:srgbClr val="8D5C72"/></a:dk2><a:lt2><a:srgbClr val="FFF5F8"/></a:lt2>
      <a:accent1><a:srgbClr val="E8ACC4"/></a:accent1><a:accent2><a:srgbClr val="D989AA"/></a:accent2>
      <a:accent3><a:srgbClr val="C6A8EB"/></a:accent3><a:accent4><a:srgbClr val="9AD4B8"/></a:accent4>
      <a:accent5><a:srgbClr val="ADD7F5"/></a:accent5><a:accent6><a:srgbClr val="F3DE9C"/></a:accent6>
      <a:hlink><a:srgbClr val="8D5C72"/></a:hlink><a:folHlink><a:srgbClr val="A37ED6"/></a:folHlink>
    </a:clrScheme>
    <a:fontScheme name="Classic">
      <a:majorFont><a:latin typeface="Georgia"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont>
      <a:minorFont><a:latin typeface="Georgia"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont>
    </a:fontScheme>
    <a:fmtScheme name="Simple">
      <a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst>
      <a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="28575"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst>
      <a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>
      <a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst>
    </a:fmtScheme>
  </a:themeElements>
</a:theme>`,
  )

  slides.forEach((slide, idx) => {
    const n = idx + 1
    zip.file(`ppt/slides/slide${n}.xml`, buildPptxSlideXml(slide))
    zip.file(
      `ppt/slides/_rels/slide${n}.xml.rels`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
</Relationships>`,
    )
  })

  return zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  })
}

/* ==========================================================================
 * 7. OpenDocument Text (.odt) via dynamic JSZip
 * ========================================================================== */

export async function buildOdtBlob(doc) {
  const zip = new JSZip()

  // ODF spec requires uncompressed `mimetype` as the very first ZIP entry
  zip.file('mimetype', 'application/vnd.oasis.opendocument.text', { compression: 'STORE' })

  const spanStyles = new Map()
  const getSpanStyle = (run) => {
    const key = [
      run.bold ? 'b' : '',
      run.italic ? 'i' : '',
      run.underline ? 'u' : '',
      run.strike ? 's' : '',
      run.highlight ? 'h' : '',
      run.code ? 'c' : '',
    ].join('')
    if (!key) return ''
    if (!spanStyles.has(key)) {
      const attrs = []
      if (run.bold) attrs.push('fo:font-weight="bold"')
      if (run.italic) attrs.push('fo:font-style="italic"')
      if (run.underline) attrs.push('style:text-underline-style="solid" style:text-underline-width="auto"')
      if (run.strike) attrs.push('style:text-line-through-style="solid"')
      if (run.highlight) attrs.push('fo:background-color="#fff099"')
      if (run.code) attrs.push('style:font-name="Courier New"')
      spanStyles.set(key, {
        name: `T_${key}`,
        xml: `<style:style style:name="T_${key}" style:family="text"><style:text-properties ${attrs.join(' ')}/></style:style>`,
      })
    }
    return spanStyles.get(key).name
  }

  const runsToOdt = (runs = []) =>
    runs
      .map((r) => {
        const styleName = getSpanStyle(r)
        const parts = String(r.text || '')
          .split('\n')
          .map((p) => escapeXml(p))
          .join('<text:line-break/>')
        if (!parts) return ''
        return styleName ? `<text:span text:style-name="${styleName}">${parts}</text:span>` : parts
      })
      .join('')

  const bodyNodes = [
    `<text:h text:style-name="Title" text:outline-level="1">${escapeXml(doc.title)}</text:h>`,
  ]
  if (doc.subtitle) {
    bodyNodes.push(`<text:p text:style-name="Subtitle">${escapeXml(doc.subtitle)}</text:p>`)
  }

  doc.sections.forEach((sec) => {
    if (doc.sections.length > 1 || sec.title !== doc.title) {
      bodyNodes.push(
        `<text:h text:style-name="Heading_1" text:outline-level="2">${escapeXml(sec.title)}</text:h>`,
      )
    }
    if (sec.meta) {
      bodyNodes.push(`<text:p text:style-name="Subtitle">${escapeXml(sec.meta)}</text:p>`)
    }
    sec.blocks.forEach((blk) => {
      if (blk.type === 'hr') {
        bodyNodes.push('<text:p text:style-name="Divider"/>')
        return
      }
      const lvl = Math.min(8, Math.max(0, blk.indent || 0))
      const inner = runsToOdt(blk.runs)
      if (blk.type === 'h2') {
        bodyNodes.push(`<text:h text:style-name="Heading_1" text:outline-level="2">${inner}</text:h>`)
      } else if (blk.type === 'h3') {
        bodyNodes.push(`<text:h text:style-name="Heading_2" text:outline-level="3">${inner}</text:h>`)
      } else if (blk.type === 'h4') {
        bodyNodes.push(`<text:h text:style-name="Heading_3" text:outline-level="4">${inner}</text:h>`)
      } else if (blk.type === 'quote') {
        bodyNodes.push(`<text:p text:style-name="Quote">${inner}</text:p>`)
      } else {
        const pStyle = lvl > 0 ? `P_Indent_${lvl}` : 'Standard'
        bodyNodes.push(`<text:p text:style-name="${pStyle}">${inner}</text:p>`)
      }
    })
  })

  const indentStylesXml = Array.from({ length: 8 }, (_, idx) => {
    const lvl = idx + 1
    return `<style:style style:name="P_Indent_${lvl}" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:margin-left="${lvl * 1.2}cm"/></style:style>`
  }).join('\n    ')

  const autoSpanStylesXml = [...spanStyles.values()].map((s) => s.xml).join('\n    ')

  const pageDims = {
    a4: ['21cm', '29.7cm'],
    a5: ['14.8cm', '21cm'],
    a6: ['10.5cm', '14.8cm'],
  }
  const [pw, ph] = pageDims[doc.pageSize] || pageDims.a4
  const [wStr, hStr] = doc.orientation === 'landscape' ? [ph, pw] : [pw, ph]

  zip.file(
    'META-INF/manifest.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2">
  <manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.text"/>
  <manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>
  <manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/>
  <manifest:file-entry manifest:full-path="meta.xml" manifest:media-type="text/xml"/>
</manifest:manifest>`,
  )

  zip.file(
    'meta.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<office:document-meta xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:dc="http://purl.org/dc/elements/1.1/" office:version="1.2">
  <office:meta>
    <dc:title>${escapeXml(doc.title)}</dc:title>
    <dc:creator>${escapeXml(doc.author || 'Hidden Book Village')}</dc:creator>
  </office:meta>
</office:document-meta>`,
  )

  zip.file(
    'styles.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<office:document-styles xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" office:version="1.2">
  <office:styles>
    <style:style style:name="Standard" style:family="paragraph">
      <style:paragraph-properties fo:margin-bottom="0.22cm" fo:line-height="135%"/>
      <style:text-properties fo:font-size="11pt" fo:color="#3c2731"/>
    </style:style>
    <style:style style:name="Title" style:family="paragraph" style:parent-style-name="Standard">
      <style:paragraph-properties fo:margin-bottom="0.35cm"/>
      <style:text-properties fo:font-size="22pt" fo:font-weight="bold" fo:color="#4a2436"/>
    </style:style>
    <style:style style:name="Subtitle" style:family="paragraph" style:parent-style-name="Standard">
      <style:paragraph-properties fo:margin-bottom="0.3cm"/>
      <style:text-properties fo:font-size="10.5pt" fo:font-style="italic" fo:color="#8d5c72"/>
    </style:style>
    <style:style style:name="Heading_1" style:family="paragraph" style:parent-style-name="Standard">
      <style:paragraph-properties fo:margin-top="0.45cm" fo:margin-bottom="0.2cm"/>
      <style:text-properties fo:font-size="15pt" fo:font-weight="bold" fo:color="#4a2436"/>
    </style:style>
    <style:style style:name="Heading_2" style:family="paragraph" style:parent-style-name="Standard">
      <style:paragraph-properties fo:margin-top="0.35cm" fo:margin-bottom="0.15cm"/>
      <style:text-properties fo:font-size="13pt" fo:font-weight="bold" fo:color="#4a2436"/>
    </style:style>
    <style:style style:name="Heading_3" style:family="paragraph" style:parent-style-name="Standard">
      <style:paragraph-properties fo:margin-top="0.25cm" fo:margin-bottom="0.1cm"/>
      <style:text-properties fo:font-size="11.5pt" fo:font-weight="bold" fo:color="#8d5c72"/>
    </style:style>
    <style:style style:name="Quote" style:family="paragraph" style:parent-style-name="Standard">
      <style:paragraph-properties fo:margin-left="0.8cm" fo:padding-left="0.3cm" fo:border-left="2pt solid #d989aa"/>
      <style:text-properties fo:font-style="italic" fo:color="#6e4258"/>
    </style:style>
    <style:style style:name="Divider" style:family="paragraph" style:parent-style-name="Standard">
      <style:paragraph-properties fo:border-bottom="1pt solid #e8acc4" fo:margin-top="0.25cm" fo:margin-bottom="0.25cm"/>
    </style:style>
  </office:styles>
  <office:automatic-styles>
    <style:page-layout style:name="PM1">
      <style:page-layout-properties fo:page-width="${wStr}" fo:page-height="${hStr}" style:print-orientation="${doc.orientation === 'landscape' ? 'landscape' : 'portrait'}" fo:margin-top="2cm" fo:margin-bottom="2cm" fo:margin-left="2cm" fo:margin-right="2cm"/>
    </style:page-layout>
  </office:automatic-styles>
  <office:master-styles>
    <style:master-page style:name="Standard" style:page-layout-name="PM1"/>
  </office:master-styles>
</office:document-styles>`,
  )

  zip.file(
    'content.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" office:version="1.2">
  <office:automatic-styles>
    ${indentStylesXml}
    ${autoSpanStylesXml}
  </office:automatic-styles>
  <office:body>
    <office:text>
      ${bodyNodes.join('\n      ')}
    </office:text>
  </office:body>
</office:document-content>`,
  )

  return zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.oasis.opendocument.text',
  })
}

/* ==========================================================================
 * 8. EPUB (.epub) via dynamic JSZip (EPUB 3 + EPUB 2 NCX compatible)
 * ========================================================================== */

export async function buildEpubBlob(doc) {
  const zip = new JSZip()
  const bookUuid = `urn:uuid:hbv-${Date.now().toString(36)}`
  const modified = new Date().toISOString().replace(/\.\d+Z$/, 'Z')

  // EPUB spec requires uncompressed `mimetype` as the first entry
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' })

  zip.file(
    'META-INF/container.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`,
  )

  zip.file(
    'OEBPS/style.css',
    `body { font-family: Georgia, serif; line-height: 1.7; color: #3c2731; margin: 1.2em; }
h1, h2, h3, h4 { color: #4a2436; }
.meta { color: #8d5c72; font-style: italic; margin-bottom: 1.2em; }
p { margin: 0 0 0.8em; }
blockquote { margin: 0.8em 0; padding: 0.4em 0.9em; border-left: 3px solid #d989aa; font-style: italic; }
hr { border: 0; border-top: 1px dashed #d989aa; margin: 1.2em 0; }
mark { background: #fff099; }
code { font-family: monospace; }
`,
  )

  const chapterItems = doc.sections.map((sec, idx) => ({
    id: `ch${idx + 1}`,
    href: `chapter-${idx + 1}.xhtml`,
    title: sec.title || `Section ${idx + 1}`,
    meta: sec.meta || '',
    blocks: sec.blocks || [],
  }))

  chapterItems.forEach((ch) => {
    const bodyHtml = ch.blocks.map((b) => blockToHtml(b, true)).join('\n    ')
    zip.file(
      `OEBPS/${ch.href}`,
      `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="en" lang="en">
<head>
  <title>${escapeXml(ch.title)}</title>
  <link rel="stylesheet" type="text/css" href="style.css"/>
</head>
<body>
  <h1>${escapeXml(ch.title)}</h1>
  ${ch.meta ? `<p class="meta">${escapeXml(ch.meta)}</p>` : ''}
  ${bodyHtml || '<p>&#160;</p>'}
</body>
</html>`,
    )
  })

  const navLis = chapterItems
    .map((ch) => `      <li><a href="${ch.href}">${escapeXml(ch.title)}</a></li>`)
    .join('\n')

  zip.file(
    'OEBPS/nav.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="en" lang="en">
<head>
  <title>${escapeXml(doc.title)}</title>
  <link rel="stylesheet" type="text/css" href="style.css"/>
</head>
<body>
  <nav epub:type="toc" id="toc">
    <h1>${escapeXml(doc.title)}</h1>
    <ol>
${navLis}
    </ol>
  </nav>
</body>
</html>`,
  )

  const ncxPoints = chapterItems
    .map(
      (ch, idx) => `    <navPoint id="navPoint-${idx + 1}" playOrder="${idx + 1}">
      <navLabel><text>${escapeXml(ch.title)}</text></navLabel>
      <content src="${ch.href}"/>
    </navPoint>`,
    )
    .join('\n')

  zip.file(
    'OEBPS/toc.ncx',
    `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head>
    <meta name="dtb:uid" content="${escapeXml(bookUuid)}"/>
  </head>
  <docTitle><text>${escapeXml(doc.title)}</text></docTitle>
  <navMap>
${ncxPoints}
  </navMap>
</ncx>`,
  )

  const manifestItems = chapterItems
    .map((ch) => `    <item id="${ch.id}" href="${ch.href}" media-type="application/xhtml+xml"/>`)
    .join('\n')
  const spineItems = chapterItems.map((ch) => `    <itemref idref="${ch.id}"/>`).join('\n')

  zip.file(
    'OEBPS/content.opf',
    `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="bookid">${escapeXml(bookUuid)}</dc:identifier>
    <dc:title>${escapeXml(doc.title)}</dc:title>
    <dc:creator>${escapeXml(doc.author || 'Hidden Book Village')}</dc:creator>
    ${doc.subtitle ? `<dc:description>${escapeXml(doc.subtitle)}</dc:description>` : ''}
    <dc:language>en</dc:language>
    <meta property="dcterms:modified">${modified}</meta>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
    <item id="css" href="style.css" media-type="text/css"/>
${manifestItems}
  </manifest>
  <spine toc="ncx">
${spineItems}
  </spine>
</package>`,
  )

  return zip.generateAsync({
    type: 'blob',
    mimeType: 'application/epub+zip',
  })
}

/* ==========================================================================
 * Unified High-Level Export Trigger
 * ========================================================================== */

export async function exportDocument(doc, format, baseFilename = '') {
  const slug = slugifyFilename(baseFilename || doc.title, 'export')
  if (format === 'txt') {
    const text = buildTxtContent(doc)
    await triggerBlobDownload(new Blob([text], { type: 'text/plain;charset=utf-8' }), `${slug}.txt`)
    return
  }
  if (format === 'html') {
    const html = buildHtmlContent(doc)
    await triggerBlobDownload(new Blob([html], { type: 'text/html;charset=utf-8' }), `${slug}.html`)
    return
  }
  if (format === 'pdf') {
    const blob = await buildPdfBlob(doc)
    await triggerBlobDownload(blob, `${slug}.pdf`)
    return
  }
  if (format === 'docx') {
    const blob = await buildDocxBlob(doc)
    await triggerBlobDownload(blob, `${slug}.docx`)
    return
  }
  if (format === 'pptx') {
    const blob = await buildPptxBlob(doc)
    await triggerBlobDownload(blob, `${slug}.pptx`)
    return
  }
  if (format === 'odt') {
    const blob = await buildOdtBlob(doc)
    await triggerBlobDownload(blob, `${slug}.odt`)
    return
  }
  if (format === 'epub') {
    const blob = await buildEpubBlob(doc)
    await triggerBlobDownload(blob, `${slug}.epub`)
    return
  }
  throw new Error(`Unsupported export format: ${format}`)
}

export async function exportStructuredList(listData, format, baseFilename = '') {
  const slug = slugifyFilename(baseFilename || listData.title, 'list')
  if (format === 'json') {
    const json = buildListJsonContent(listData)
    await triggerBlobDownload(new Blob([json], { type: 'application/json;charset=utf-8' }), `${slug}.json`)
    return
  }
  if (format === 'xml') {
    const xml = buildListXmlContent(listData)
    await triggerBlobDownload(new Blob([xml], { type: 'application/xml;charset=utf-8' }), `${slug}.xml`)
    return
  }
  const doc = listDataToExportDoc(listData)
  await exportDocument(doc, format, slug)
}
