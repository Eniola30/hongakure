import { useEffect, useRef, useState } from 'react'
import { CoverArt, CoverPicker, coverFrameClass } from './CoverArt.jsx'
import { ExportMenu } from './ExportMenu.jsx'
import {
  BOOK_EXPORT_FORMATS,
  exportDocument,
  notebookToExportDoc,
  singlePageToExportDoc,
} from './exporters.js'
import { FontPicker, PixelPicker } from './FontPicker.jsx'
import { exportFileToDevice } from './nativeFileExport.js'
import {
  EMBLEM_GROUPS,
  PIXEL_EMBLEMS,
  PixelArrow,
  PixelBin,
  PixelEmblem,
  PixelFullscreenIcon,
  PixelMoodIcon,
  PixelPencil,
} from './icons.jsx'
import { PixelWindow } from './PixelWindow.jsx'
import {
  ContextDeleteItem,
  PixelContextMenu,
  useItemContextTrigger,
} from './PixelContextMenu.jsx'
import {
  PixelCheckboxIcon,
  buildChecklistItemHtml,
  buildPixelCheckboxSvgMarkup,
  checkboxAriaChecked,
  checkboxTooltip,
  nextCheckboxState,
  normalizeCheckboxState,
  richHtmlToMarkdown,
  saveCheckboxStyle,
  saveWritingCheckMode,
  upgradeLegacyChecklistsInHtml,
  useCheckboxStyle,
  useWritingCheckMode,
} from './PixelCheckbox.jsx'
import { PageDecorControls, PageDecorOverlay } from './PageDecor.jsx'
import {
  DEFAULT_PAGE_DECOR,
  DEFAULT_WRITING_CATEGORIES,
  NOTEBOOKS_STORAGE_KEY,
  PAGE_DECOR_STYLES,
  WRITING_MOODS,
  findWritingMood,
  idbSet,
  loadHeavyKey,
  loadNotebooksData,
  loadWritingCategories,
  normalizeNotebooksData,
  normalizePageDecor,
  normalizeWritingMood,
  saveNotebooksData,
  saveWritingCategories,
} from './storage.js'
import { STUDY_COLORS, normalizeStudyColor } from './studyMeta.jsx'
import { importWritingFile } from './writingImport.js'

const STORAGE_KEY = NOTEBOOKS_STORAGE_KEY
const ACTIVE_NB_KEY = 'pink-shelf-active-notebook'
const CUSTOM_FONTS_KEY = 'pink-shelf-custom-fonts'

const CATEGORIES = DEFAULT_WRITING_CATEGORIES
const NOTEBOOK_EXPORT_FORMATS = [
  ...BOOK_EXPORT_FORMATS,
  { id: 'md', ext: 'md', label: 'Markdown (.md)' },
]
const VALID_EMBLEM_IDS = new Set(PIXEL_EMBLEMS.map((e) => e.id))
const normalizeEmblem = (id) => (VALID_EMBLEM_IDS.has(id) ? id : 'none')
const BINDINGS = [
  { id: 'spiral', label: 'Spiral' },
  { id: 'hardcover', label: 'Hardcover' },
  { id: 'stitched', label: 'Stitched' },
  { id: 'scroll', label: 'Scroll' },
]

const NOTEBOOK_PAPERS = [
  { id: 'white', label: 'White', bg: '#fffdf9', text: '#3c2731', rule: 'rgba(217, 137, 170, 0.24)' },
  { id: 'ivory', label: 'Warm Ivory', bg: '#fbf3e4', text: '#3d2e22', rule: 'rgba(186, 150, 108, 0.28)' },
  { id: 'blush', label: 'Blush Pink', bg: '#fff2f7', text: '#4a2436', rule: 'rgba(217, 137, 170, 0.3)' },
  { id: 'mint', label: 'Mint Paper', bg: '#f1fbf5', text: '#244034', rule: 'rgba(110, 184, 150, 0.28)' },
  { id: 'lavender', label: 'Lavender', bg: '#f6f1ff', text: '#35244d', rule: 'rgba(163, 126, 214, 0.28)' },
  { id: 'night', label: 'Night Dark', bg: '#1c151a', text: '#f4e8ee', rule: 'rgba(232, 172, 196, 0.2)' },
]

const PAPER_PATTERNS = [
  { id: 'lined', label: 'Lined' },
  { id: 'dotted', label: 'Dotted' },
  { id: 'grid', label: 'Grid' },
  { id: 'blank', label: 'Blank' },
  { id: 'custom', label: 'Custom Image' },
]

const CUSTOM_PATTERN_MODES = [
  { id: 'tile', label: 'Tile' },
  { id: 'cover', label: 'Fill Page' },
  { id: 'contain', label: 'Fit Page' },
]

const PAGE_SIZES = [
  { id: 'infinite', label: 'Infinite Scroll', shortLabel: 'Infinite' },
  { id: 'a4', label: 'A4', shortLabel: 'A4', portraitW: 794, portraitH: 1123 },
  { id: 'a5', label: 'A5', shortLabel: 'A5', portraitW: 559, portraitH: 794 },
  { id: 'a6', label: 'A6', shortLabel: 'A6', portraitW: 397, portraitH: 559 },
]

const PAGE_ORIENTATIONS = [
  { id: 'portrait', label: 'Portrait (Vertical)', shortLabel: 'Portrait' },
  { id: 'landscape', label: 'Landscape', shortLabel: 'Landscape' },
]

const REGISTERED_CUSTOM_FONTS = new Set()

async function registerCustomFontFace(font) {
  if (!font?.id || !font?.familyName || !font?.dataUrl) return false
  if (typeof FontFace === 'undefined' || typeof document === 'undefined' || !document.fonts) {
    return false
  }
  if (REGISTERED_CUSTOM_FONTS.has(font.id)) return true
  const face = new FontFace(font.familyName, `url("${font.dataUrl}")`)
  const loaded = await face.load()
  document.fonts.add(loaded)
  REGISTERED_CUSTOM_FONTS.add(font.id)
  return true
}

function formatCustomFontLabel(filename) {
  const base = (filename || '').replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim()
  return base || 'Custom Font'
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Could not read that file.'))
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result) resolve(reader.result)
      else reject(new Error('Empty file.'))
    }
    reader.readAsDataURL(file)
  })
}

async function readPatternImage(file) {
  const dataUrl = await readFileAsDataUrl(file)
  if (file.type === 'image/gif' || file.type === 'image/svg+xml') {
    return dataUrl
  }
  return new Promise((resolve) => {
    const img = new Image()
    img.onerror = () => resolve(dataUrl)
    img.onload = () => {
      const maxDim = 1400
      const largest = Math.max(img.width, img.height)
      if (!largest || largest <= maxDim) {
        resolve(dataUrl)
        return
      }
      const scale = maxDim / largest
      const w = Math.max(1, Math.round(img.width * scale))
      const h = Math.max(1, Math.round(img.height * scale))
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        resolve(dataUrl)
        return
      }
      ctx.drawImage(img, 0, 0, w, h)
      const isTransparentType = file.type === 'image/png' || file.type === 'image/webp'
      const out = canvas.toDataURL(isTransparentType ? 'image/webp' : 'image/jpeg', 0.88)
      resolve(out.startsWith('data:image/') ? out : dataUrl)
    }
    img.src = dataUrl
  })
}

async function loadUploadedCustomFont(file) {
  const lower = (file?.name || '').toLowerCase()
  let format = ''
  if (lower.endsWith('.woff2')) format = 'woff2'
  else if (lower.endsWith('.ttf')) format = 'truetype'
  else if (lower.endsWith('.otf')) format = 'opentype'
  else {
    throw new Error('Please choose a .ttf, .otf, or .woff2 font file.')
  }
  if (file.size > 12 * 1024 * 1024) {
    throw new Error('Font file is too large (max 12 MB).')
  }
  const dataUrl = await readFileAsDataUrl(file)
  const id = `cfont-${uid()}`
  const familyName = `HBVCustomFont_${id.replace(/[^a-z0-9]/gi, '_')}`
  const record = {
    id,
    label: formatCustomFontLabel(file.name),
    familyName,
    family: `'${familyName}', 'Literata', Georgia, serif`,
    dataUrl,
    format,
    fileName: file.name,
  }
  try {
    await registerCustomFontFace(record)
  } catch {
    throw new Error('Browser could not decode that font file. Try another .ttf, .otf, or .woff2.')
  }
  return record
}

const NOTEBOOK_FONTS = [
  { id: 'serif', label: 'Serif', family: "'Literata', Georgia, serif" },
  { id: 'sans', label: 'Sans', family: "'Verdana', 'Segoe UI', sans-serif" },
  { id: 'mono', label: 'Mono', family: "'Courier New', 'Courier', monospace" },
  { id: 'pixel', label: 'Pixel', family: "'Pixelify Digits', 'Pixelify Sans', 'Courier New', monospace" },
  { id: 'rpgpixel', label: 'RPG Pixel', family: "'DotGothic16', 'Pixelify Digits', 'Pixelify Sans', monospace" },
  { id: 'hand', label: 'Handwriting', family: "'Comic Sans MS', 'Segoe Print', cursive" },
  { id: 'oatmilk', label: 'Oat Milk', family: "'Patrick Hand', cursive" },
  { id: 'orion', label: 'Orion Sans', family: "'Mali', sans-serif" },
  { id: 'study', label: 'Study Notes', family: "'Kalam', cursive" },
  { id: 'honeytoast', label: 'Honey Toast', family: "'Gaegu', cursive" },
  { id: 'espresso', label: 'Espresso', family: "'Quicksand', sans-serif" },
  { id: 'creampuff', label: 'Cream Puff', family: "'Fredoka', sans-serif" },
  { id: 'typewriter', label: 'American Typewriter', family: "'American Typewriter', 'Arvo', 'Courier Prime', Georgia, serif" },
]

const NB_HIGHLIGHT_COLORS = [
  { id: 'pink', label: 'Pink', bg: 'rgba(232, 172, 196, 0.55)' },
  { id: 'yellow', label: 'Yellow', bg: 'rgba(255, 235, 130, 0.65)' },
  { id: 'green', label: 'Green', bg: 'rgba(160, 220, 150, 0.55)' },
  { id: 'blue', label: 'Blue', bg: 'rgba(150, 200, 255, 0.55)' },
  { id: 'purple', label: 'Purple', bg: 'rgba(200, 170, 240, 0.55)' },
]

const BULLET_STYLES = [
  { id: 'disc', symbol: '•', label: 'Filled Circle' },
  { id: 'circle', symbol: '◦', label: 'Hollow Circle' },
  { id: 'square', symbol: '▪', label: 'Filled Square' },
  { id: 'hollow-square', symbol: '▫', label: 'Hollow Square' },
  { id: 'dash', symbol: '–', label: 'Dash' },
  { id: 'arrow', symbol: '▸', label: 'Arrow' },
  { id: 'arrow-line', symbol: '→', label: 'Line Arrow' },
  { id: 'diamond', symbol: '◆', label: 'Diamond' },
  { id: 'star', symbol: '★', label: 'Star' },
  { id: 'sparkle', symbol: '✦', label: 'Sparkle' },
  { id: 'heart', symbol: '♥', label: 'Heart' },
  { id: 'flower', symbol: '✿', label: 'Flower' },
]

const BULLET_SYMBOLS = BULLET_STYLES.map((item) => item.symbol)
const LIST_MARKER_SYMBOLS = [...BULLET_SYMBOLS, '☐', '☑', '◧']
const MAX_INDENT = 8
const INDENT_STEP_EM = 2
const BLOCK_TAGS = new Set(['DIV', 'P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'LI'])

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

const ANY_LIST_MARKER_RE = new RegExp(
  `^(${LIST_MARKER_SYMBOLS.map(escapeRegex).join('|')})[ \\u00a0]`,
)
const NUMBERED_PREFIX_RE = /^(\d+)\.[ \u00a0]/

function getBlockIndent(block) {
  if (!block || block.nodeType !== 1) return 0
  const attr = Number.parseInt(block.getAttribute('data-indent') || '', 10)
  if (Number.isFinite(attr) && attr > 0) return Math.min(MAX_INDENT, attr)
  const ml = block.style?.marginLeft || ''
  const emMatch = ml.match(/^(\d+(?:\.\d+)?)em$/)
  if (emMatch) {
    return Math.min(MAX_INDENT, Math.max(0, Math.round(Number(emMatch[1]) / INDENT_STEP_EM)))
  }
  return 0
}

function setBlockIndent(block, level) {
  if (!block || block.nodeType !== 1) return
  const clamped = Math.max(0, Math.min(MAX_INDENT, Math.round(level)))
  if (clamped === 0) {
    block.removeAttribute('data-indent')
    block.style.marginLeft = ''
  } else {
    block.setAttribute('data-indent', String(clamped))
    block.style.marginLeft = `${clamped * INDENT_STEP_EM}em`
  }
}

function findEnclosingBlock(editor, node) {
  let cur = node
  if (cur && cur.nodeType === 3) cur = cur.parentElement
  while (cur && cur !== editor) {
    if (
      cur.nodeType === 1 &&
      BLOCK_TAGS.has(cur.tagName) &&
      !cur.classList.contains('nb-inline-fig')
    ) {
      return cur
    }
    cur = cur.parentElement
  }
  return null
}

function isTopLevelBlockNode(node) {
  if (!node || node.nodeType !== 1) return false
  return BLOCK_TAGS.has(node.tagName) || node.tagName === 'HR' || node.tagName === 'FIGURE'
}

function findFirstTextNode(root) {
  if (!root) return null
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  let current = walker.nextNode()
  while (current) {
    if (current.nodeValue && current.nodeValue.length > 0) return current
    current = walker.nextNode()
  }
  return null
}

function blockHasVisibleContent(block) {
  if (!block) return false
  if ((block.textContent || '').length > 0) return true
  return Boolean(block.querySelector('img, figure, hr'))
}

function isChecklistBlock(block) {
  return Boolean(block && block.nodeType === 1 && block.classList.contains('nb-check-item'))
}

function getChecklistBox(block) {
  if (!block || block.nodeType !== 1) return null
  return block.querySelector(':scope > .nb-check-box') ?? null
}

function createChecklistBoxElement(state = 'todo', mode = '3-state') {
  const clean = normalizeCheckboxState(state)
  const box = document.createElement('span')
  box.className = 'nb-check-box'
  box.setAttribute('contenteditable', 'false')
  box.setAttribute('role', 'checkbox')
  box.setAttribute('aria-checked', checkboxAriaChecked(clean))
  box.setAttribute('title', checkboxTooltip(clean, mode))
  box.innerHTML = buildPixelCheckboxSvgMarkup(clean, 16)
  return box
}

function setChecklistBlockState(block, nextState, mode = '3-state') {
  if (!block || block.nodeType !== 1) return
  const clean = normalizeCheckboxState(nextState)
  block.classList.add('nb-check-item')
  block.setAttribute('data-check', clean)
  let box = getChecklistBox(block)
  if (!box) {
    box = createChecklistBoxElement(clean, mode)
    block.insertBefore(box, block.firstChild)
    return
  }
  if (block.firstChild !== box) {
    block.insertBefore(box, block.firstChild)
  }
  box.setAttribute('contenteditable', 'false')
  box.setAttribute('role', 'checkbox')
  box.setAttribute('aria-checked', checkboxAriaChecked(clean))
  box.setAttribute('title', checkboxTooltip(clean, mode))
  box.innerHTML = buildPixelCheckboxSvgMarkup(clean, 16)
}

function placeCaretAtStartOfBlockText(block, sel) {
  if (!block || !sel) return
  const r = document.createRange()
  const firstText = findFirstTextNode(block)
  if (firstText) {
    r.setStart(firstText, 0)
  } else if (isChecklistBlock(block) && getChecklistBox(block)) {
    r.setStart(block, 1)
  } else {
    r.setStart(block, 0)
  }
  r.collapse(true)
  sel.removeAllRanges()
  sel.addRange(r)
}

function ensureEmptyBlockPlaceholder(block) {
  if (!block) return
  if (!blockHasVisibleContent(block) && !block.querySelector('br')) {
    if (isChecklistBlock(block)) {
      const box = getChecklistBox(block)
      if (box) {
        while (box.nextSibling) box.nextSibling.remove()
        block.appendChild(document.createElement('br'))
        return
      }
    }
    block.innerHTML = '<br>'
  }
}

function caretOffsetInBlock(block, range) {
  if (!block || !range || !block.contains(range.startContainer)) return 0
  const pre = document.createRange()
  pre.selectNodeContents(block)
  pre.setEnd(range.startContainer, range.startOffset)
  return pre.toString().length
}

function isCaretAtStartOfBlock(block, range) {
  if (!block || !range || !range.collapsed) return false
  if (!block.contains(range.startContainer)) return false
  const pre = document.createRange()
  pre.selectNodeContents(block)
  pre.setEnd(range.startContainer, range.startOffset)
  if (pre.toString().length > 0) return false
  const frag = pre.cloneContents()
  if (frag.querySelector('img, figure, hr, br')) return false
  return true
}

function isPointAtStartOfBlock(block, container, offset) {
  if (!block || !block.contains(container)) return false
  const pre = document.createRange()
  pre.selectNodeContents(block)
  pre.setEnd(container, offset)
  if (pre.toString().length > 0) return false
  const frag = pre.cloneContents()
  return !frag.querySelector('img, figure, hr, br')
}

function ensureBlockAtPoint(editor, container, offset, sel) {
  const existing = findEnclosingBlock(editor, container)
  if (existing) return existing

  const wasCollapsed = sel && sel.rangeCount > 0 ? sel.getRangeAt(0).collapsed : true
  const origRange = sel && sel.rangeCount > 0 ? sel.getRangeAt(0).cloneRange() : null

  if (editor.childNodes.length === 0) {
    const div = document.createElement('div')
    div.innerHTML = '<br>'
    editor.appendChild(div)
    if (sel) {
      const r = document.createRange()
      r.setStart(div, 0)
      r.collapse(true)
      sel.removeAllRanges()
      sel.addRange(r)
    }
    return div
  }

  let anchor = null
  if (container === editor) {
    const idx = Math.min(offset, editor.childNodes.length - 1)
    const candidate = editor.childNodes[idx] || editor.childNodes[offset - 1]
    if (candidate && candidate.nodeType === 1 && BLOCK_TAGS.has(candidate.tagName) && !candidate.classList.contains('nb-inline-fig')) {
      return candidate
    }
    anchor = candidate
  } else {
    let cur = container
    while (cur && cur.parentNode !== editor) {
      cur = cur.parentNode
    }
    anchor = cur
  }

  if (!anchor || isTopLevelBlockNode(anchor)) {
    const div = document.createElement('div')
    div.innerHTML = '<br>'
    if (container === editor && offset < editor.childNodes.length) {
      editor.insertBefore(div, editor.childNodes[offset])
    } else {
      editor.appendChild(div)
    }
    if (sel) {
      const r = document.createRange()
      r.setStart(div, 0)
      r.collapse(true)
      sel.removeAllRanges()
      sel.addRange(r)
    }
    return div
  }

  // If anchor itself is a bare <br>, turn it into an empty paragraph div
  if (anchor.nodeType === 1 && anchor.tagName === 'BR') {
    const div = document.createElement('div')
    div.innerHTML = '<br>'
    editor.insertBefore(div, anchor)
    anchor.remove()
    if (sel) {
      const r = document.createRange()
      r.setStart(div, 0)
      r.collapse(true)
      sel.removeAllRanges()
      sel.addRange(r)
    }
    return div
  }

  // Wrap contiguous top-level inline nodes around anchor into a <div>
  let startNode = anchor
  while (
    startNode.previousSibling &&
    !isTopLevelBlockNode(startNode.previousSibling) &&
    !(startNode.previousSibling.nodeType === 1 && startNode.previousSibling.tagName === 'BR')
  ) {
    startNode = startNode.previousSibling
  }
  let endNode = anchor
  while (
    endNode.nextSibling &&
    !isTopLevelBlockNode(endNode.nextSibling) &&
    !(endNode.nextSibling.nodeType === 1 && endNode.nextSibling.tagName === 'BR')
  ) {
    endNode = endNode.nextSibling
  }

  const div = document.createElement('div')
  editor.insertBefore(div, startNode)
  let cur = startNode
  while (cur) {
    const next = cur.nextSibling
    div.appendChild(cur)
    if (cur === endNode) break
    cur = next
  }
  // Remove a trailing bare <br> separator directly after the newly wrapped block
  if (div.nextSibling && div.nextSibling.nodeType === 1 && div.nextSibling.tagName === 'BR') {
    div.nextSibling.remove()
  }
  ensureEmptyBlockPlaceholder(div)

  if (sel && origRange) {
    try {
      const nextRange = document.createRange()
      if (origRange.startContainer === editor) {
        nextRange.setStart(div, Math.min(origRange.startOffset, div.childNodes.length))
      } else {
        nextRange.setStart(origRange.startContainer, origRange.startOffset)
      }
      if (wasCollapsed) {
        nextRange.collapse(true)
      } else if (origRange.endContainer === editor) {
        nextRange.setEnd(div, Math.min(origRange.endOffset, div.childNodes.length))
      } else {
        nextRange.setEnd(origRange.endContainer, origRange.endOffset)
      }
      sel.removeAllRanges()
      sel.addRange(nextRange)
    } catch {
      const r = document.createRange()
      r.setStart(div, 0)
      r.collapse(true)
      sel.removeAllRanges()
      sel.addRange(r)
    }
  }
  return div
}

function getSelectedParagraphBlocks(editor, sel) {
  if (!editor || !sel || sel.rangeCount === 0) return []
  const range = sel.getRangeAt(0)
  if (!editor.contains(range.startContainer) || !editor.contains(range.endContainer)) return []

  if (range.collapsed) {
    const block = ensureBlockAtPoint(editor, range.startContainer, range.startOffset, sel)
    return block ? [block] : []
  }

  // Ensure both ends of a multi-line selection live inside block elements
  const startBlock = ensureBlockAtPoint(editor, range.startContainer, range.startOffset, sel)
  const freshRange = sel.rangeCount > 0 ? sel.getRangeAt(0) : range
  ensureBlockAtPoint(editor, freshRange.endContainer, freshRange.endOffset, sel)
  const finalRange = sel.rangeCount > 0 ? sel.getRangeAt(0) : freshRange

  const allBlocks = [...editor.querySelectorAll('div, p, h1, h2, h3, h4, h5, h6, blockquote, li')].filter(
    (el) =>
      !el.classList.contains('nb-inline-fig') &&
      !el.querySelector('div, p, h1, h2, h3, h4, h5, h6, blockquote, li'),
  )

  const selected = allBlocks.filter((block) => {
    if (!finalRange.intersectsNode(block)) return false
    if (
      block !== startBlock &&
      isPointAtStartOfBlock(block, finalRange.endContainer, finalRange.endOffset)
    ) {
      return false
    }
    return true
  })

  if (selected.length === 0 && startBlock) return [startBlock]
  return selected
}

const MOODS = WRITING_MOODS

const WRITING_PROMPTS = [
  'Describe a tiny hidden tea shop only visible when it rains.',
  'Write a letter to your future self six months from today.',
  'A character finds an old book with margin notes in their own handwriting—what do the notes say?',
  'List five small things from today that made you smile.',
  'Begin a scene with: “The lantern flickered once, and the village fell completely quiet.”',
  'Summarize the most interesting idea you learned this week in your own words.',
  'Design a secret room inside a library—what is on the desk?',
]

const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`

function countWords(text) {
  const clean = (text || '').trim()
  if (!clean) return 0
  return clean.split(/\s+/).filter(Boolean).length
}

function notebookWords(nb) {
  return (nb.entries ?? []).reduce((sum, entry) => sum + countWords(entry.content), 0)
}

function formatShortDate(ts) {
  if (!ts) return 'Just now'
  return new Date(ts).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  })
}

const STARTER_NOTEBOOKS = []

function loadNotebooks() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return STARTER_NOTEBOOKS
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) return normalizeNotebooksData(parsed)
  } catch {
    /* Fall back to starter notebooks. */
  }
  return STARTER_NOTEBOOKS
}

function loadActiveNotebookId() {
  try {
    return localStorage.getItem(ACTIVE_NB_KEY) || null
  } catch {
    return null
  }
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function inlineMdToHtml(str) {
  return escapeHtml(str)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/__([^_]+)__/g, '<u>$1</u>')
    .replace(/~~([^~]+)~~/g, '<s>$1</s>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/`([^`]+)`/g, '<code class="writing-inline-code">$1</code>')
}

function markdownToEditableHtml(text) {
  const raw = (text || '').replace(/\r\n?/g, '\n')
  if (!raw.trim()) return ''
  return raw
    .split('\n')
    .map((line) => {
      const trimmed = line.trim()
      if (!trimmed) return '<div><br></div>'
      if (trimmed === '---') return '<hr>'
      if (trimmed.startsWith('### ')) return `<h4>${inlineMdToHtml(trimmed.slice(4))}</h4>`
      if (trimmed.startsWith('## ')) return `<h3>${inlineMdToHtml(trimmed.slice(3))}</h3>`
      if (trimmed.startsWith('# ')) return `<h2>${inlineMdToHtml(trimmed.slice(2))}</h2>`
      if (trimmed.startsWith('> ')) return `<blockquote>${inlineMdToHtml(trimmed.slice(2))}</blockquote>`
      const leadingRaw = line.match(/^([ \t]*)/)?.[1] ?? ''
      const spaceCount = leadingRaw.replace(/\t/g, '    ').length
      const indentLevel = Math.min(MAX_INDENT, Math.floor(spaceCount / 4))
      const indentAttrs =
        indentLevel > 0
          ? ` data-indent="${indentLevel}" style="margin-left: ${indentLevel * INDENT_STEP_EM}em"`
          : ''
      if (trimmed.startsWith('- [x] ') || trimmed.startsWith('- [X] ')) {
        return buildChecklistItemHtml('complete', inlineMdToHtml(trimmed.slice(6)), indentAttrs)
      }
      if (trimmed.startsWith('- [~] ') || trimmed.startsWith('- [/] ')) {
        return buildChecklistItemHtml('in_progress', inlineMdToHtml(trimmed.slice(6)), indentAttrs)
      }
      if (trimmed.startsWith('- [ ] ')) {
        return buildChecklistItemHtml('todo', inlineMdToHtml(trimmed.slice(6)), indentAttrs)
      }
      if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
        return `<div${indentAttrs}>• ${inlineMdToHtml(trimmed.slice(2))}</div>`
      }
      return `<div${indentAttrs}>${inlineMdToHtml(trimmed)}</div>`
    })
    .join('')
}

function readNotebookImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Could not read that picture.'))
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : ''
      if (!dataUrl) {
        reject(new Error('Empty picture file.'))
        return
      }
      if (file.type === 'image/gif' || file.type === 'image/svg+xml') {
        resolve(dataUrl)
        return
      }
      const img = new Image()
      img.onerror = () => resolve(dataUrl)
      img.onload = () => {
        const maxW = 1100
        const scale = img.width > maxW ? maxW / img.width : 1
        const w = Math.max(1, Math.round(img.width * scale))
        const h = Math.max(1, Math.round(img.height * scale))
        const canvas = document.createElement('canvas')
        canvas.width = w
        canvas.height = h
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          resolve(dataUrl)
          return
        }
        ctx.drawImage(img, 0, 0, w, h)
        const webp = canvas.toDataURL('image/webp', 0.85)
        resolve(webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', 0.85))
      }
      img.src = dataUrl
    }
    reader.readAsDataURL(file)
  })
}

function cropImageDataUrl(src, crop) {
  return new Promise((resolve) => {
    const { top = 0, right = 0, bottom = 0, left = 0 } = crop || {}
    if (top === 0 && right === 0 && bottom === 0 && left === 0) {
      resolve(src)
      return
    }
    const img = new Image()
    img.onerror = () => resolve(src)
    img.onload = () => {
      const sx = Math.round((left / 100) * img.width)
      const sy = Math.round((top / 100) * img.height)
      const sw = Math.max(10, Math.round(((100 - left - right) / 100) * img.width))
      const sh = Math.max(10, Math.round(((100 - top - bottom) / 100) * img.height))
      const canvas = document.createElement('canvas')
      canvas.width = sw
      canvas.height = sh
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        resolve(src)
        return
      }
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh)
      const webp = canvas.toDataURL('image/webp', 0.88)
      resolve(webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', 0.88))
    }
    img.src = src
  })
}

function makeInlineFigureHtml(imgObj) {
  const align = imgObj.align || 'center'
  const w = Math.round(Number(imgObj.width) || 220)
  return `<figure class="nb-inline-fig nb-align-${align}" data-img-id="${imgObj.id}" contenteditable="false" style="width: ${w}px"><img src="${imgObj.src}" alt="Notebook picture" /></figure><div><br></div>`
}

function makeDefaultNotebookDraft(existing = null) {
  if (existing) {
    return {
      mode: 'edit',
      id: existing.id,
      title: existing.title,
      description: existing.description || '',
      category: existing.category || 'Journal',
      categoryId: existing.categoryId || '',
      emblem: normalizeEmblem(existing.emblem),
      tone: existing.tone || 'pink',
      coverImage: existing.coverImage || '',
      coverFrame: existing.coverFrame || 'classic',
      binding: existing.binding || 'spiral',
      paper: existing.paper || 'white',
      pattern: existing.pattern || 'lined',
      customPatternImage: existing.customPatternImage || '',
      customPatternMode: existing.customPatternMode || 'tile',
      customPatternOpacity:
        typeof existing.customPatternOpacity === 'number' ? existing.customPatternOpacity : 0.75,
      pageSize: PAGE_SIZES.some((s) => s.id === existing.pageSize) ? existing.pageSize : 'infinite',
      orientation: existing.orientation === 'landscape' ? 'landscape' : 'portrait',
      ...normalizePageDecor(existing),
      font: existing.font || 'serif',
      fontSize: Number(existing.fontSize) || 17,
      wordGoal: Number(existing.wordGoal) || 0,
    }
  }
  return {
    mode: 'new',
    id: null,
    title: '',
    description: '',
    category: 'Journal',
    categoryId: '',
    emblem: 'none',
    tone: 'pink',
    coverImage: '',
    coverFrame: 'classic',
    binding: 'spiral',
    paper: 'blush',
    pattern: 'lined',
    customPatternImage: '',
    customPatternMode: 'tile',
    customPatternOpacity: 0.75,
    pageSize: 'infinite',
    orientation: 'portrait',
    ...DEFAULT_PAGE_DECOR,
    font: 'serif',
    fontSize: 17,
    wordGoal: 300,
  }
}

export function WritingView({ rememberLastOpen = true, resetTick = 0 }) {
  const [notebooks, setNotebooks] = useState(loadNotebooks)
  const [customCategories, setCustomCategories] = useState(loadWritingCategories)
  const [activeNbId, setActiveNbId] = useState(() =>
    rememberLastOpen ? loadActiveNotebookId() : null,
  )
  const [activeEntryId, setActiveEntryId] = useState(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('All')
  const [sortBy, setSortBy] = useState('updated')
  const [nbDialog, setNbDialog] = useState(null)
  const [catDialog, setCatDialog] = useState(null)
  const [catEmblemGroup, setCatEmblemGroup] = useState('all')
  const [catError, setCatError] = useState('')
  const [emblemGroup, setEmblemGroup] = useState('all')
  const [nbMenu, setNbMenu] = useState(null)
  const [catMenu, setCatMenu] = useState(null)
  const [pageMenu, setPageMenu] = useState(null)
  const [chapterMenu, setChapterMenu] = useState(null)
  const [entrySearch, setEntrySearch] = useState('')
  const [tagFilter, setTagFilter] = useState('All')
  const [previewMode, setPreviewMode] = useState(false)
  const [focusMode, setFocusMode] = useState(false)
  const [showFormatBar, setShowFormatBar] = useState(true)
  const [fullscreen, setFullscreen] = useState(false)
  const [collapsedChapters, setCollapsedChapters] = useState({})
  const [editingChapterId, setEditingChapterId] = useState(null)
  const [chapterTitleDraft, setChapterTitleDraft] = useState('')
  const [promptText, setPromptText] = useState('')
  const [saveNotice, setSaveNotice] = useState('♥ Saved')
  const cbStyle = useCheckboxStyle()
  const writingCheckMode = useWritingCheckMode()
  const [hlMenuOpen, setHlMenuOpen] = useState(false)
  const [bulletMenuOpen, setBulletMenuOpen] = useState(false)
  const [checkMenuOpen, setCheckMenuOpen] = useState(false)
  const [layoutMenuOpen, setLayoutMenuOpen] = useState(false)
  const [decorMenuOpen, setDecorMenuOpen] = useState(false)
  const [bulletStyle, setBulletStyle] = useState('disc')
  const [customFonts, setCustomFonts] = useState([])
  const [fontUploadError, setFontUploadError] = useState('')
  const [patternUploadError, setPatternUploadError] = useState('')
  const [importStatus, setImportStatus] = useState('')
  const [importError, setImportError] = useState('')
  const [selectedImgId, setSelectedImgId] = useState(null)
  const [cropDialog, setCropDialog] = useState(null)
  const editorRef = useRef(null)
  const sheetRef = useRef(null)
  const savedRangeRef = useRef(null)
  const dragStateRef = useRef(null)
  const [hydrated, setHydrated] = useState(false)
  const idbHydrated = useRef(false)
  const fontsHydrated = useRef(false)
  const lastResetTick = useRef(resetTick)

  useEffect(() => {
    let active = true
    Promise.all([
      loadNotebooksData(),
      loadHeavyKey(CUSTOM_FONTS_KEY, null),
    ]).then(async ([savedNotebooks, savedFonts]) => {
      if (!active) return
      if (Array.isArray(savedNotebooks)) setNotebooks(savedNotebooks)
      if (Array.isArray(savedFonts)) {
        await Promise.allSettled(savedFonts.map((font) => registerCustomFontFace(font)))
        if (!active) return
        setCustomFonts(savedFonts)
      }
      idbHydrated.current = true
      fontsHydrated.current = true
      setHydrated(true)
    })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!idbHydrated.current) return
    saveNotebooksData(notebooks)
  }, [notebooks])

  useEffect(() => {
    if (!fontsHydrated.current) return
    idbSet(CUSTOM_FONTS_KEY, customFonts)
  }, [customFonts])

  useEffect(() => {
    if (!hydrated) return
    try {
      if (activeNbId && notebooks.some((nb) => nb.id === activeNbId)) {
        localStorage.setItem(ACTIVE_NB_KEY, activeNbId)
      } else if (
        rememberLastOpen ||
        (activeNbId && !notebooks.some((nb) => nb.id === activeNbId))
      ) {
        localStorage.removeItem(ACTIVE_NB_KEY)
      }
    } catch {
      /* Ignore storage restrictions. */
    }
  }, [activeNbId, notebooks, hydrated, rememberLastOpen])

  useEffect(() => {
    if (resetTick !== lastResetTick.current) {
      lastResetTick.current = resetTick
      if (!rememberLastOpen) {
        setFullscreen(false)
        setActiveNbId(null)
        setActiveEntryId(null)
        setNbMenu(null)
        setCatMenu(null)
        setPageMenu(null)
        setChapterMenu(null)
        setHlMenuOpen(false)
        setBulletMenuOpen(false)
        setCheckMenuOpen(false)
        setLayoutMenuOpen(false)
        setDecorMenuOpen(false)
        setSelectedImgId(null)
      }
    }
  }, [resetTick, rememberLastOpen])

  useEffect(() => {
    const syncCats = () => setCustomCategories(loadWritingCategories())
    window.addEventListener('storage', syncCats)
    return () => window.removeEventListener('storage', syncCats)
  }, [])

  useEffect(() => {
    if (
      !hlMenuOpen &&
      !bulletMenuOpen &&
      !checkMenuOpen &&
      !layoutMenuOpen &&
      !decorMenuOpen
    )
      return undefined
    const close = () => {
      setHlMenuOpen(false)
      setBulletMenuOpen(false)
      setCheckMenuOpen(false)
      setLayoutMenuOpen(false)
      setDecorMenuOpen(false)
    }
    const onKey = (e) => {
      if (e.key === 'Escape') close()
    }
    const onScroll = (e) => {
      if (
        e.target?.closest?.(
          '.nb-layout-pop, .nb-decor-pop, .nb-bullet-pop, .nb-check-pop, .font-picker-menu, .context-menu, .export-menu-pop',
        )
      )
        return
      close()
    }
    window.addEventListener('click', close)
    window.addEventListener('keydown', onKey)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      window.removeEventListener('click', close)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', onScroll, true)
    }
  }, [hlMenuOpen, bulletMenuOpen, checkMenuOpen, layoutMenuOpen, decorMenuOpen])

  useEffect(() => {
    if (!nbDialog && !cropDialog && !catDialog) return undefined
    const onKey = (e) => {
      if (e.key === 'Escape') {
        if (catDialog) {
          setCatDialog(null)
          setCatError('')
          return
        }
        setNbDialog(null)
        setCropDialog(null)
      }
    }
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = ''
      window.removeEventListener('keydown', onKey)
    }
  }, [nbDialog, cropDialog, catDialog])

  const nbContextTrigger = useItemContextTrigger((x, y, nb) => {
    setCatMenu(null)
    setNbMenu({ x, y, openedAt: Date.now(), nb, exportPicker: false, categoryPicker: false })
  })

  const catContextTrigger = useItemContextTrigger((x, y, category) => {
    setNbMenu(null)
    setCatMenu({ x, y, openedAt: Date.now(), category })
  })

  const pageContextTrigger = useItemContextTrigger((x, y, payload) => {
    setChapterMenu(null)
    setPageMenu({ x, y, openedAt: Date.now(), ...payload, chapterPicker: false })
  })

  const chapterContextTrigger = useItemContextTrigger((x, y, payload) => {
    setPageMenu(null)
    setChapterMenu({ x, y, openedAt: Date.now(), ...payload })
  })

  function resolveCustomCategory(nbOrName, catId = '') {
    if (!Array.isArray(customCategories) || customCategories.length === 0) return null
    const idToFind = typeof nbOrName === 'object' ? nbOrName?.categoryId : catId
    if (idToFind) {
      const byId = customCategories.find((c) => c.id === idToFind)
      if (byId) return byId
    }
    const nameStr = typeof nbOrName === 'object' ? nbOrName?.category : nbOrName
    const lower = String(nameStr || '').trim().toLowerCase()
    if (!lower) return null
    return customCategories.find((c) => c.name.toLowerCase() === lower) ?? null
  }

  function renderCategoryBadge(nb, extraClass = '') {
    const custom = resolveCustomCategory(nb)
    if (custom) {
      const icon = normalizeEmblem(custom.icon)
      return (
        <span
          className={`tag study-class-badge nb-cat-badge${extraClass ? ` ${extraClass}` : ''}`}
          data-color={normalizeStudyColor(custom.color)}
        >
          {icon !== 'none' && <PixelEmblem emblem={icon} size={14} />}
          <span>{custom.name}</span>
        </span>
      )
    }
    return (
      <span className={`tag${extraClass ? ` ${extraClass}` : ''}`}>
        {nb?.category || 'Journal'}
      </span>
    )
  }

  function openNewCategoryDialog({ assignToNbDialog = false } = {}) {
    setCatMenu(null)
    setCatError('')
    setCatEmblemGroup('all')
    setCatDialog({
      mode: 'add',
      id: null,
      name: '',
      icon: 'none',
      color: 'pink',
      assignToNbDialog,
    })
  }

  function openEditCategoryDialog(cat) {
    setCatMenu(null)
    setCatError('')
    setCatEmblemGroup('all')
    setCatDialog({
      mode: 'edit',
      id: cat.id,
      name: cat.name || '',
      icon: normalizeEmblem(cat.icon),
      color: normalizeStudyColor(cat.color),
      assignToNbDialog: false,
    })
  }

  function handleSaveCategoryDialog(event) {
    event.preventDefault()
    if (!catDialog) return
    const cleanName = catDialog.name.trim()
    if (!cleanName) {
      setCatError('Please enter a category name.')
      return
    }
    const lower = cleanName.toLowerCase()
    if (lower === 'all' || CATEGORIES.some((c) => c.toLowerCase() === lower)) {
      setCatError(`“${cleanName}” is already a built-in category.`)
      return
    }
    const dup = customCategories.find(
      (c) => c.id !== catDialog.id && c.name.toLowerCase() === lower,
    )
    if (dup) {
      setCatError(`A category named “${dup.name}” already exists.`)
      return
    }

    if (catDialog.mode === 'add') {
      const created = {
        id: `wcat-${uid()}`,
        name: cleanName,
        icon: normalizeEmblem(catDialog.icon),
        color: normalizeStudyColor(catDialog.color),
      }
      const nextCats = saveWritingCategories([...customCategories, created])
      setCustomCategories(nextCats)
      if (catDialog.assignToNbDialog) {
        setNbDialog((prev) =>
          prev ? { ...prev, category: created.name, categoryId: created.id } : prev,
        )
      }
    } else {
      const existing = customCategories.find((c) => c.id === catDialog.id)
      const oldName = existing?.name || ''
      const updated = {
        id: catDialog.id,
        name: cleanName,
        icon: normalizeEmblem(catDialog.icon),
        color: normalizeStudyColor(catDialog.color),
      }
      const nextCats = saveWritingCategories(
        customCategories.map((c) => (c.id === catDialog.id ? updated : c)),
      )
      setCustomCategories(nextCats)
      if (oldName && oldName !== cleanName) {
        setNotebooks((prev) =>
          prev.map((nb) =>
            nb.categoryId === updated.id ||
            (nb.category || '').toLowerCase() === oldName.toLowerCase()
              ? { ...nb, category: cleanName, categoryId: updated.id }
              : nb,
          ),
        )
        setCategoryFilter((prev) =>
          prev.toLowerCase() === oldName.toLowerCase() ? cleanName : prev,
        )
      }
    }
    setCatError('')
    setCatDialog(null)
  }

  function handleDeleteCategory(cat) {
    setCatMenu(null)
    if (!cat) return
    const nextCats = saveWritingCategories(customCategories.filter((c) => c.id !== cat.id))
    setCustomCategories(nextCats)
    setNotebooks((prev) =>
      prev.map((nb) =>
        nb.categoryId === cat.id ||
        (nb.category || '').toLowerCase() === cat.name.toLowerCase()
          ? { ...nb, category: 'Journal', categoryId: '' }
          : nb,
      ),
    )
    setCategoryFilter((prev) =>
      prev.toLowerCase() === cat.name.toLowerCase() ? 'All' : prev,
    )
  }

  function handleMoveNotebookCategory(nbId, nextCategoryName, nextCategoryId = '') {
    setNbMenu(null)
    setNotebooks((prev) =>
      prev.map((nb) =>
        nb.id === nbId
          ? {
              ...nb,
              category: nextCategoryName || 'Journal',
              categoryId: nextCategoryId || '',
              updatedAt: Date.now(),
            }
          : nb,
      ),
    )
  }

  const allNotebookFonts = [...NOTEBOOK_FONTS, ...customFonts]
  const activeNb = notebooks.find((nb) => nb.id === activeNbId) ?? null

  useEffect(() => {
    if (!activeNb) return
    const exists = activeNb.entries.some((e) => e.id === activeEntryId)
    if (!exists) {
      setActiveEntryId(activeNb.entries[0]?.id ?? null)
    }
  }, [activeNb, activeEntryId])

  function openNotebookDialog(existing = null) {
    setFontUploadError('')
    setPatternUploadError('')
    setNbDialog(makeDefaultNotebookDraft(existing))
  }

  function openNotebook(id) {
    const target = notebooks.find((nb) => nb.id === id)
    setActiveNbId(id)
    setActiveEntryId(target?.entries?.[0]?.id ?? null)
    setEntrySearch('')
    setTagFilter('All')
    setPreviewMode(false)
    setFocusMode(false)
    setFullscreen(false)
    setPromptText('')
    setImportStatus('')
    setImportError('')
    setNbMenu(null)
  }

  function handleSaveNotebookDialog(event) {
    event.preventDefault()
    if (!nbDialog) return
    const cleanTitle = nbDialog.title.trim()
    if (!cleanTitle) return

    const matchedCustomCat = resolveCustomCategory(nbDialog.category, nbDialog.categoryId)
    const meta = {
      title: cleanTitle,
      description: nbDialog.description.trim() || 'Custom pastel notebook',
      category: matchedCustomCat ? matchedCustomCat.name : nbDialog.category || 'Journal',
      categoryId: matchedCustomCat ? matchedCustomCat.id : '',
      emblem: nbDialog.emblem,
      tone: nbDialog.tone,
      coverImage: nbDialog.coverImage,
      coverFrame: nbDialog.coverFrame || 'classic',
      binding: nbDialog.binding,
      paper: nbDialog.paper,
      pattern: nbDialog.pattern,
      customPatternImage: nbDialog.customPatternImage || '',
      customPatternMode: CUSTOM_PATTERN_MODES.some((m) => m.id === nbDialog.customPatternMode)
        ? nbDialog.customPatternMode
        : 'tile',
      customPatternOpacity: Math.min(
        1,
        Math.max(0.15, Number(nbDialog.customPatternOpacity) || 0.75),
      ),
      pageSize: PAGE_SIZES.some((s) => s.id === nbDialog.pageSize) ? nbDialog.pageSize : 'infinite',
      orientation: nbDialog.orientation === 'landscape' ? 'landscape' : 'portrait',
      ...normalizePageDecor(nbDialog),
      font: nbDialog.font,
      fontSize: Math.min(24, Math.max(14, Number(nbDialog.fontSize) || 17)),
      wordGoal: Math.max(0, Math.round(Number(nbDialog.wordGoal) || 0)),
      updatedAt: Date.now(),
    }

    if (nbDialog.mode === 'new') {
      const firstEntryId = `entry-${uid()}`
      const created = {
        id: `nb-${uid()}`,
        ...meta,
        entries: [
          {
            id: firstEntryId,
            title: 'Page 1',
            content: '',
            tags: '',
            mood: '',
            pinned: false,
            createdAt: Date.now(),
            updatedAt: Date.now(),
          },
        ],
      }
      setNotebooks((prev) => [created, ...prev])
      setActiveNbId(created.id)
      setActiveEntryId(firstEntryId)
    } else {
      setNotebooks((prev) =>
        prev.map((nb) => (nb.id === nbDialog.id ? { ...nb, ...meta } : nb)),
      )
    }
    setNbDialog(null)
  }

  async function handleUploadCustomPattern(event, target = 'dialog') {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setPatternUploadError('Please pick an image file (PNG, JPG, WebP, GIF, or SVG).')
      return
    }
    setPatternUploadError('')
    try {
      const dataUrl = await readPatternImage(file)
      if (target === 'active') {
        updateActiveNotebook((nb) => ({
          ...nb,
          pattern: 'custom',
          customPatternImage: dataUrl,
          customPatternMode: nb.customPatternMode || 'tile',
          customPatternOpacity:
            typeof nb.customPatternOpacity === 'number' ? nb.customPatternOpacity : 0.75,
        }))
      } else {
        setNbDialog((prev) =>
          prev
            ? {
                ...prev,
                pattern: 'custom',
                customPatternImage: dataUrl,
              }
            : prev,
        )
      }
    } catch (error) {
      setPatternUploadError(error?.message || 'Could not load that background image.')
    }
  }

  async function handleUploadCustomFont(event, target = 'dialog') {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setFontUploadError('')
    try {
      const record = await loadUploadedCustomFont(file)
      setCustomFonts((prev) => [...prev, record])
      if (target === 'active') {
        updateActiveNotebook((nb) => ({ ...nb, font: record.id }))
      } else {
        setNbDialog((prev) => (prev ? { ...prev, font: record.id } : prev))
      }
    } catch (error) {
      setFontUploadError(error?.message || 'Could not load that font file.')
    }
  }

  function handleDeleteCustomFont(fontId) {
    setCustomFonts((prev) => prev.filter((item) => item.id !== fontId))
    setNotebooks((prev) =>
      prev.map((nb) => (nb.font === fontId ? { ...nb, font: 'serif' } : nb)),
    )
    setNbDialog((prev) => (prev && prev.font === fontId ? { ...prev, font: 'serif' } : prev))
  }

  async function handleImportWritingFiles(event, { createNotebook = false } = {}) {
    const files = [...(event.target.files || [])]
    event.target.value = ''
    if (files.length === 0) return
    setImportError('')
    setImportStatus('Importing file…')

    try {
      const parsedPages = []
      for (const file of files) {
        const parsed = await importWritingFile(file)
        parsedPages.push({
          id: `entry-${uid()}`,
          title: parsed.title,
          content: parsed.content,
          richHtml: parsed.richHtml,
          tags: '',
          mood: '',
          pinned: false,
          chapterId: !createNotebook ? getActiveEntryObj()?.chapterId || '' : '',
          createdAt: Date.now(),
          updatedAt: Date.now(),
        })
      }

      if (createNotebook || !activeNb) {
        const nbTitle =
          parsedPages.length === 1
            ? parsedPages[0].title
            : `Imported Notes (${parsedPages.length})`
        const created = {
          id: `nb-${uid()}`,
          ...makeDefaultNotebookDraft(),
          title: nbTitle,
          description: `Imported from ${files.map((f) => f.name).join(', ')}`,
          updatedAt: Date.now(),
          entries: parsedPages,
        }
        delete created.mode
        setNotebooks((prev) => [created, ...prev])
        setActiveNbId(created.id)
        setActiveEntryId(parsedPages[0].id)
        setPreviewMode(false)
      } else {
        updateActiveNotebook((nb) => ({
          ...nb,
          entries: [...parsedPages, ...nb.entries],
        }))
        setActiveEntryId(parsedPages[0].id)
        setPreviewMode(false)
      }

      setImportStatus(
        parsedPages.length === 1
          ? `Imported “${parsedPages[0].title}”`
          : `Imported ${parsedPages.length} files`,
      )
      setTimeout(() => setImportStatus(''), 3200)
    } catch (error) {
      setImportStatus('')
      setImportError(error?.message || 'Could not import that file.')
    }
  }

  function closeActiveNotebook() {
    setFullscreen(false)
    setActiveNbId(null)
    setActiveEntryId(null)
    try {
      localStorage.removeItem(ACTIVE_NB_KEY)
    } catch {
      /* Ignore storage restrictions. */
    }
  }

  function handleDeleteNotebook(nbId) {
    setNbMenu(null)
    setNotebooks((prev) => prev.filter((nb) => nb.id !== nbId))
    if (activeNbId === nbId) {
      closeActiveNotebook()
    }
  }

  function handleDuplicateNotebook(nb) {
    setNbMenu(null)
    const copy = {
      ...nb,
      id: `nb-${uid()}`,
      title: `${nb.title} (Copy)`,
      updatedAt: Date.now(),
      entries: nb.entries.map((entry) => ({ ...entry, id: `entry-${uid()}` })),
    }
    setNotebooks((prev) => [copy, ...prev])
  }

  function exportMarkdownFile(filename, content) {
    exportFileToDevice(content, filename, {
      mimeType: 'text/markdown;charset=utf-8',
      dialogTitle: `Save or share ${filename}`,
    }).catch(() => {
      /* Ignore share cancellation errors. */
    })
  }

  function handleExportNotebook(nb) {
    setNbMenu(null)
    const slug = nb.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'notebook'
    const chaptersList = Array.isArray(nb.chapters) ? nb.chapters : []
    const formatEntry = (entry) => [
      `---`,
      `### ${entry.title || 'Untitled Page'}`,
      entry.mood || entry.tags
        ? `_${[entry.mood, entry.tags].filter(Boolean).join(' · ')}_`
        : '',
      '',
      richHtmlToMarkdown(entry.richHtml, entry.content || ''),
      '',
    ]

    let sections = []
    if (chaptersList.length > 0) {
      const assignedIds = new Set()
      chaptersList.forEach((ch) => {
        const chEntries = (nb.entries ?? []).filter((e) => e.chapterId === ch.id)
        chEntries.forEach((e) => assignedIds.add(e.id))
        sections.push(`## ${ch.title}`, '')
        sections.push(...chEntries.flatMap(formatEntry))
      })
      const loose = (nb.entries ?? []).filter((e) => !assignedIds.has(e.id))
      if (loose.length > 0) {
        sections.push('## Loose Pages', '')
        sections.push(...loose.flatMap(formatEntry))
      }
    } else {
      sections = (nb.entries ?? []).flatMap(formatEntry)
    }

    const body = [
      `# ${nb.title}`,
      nb.description ? `_${nb.description}_` : '',
      '',
      ...sections,
    ].join('\n')
    exportMarkdownFile(`${slug}.md`, body)
  }

  async function handleExportNotebookFormat(nb, format) {
    setNbMenu(null)
    if (format === 'md') {
      handleExportNotebook(nb)
      return
    }
    await exportDocument(notebookToExportDoc(nb), format, nb.title)
  }

  async function handleExportPageFormat(nb, entry, format) {
    if (format === 'md') {
      const metaLine =
        entry.mood || entry.tags
          ? `_${[entry.mood, entry.tags].filter(Boolean).join(' · ')}_\n\n`
          : ''
      exportMarkdownFile(
        `${(entry.title || 'page').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.md`,
        `# ${entry.title || 'Untitled'}\n\n${metaLine}${richHtmlToMarkdown(entry.richHtml, entry.content || '')}`,
      )
      return
    }
    await exportDocument(singlePageToExportDoc(nb, entry), format, entry.title || nb?.title || 'page')
  }

  function updateActiveNotebook(updater) {
    if (!activeNb) return
    setSaveNotice('Saving…')
    setNotebooks((prev) =>
      prev.map((nb) =>
        nb.id === activeNb.id ? { ...updater(nb), updatedAt: Date.now() } : nb,
      ),
    )
    setTimeout(() => setSaveNotice('♥ Saved'), 220)
  }

  function addEntry(chapterId = '') {
    if (!activeNb) return
    const nextNum = activeNb.entries.length + 1
    const created = {
      id: `entry-${uid()}`,
      title: `Page ${nextNum}`,
      content: '',
      tags: '',
      mood: '',
      pinned: false,
      chapterId: typeof chapterId === 'string' ? chapterId : '',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }
    updateActiveNotebook((nb) => ({
      ...nb,
      entries: [created, ...nb.entries],
    }))
    setActiveEntryId(created.id)
    setPreviewMode(false)
  }

  function openPageContextMenu(event, entry) {
    event.preventDefault()
    event.stopPropagation()
    const x = Math.min(event.clientX, Math.max(8, window.innerWidth - 200))
    const y = Math.min(event.clientY, Math.max(8, window.innerHeight - 220))
    setPageMenu({ x, y, entry, chapterPicker: false })
  }

  function addNotebookChapter(assignEntryId = null) {
    if (!activeNb) return
    const existing = Array.isArray(activeNb.chapters) ? activeNb.chapters : []
    const newCh = {
      id: `ch-${uid()}`,
      title: `Chapter ${existing.length + 1}`,
    }
    updateActiveNotebook((nb) => ({
      ...nb,
      chapters: [...(Array.isArray(nb.chapters) ? nb.chapters : []), newCh],
      entries: assignEntryId
        ? (nb.entries ?? []).map((e) => (e.id === assignEntryId ? { ...e, chapterId: newCh.id } : e))
        : nb.entries,
    }))
    setEditingChapterId(newCh.id)
    setChapterTitleDraft(newCh.title)
  }

  function saveNotebookChapterTitle(chId) {
    const clean = chapterTitleDraft.trim()
    if (clean) {
      updateActiveNotebook((nb) => ({
        ...nb,
        chapters: (Array.isArray(nb.chapters) ? nb.chapters : []).map((ch) =>
          ch.id === chId ? { ...ch, title: clean } : ch,
        ),
      }))
    }
    setEditingChapterId(null)
  }

  function moveNotebookChapter(chId, offset) {
    if (!activeNb) return
    const list = Array.isArray(activeNb.chapters) ? activeNb.chapters : []
    const idx = list.findIndex((c) => c.id === chId)
    const swap = idx + offset
    if (idx < 0 || swap < 0 || swap >= list.length) return
    updateActiveNotebook((nb) => {
      const next = [...(Array.isArray(nb.chapters) ? nb.chapters : [])]
      ;[next[idx], next[swap]] = [next[swap], next[idx]]
      return { ...nb, chapters: next }
    })
  }

  function deleteNotebookChapter(chId) {
    if (!activeNb) return
    updateActiveNotebook((nb) => ({
      ...nb,
      chapters: (Array.isArray(nb.chapters) ? nb.chapters : []).filter((ch) => ch.id !== chId),
      entries: (nb.entries ?? []).map((entry) =>
        entry.chapterId === chId ? { ...entry, chapterId: '' } : entry,
      ),
    }))
    if (editingChapterId === chId) setEditingChapterId(null)
  }

  function updateEntry(entryId, patch) {
    const normalizedPatch =
      'mood' in patch ? { ...patch, mood: normalizeWritingMood(patch.mood) } : patch
    updateActiveNotebook((nb) => ({
      ...nb,
      entries: nb.entries.map((entry) =>
        entry.id === entryId ? { ...entry, ...normalizedPatch, updatedAt: Date.now() } : entry,
      ),
    }))
  }

  function duplicateEntry(entry) {
    const copy = {
      ...entry,
      id: `entry-${uid()}`,
      title: `${entry.title || 'Untitled'} (Copy)`,
      pinned: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }
    updateActiveNotebook((nb) => ({
      ...nb,
      entries: [copy, ...nb.entries],
    }))
    setActiveEntryId(copy.id)
  }

  function deleteEntry(entryId) {
    if (!activeNb) return
    const remaining = activeNb.entries.filter((e) => e.id !== entryId)
    updateActiveNotebook((nb) => ({ ...nb, entries: remaining }))
    if (activeEntryId === entryId) {
      setActiveEntryId(remaining[0]?.id ?? null)
    }
  }

  function moveEntry(entryId, offset) {
    if (!activeNb) return
    const idx = activeNb.entries.findIndex((e) => e.id === entryId)
    const swap = idx + offset
    if (idx < 0 || swap < 0 || swap >= activeNb.entries.length) return
    updateActiveNotebook((nb) => {
      const next = [...nb.entries]
      ;[next[idx], next[swap]] = [next[swap], next[idx]]
      return { ...nb, entries: next }
    })
  }

  function getActiveEntryObj() {
    return activeNb?.entries.find((e) => e.id === activeEntryId) ?? null
  }

  // Sync rich editor HTML when switching page or toggling Preview -> Write
  useEffect(() => {
    if (previewMode) return
    const el = editorRef.current
    const entry = activeNb?.entries.find((e) => e.id === activeEntryId)
    if (!el || !entry) return
    const rawHtml =
      typeof entry.richHtml === 'string' ? entry.richHtml : markdownToEditableHtml(entry.content)
    const nextHtml = upgradeLegacyChecklistsInHtml(rawHtml)
    if (el.innerHTML !== nextHtml) {
      el.innerHTML = nextHtml
    }
    setSelectedImgId(null)
  }, [activeNbId, activeEntryId, previewMode])

  // Highlight selected anchored figure inside the rich editor
  useEffect(() => {
    const el = editorRef.current
    if (!el) return
    el.querySelectorAll('.nb-inline-fig').forEach((fig) => {
      fig.classList.toggle('selected', fig.getAttribute('data-img-id') === selectedImgId)
    })
  }, [selectedImgId, previewMode])

  function saveCurrentSelection() {
    const sel = window.getSelection()
    if (!sel || !sel.rangeCount || !editorRef.current) return
    const range = sel.getRangeAt(0)
    if (editorRef.current.contains(range.commonAncestorContainer)) {
      savedRangeRef.current = range.cloneRange()
    }
  }

  function restoreEditorSelection() {
    const el = editorRef.current
    if (!el) return false
    el.focus()
    const sel = window.getSelection()
    if (!sel) return true
    if (
      sel.rangeCount > 0 &&
      el.contains(sel.getRangeAt(0).commonAncestorContainer)
    ) {
      return true
    }
    if (savedRangeRef.current && el.contains(savedRangeRef.current.commonAncestorContainer)) {
      sel.removeAllRanges()
      sel.addRange(savedRangeRef.current)
      return true
    }
    const range = document.createRange()
    range.selectNodeContents(el)
    range.collapse(false)
    sel.removeAllRanges()
    sel.addRange(range)
    return true
  }

  function syncEditorToEntry() {
    const el = editorRef.current
    const entry = getActiveEntryObj()
    if (!el || !entry) return
    // Keep interactive checklist DOM healthy if the user selects across items or pastes
    el.querySelectorAll('.nb-check-item').forEach((item) => {
      const box = getChecklistBox(item)
      if (!box) {
        item.classList.remove('nb-check-item')
        item.removeAttribute('data-check')
      } else if (item.firstChild !== box) {
        item.insertBefore(box, item.firstChild)
      }
    })
    el.querySelectorAll('.nb-check-box').forEach((box) => {
      if (!box.parentElement || !box.parentElement.classList.contains('nb-check-item')) {
        box.remove()
      }
    })
    const richHtml = el.innerHTML
    const plain = (el.innerText || '').replace(/\u00a0/g, ' ')
    // Also clean up any anchored image records that were deleted via Backspace
    const existingImages = Array.isArray(entry.images) ? entry.images : []
    const anchoredIdsInDom = new Set(
      [...el.querySelectorAll('.nb-inline-fig')].map((n) => n.getAttribute('data-img-id')),
    )
    const prunedImages = existingImages.filter(
      (img) => img.mode !== 'anchored' || anchoredIdsInDom.has(img.id),
    )
    updateEntry(entry.id, {
      content: plain,
      richHtml,
      images: prunedImages,
    })
  }

  function applyFormatCmd(cmd, value = null) {
    if (previewMode) return
    restoreEditorSelection()
    document.execCommand(cmd, false, value)
    saveCurrentSelection()
    syncEditorToEntry()
  }

  function eraseNotebookHighlight() {
    if (previewMode) return
    restoreEditorSelection()
    document.execCommand('hiliteColor', false, 'transparent')
    const sel = window.getSelection()
    if (sel && sel.rangeCount > 0 && editorRef.current) {
      const range = sel.getRangeAt(0)
      let container = range.commonAncestorContainer
      if (container.nodeType === 3) container = container.parentElement
      const unwrapBg = (node) => {
        if (!node || node === editorRef.current) return
        if (node.tagName === 'MARK' || (node.style && node.style.backgroundColor)) {
          node.style.backgroundColor = ''
          if (node.tagName === 'MARK') {
            const parent = node.parentNode
            while (node.firstChild) parent.insertBefore(node.firstChild, node)
            parent.removeChild(node)
          }
        }
      }
      if (container && editorRef.current.contains(container)) {
        unwrapBg(container)
        container.querySelectorAll?.('mark, span[style*="background"]').forEach((child) => {
          if (sel.containsNode(child, true)) unwrapBg(child)
        })
      }
    }
    saveCurrentSelection()
    syncEditorToEntry()
    setHlMenuOpen(false)
  }

  function getLineBeforeCaret() {
    const sel = window.getSelection()
    if (!sel || !sel.rangeCount || !editorRef.current) return ''
    const range = sel.getRangeAt(0)
    if (!editorRef.current.contains(range.startContainer)) return ''
    const pre = range.cloneRange()
    pre.selectNodeContents(editorRef.current)
    pre.setEnd(range.startContainer, range.startOffset)
    const text = pre.toString().replace(/\u00a0/g, ' ')
    const lines = text.split('\n')
    return lines[lines.length - 1] ?? ''
  }

  function replaceLeadingMarkerInBlock(block, newPrefix, sel) {
    const hadRange = sel && sel.rangeCount > 0 ? sel.getRangeAt(0) : null
    const wasCollapsed = hadRange ? hadRange.collapsed : true
    const savedStartContainer = hadRange?.startContainer ?? null
    const savedStartOffset = hadRange?.startOffset ?? 0

    const firstText = findFirstTextNode(block)
    if (!firstText) {
      if (!newPrefix) {
        block.innerHTML = '<br>'
        if (sel) {
          const r = document.createRange()
          r.setStart(block, 0)
          r.collapse(true)
          sel.removeAllRanges()
          sel.addRange(r)
        }
        return
      }
      block.innerHTML = ''
      const tn = document.createTextNode(newPrefix)
      block.appendChild(tn)
      if (sel) {
        const r = document.createRange()
        r.setStart(tn, tn.length)
        r.collapse(true)
        sel.removeAllRanges()
        sel.addRange(r)
      }
      return
    }

    const raw = firstText.nodeValue || ''
    const markerMatch = raw.match(ANY_LIST_MARKER_RE) || raw.match(NUMBERED_PREFIX_RE)
    const oldLen = markerMatch ? markerMatch[0].length : 0
    const nextText = `${newPrefix}${raw.slice(oldLen)}`
    const delta = newPrefix.length - oldLen
    firstText.nodeValue = nextText

    if (!blockHasVisibleContent(block)) {
      block.innerHTML = '<br>'
      if (sel && wasCollapsed) {
        const r = document.createRange()
        r.setStart(block, 0)
        r.collapse(true)
        sel.removeAllRanges()
        sel.addRange(r)
      }
      return
    }

    if (sel && wasCollapsed && savedStartContainer === firstText) {
      const nextOffset = Math.max(
        newPrefix.length,
        Math.min(nextText.length, savedStartOffset + delta),
      )
      const r = document.createRange()
      r.setStart(firstText, nextOffset)
      r.collapse(true)
      sel.removeAllRanges()
      sel.addRange(r)
    } else if (sel && wasCollapsed && savedStartContainer === block) {
      const r = document.createRange()
      r.setStart(firstText, Math.min(newPrefix.length, firstText.length))
      r.collapse(true)
      sel.removeAllRanges()
      sel.addRange(r)
    }
  }

  function unwrapChecklistBlock(block, sel = null) {
    if (!isChecklistBlock(block)) return
    const hadRange = sel && sel.rangeCount > 0 ? sel.getRangeAt(0) : null
    const wasCollapsed = hadRange ? hadRange.collapsed : true
    const savedContainer = hadRange?.startContainer ?? null
    const savedOffset = hadRange?.startOffset ?? 0

    const box = getChecklistBox(block)
    if (box) box.remove()
    block.classList.remove('nb-check-item')
    block.removeAttribute('data-check')
    ensureEmptyBlockPlaceholder(block)

    if (sel && wasCollapsed) {
      const r = document.createRange()
      if (savedContainer && savedContainer !== block && block.contains(savedContainer)) {
        r.setStart(savedContainer, Math.min(savedOffset, savedContainer.length ?? savedContainer.childNodes.length))
      } else if (savedContainer === block) {
        const nextOff = Math.max(0, Math.min(savedOffset - 1, block.childNodes.length))
        r.setStart(block, nextOff)
      } else {
        const firstText = findFirstTextNode(block)
        if (firstText) r.setStart(firstText, 0)
        else r.setStart(block, 0)
      }
      r.collapse(true)
      sel.removeAllRanges()
      sel.addRange(r)
    }
  }

  function convertBlockToChecklist(block, state = 'todo', sel = null) {
    if (!block || block.nodeType !== 1) return
    if (isChecklistBlock(block)) {
      setChecklistBlockState(block, state, writingCheckMode)
      return
    }
    const hadRange = sel && sel.rangeCount > 0 ? sel.getRangeAt(0) : null
    const wasCollapsed = hadRange ? hadRange.collapsed : true
    const savedContainer = hadRange?.startContainer ?? null
    const savedOffset = hadRange?.startOffset ?? 0

    // Strip any leading bullet, numbered, or legacy checkbox text marker
    let removedLen = 0
    const firstText = findFirstTextNode(block)
    if (firstText && firstText.nodeValue) {
      const raw = firstText.nodeValue
      const markerMatch = raw.match(ANY_LIST_MARKER_RE) || raw.match(NUMBERED_PREFIX_RE)
      if (markerMatch) {
        removedLen = markerMatch[0].length
        firstText.nodeValue = raw.slice(removedLen)
      }
    }

    const clean = normalizeCheckboxState(state)
    block.classList.add('nb-check-item')
    block.setAttribute('data-check', clean)
    const box = createChecklistBoxElement(clean, writingCheckMode)
    block.insertBefore(box, block.firstChild)
    ensureEmptyBlockPlaceholder(block)

    if (sel && wasCollapsed) {
      const r = document.createRange()
      if (
        savedContainer &&
        savedContainer === firstText &&
        block.contains(firstText) &&
        firstText.nodeValue.length > 0
      ) {
        r.setStart(firstText, Math.max(0, Math.min(firstText.nodeValue.length, savedOffset - removedLen)))
      } else if (savedContainer && savedContainer !== block && block.contains(savedContainer)) {
        r.setStart(
          savedContainer,
          Math.min(savedOffset, savedContainer.length ?? savedContainer.childNodes.length),
        )
      } else {
        const nextText = findFirstTextNode(block)
        if (nextText) r.setStart(nextText, 0)
        else r.setStart(block, 1)
      }
      r.collapse(true)
      sel.removeAllRanges()
      sel.addRange(r)
    }
  }

  function applyBulletStyle(styleId = bulletStyle, { toggle = false } = {}) {
    if (previewMode) return
    const chosen = BULLET_STYLES.find((item) => item.id === styleId) ?? BULLET_STYLES[0]
    setBulletStyle(chosen.id)
    setBulletMenuOpen(false)
    setCheckMenuOpen(false)
    restoreEditorSelection()
    const editor = editorRef.current
    const sel = window.getSelection()
    if (!editor || !sel || sel.rangeCount === 0) return

    const blocks = getSelectedParagraphBlocks(editor, sel)
    if (blocks.length === 0) return

    const targetPrefix = `${chosen.symbol} `
    const allHaveSame =
      toggle &&
      blocks.every((block) => {
        if (isChecklistBlock(block)) return false
        const firstText = findFirstTextNode(block)
        const val = (firstText?.nodeValue || '').replace(/\u00a0/g, ' ')
        return val.startsWith(targetPrefix)
      })

    blocks.forEach((block) => {
      if (isChecklistBlock(block)) {
        unwrapChecklistBlock(block, blocks.length === 1 ? sel : null)
      }
      replaceLeadingMarkerInBlock(block, allHaveSame ? '' : targetPrefix, blocks.length === 1 ? sel : null)
    })

    saveCurrentSelection()
    syncEditorToEntry()
  }

  function insertChecklistItem() {
    if (previewMode) return
    setBulletMenuOpen(false)
    setCheckMenuOpen(false)
    restoreEditorSelection()
    const editor = editorRef.current
    const sel = window.getSelection()
    if (!editor || !sel || sel.rangeCount === 0) return

    const blocks = getSelectedParagraphBlocks(editor, sel)
    if (blocks.length === 0) return

    const allChecklist = blocks.every((block) => isChecklistBlock(block))

    blocks.forEach((block) => {
      if (allChecklist) {
        unwrapChecklistBlock(block, blocks.length === 1 ? sel : null)
      } else {
        convertBlockToChecklist(block, 'todo', blocks.length === 1 ? sel : null)
      }
    })

    saveCurrentSelection()
    syncEditorToEntry()
  }

  function insertNumberedItem() {
    if (previewMode) return
    setBulletMenuOpen(false)
    setCheckMenuOpen(false)
    restoreEditorSelection()
    const editor = editorRef.current
    const sel = window.getSelection()
    if (!editor || !sel || sel.rangeCount === 0) return

    const blocks = getSelectedParagraphBlocks(editor, sel)
    if (blocks.length === 0) return

    const allNumbered = blocks.every((block) => {
      if (isChecklistBlock(block)) return false
      const firstText = findFirstTextNode(block)
      return NUMBERED_PREFIX_RE.test(firstText?.nodeValue || '')
    })

    let startNum = 1
    if (!allNumbered) {
      const prevEl = blocks[0].previousElementSibling
      if (prevEl) {
        const prevMatch = (prevEl.textContent || '').replace(/\u00a0/g, ' ').trim().match(/^(\d+)\.\s/)
        if (prevMatch) startNum = Number(prevMatch[1]) + 1
      }
    }

    blocks.forEach((block, idx) => {
      if (isChecklistBlock(block)) {
        unwrapChecklistBlock(block, blocks.length === 1 ? sel : null)
      }
      const prefix = allNumbered ? '' : `${startNum + idx}. `
      replaceLeadingMarkerInBlock(block, prefix, blocks.length === 1 ? sel : null)
    })

    saveCurrentSelection()
    syncEditorToEntry()
  }

  function adjustParagraphIndent(delta) {
    if (previewMode) return
    restoreEditorSelection()
    const editor = editorRef.current
    const sel = window.getSelection()
    if (!editor || !sel || sel.rangeCount === 0) return

    const blocks = getSelectedParagraphBlocks(editor, sel)
    if (blocks.length === 0) return

    let changed = false
    blocks.forEach((block) => {
      const current = getBlockIndent(block)
      const next = Math.max(0, Math.min(MAX_INDENT, current + delta))
      if (next !== current) {
        setBlockIndent(block, next)
        changed = true
      } else if (delta < 0 && current === 0) {
        // Gracefully outdent legacy leading space indents if present
        const firstText = findFirstTextNode(block)
        if (firstText && firstText.nodeValue) {
          const spaceMatch = firstText.nodeValue.match(/^([\u00a0 ]{1,4})/)
          if (spaceMatch) {
            const removeLen = spaceMatch[1].length
            const hadRange = sel.rangeCount > 0 ? sel.getRangeAt(0) : null
            const wasCollapsed = hadRange?.collapsed
            const savedNode = hadRange?.startContainer
            const savedOff = hadRange?.startOffset ?? 0
            firstText.nodeValue = firstText.nodeValue.slice(removeLen)
            if (!blockHasVisibleContent(block)) {
              block.innerHTML = '<br>'
              if (blocks.length === 1 && wasCollapsed) {
                const r = document.createRange()
                r.setStart(block, 0)
                r.collapse(true)
                sel.removeAllRanges()
                sel.addRange(r)
              }
            } else if (blocks.length === 1 && wasCollapsed && savedNode === firstText) {
              const r = document.createRange()
              r.setStart(firstText, Math.max(0, savedOff - removeLen))
              r.collapse(true)
              sel.removeAllRanges()
              sel.addRange(r)
            }
            changed = true
          }
        }
      }
    })

    if (changed) {
      saveCurrentSelection()
      syncEditorToEntry()
    }
  }

  function splitBlockOnEnter(block, range, sel, nextPrefix = '') {
    if (!range.collapsed) {
      range.deleteContents()
    }

    const tailRange = document.createRange()
    tailRange.setStart(range.startContainer, range.startOffset)
    tailRange.setEnd(block, block.childNodes.length)
    const tailFrag = tailRange.extractContents()

    // Prune empty formatting wrappers left behind by extractContents at tag boundaries
    ;[...tailFrag.querySelectorAll('*')].forEach((el) => {
      if (
        el.tagName !== 'BR' &&
        el.tagName !== 'IMG' &&
        el.tagName !== 'HR' &&
        !el.classList.contains('nb-inline-fig') &&
        (el.textContent || '').length === 0 &&
        !el.querySelector('img, figure, hr, br')
      ) {
        el.remove()
      }
    })

    const hasTailContent =
      (tailFrag.textContent || '').length > 0 || Boolean(tailFrag.querySelector('img, figure, hr'))

    const newTag = block.tagName === 'BLOCKQUOTE' ? 'blockquote' : 'div'
    const newBlock = document.createElement(newTag)
    setBlockIndent(newBlock, getBlockIndent(block))

    if (nextPrefix) {
      const prefixNode = document.createTextNode(nextPrefix)
      newBlock.appendChild(prefixNode)
      if (hasTailContent) {
        newBlock.appendChild(tailFrag)
      }
      ensureEmptyBlockPlaceholder(block)
      block.parentNode.insertBefore(newBlock, block.nextSibling)
      const r = document.createRange()
      r.setStart(prefixNode, prefixNode.length)
      r.collapse(true)
      sel.removeAllRanges()
      sel.addRange(r)
    } else if (hasTailContent) {
      newBlock.appendChild(tailFrag)
      ensureEmptyBlockPlaceholder(block)
      block.parentNode.insertBefore(newBlock, block.nextSibling)
      const firstText = findFirstTextNode(newBlock)
      const r = document.createRange()
      if (firstText) r.setStart(firstText, 0)
      else r.setStart(newBlock, 0)
      r.collapse(true)
      sel.removeAllRanges()
      sel.addRange(r)
    } else {
      newBlock.innerHTML = '<br>'
      ensureEmptyBlockPlaceholder(block)
      block.parentNode.insertBefore(newBlock, block.nextSibling)
      const r = document.createRange()
      r.setStart(newBlock, 0)
      r.collapse(true)
      sel.removeAllRanges()
      sel.addRange(r)
    }

    saveCurrentSelection()
    syncEditorToEntry()
  }

  function insertHeadingBlock() {
    if (previewMode) return
    restoreEditorSelection()
    document.execCommand('formatBlock', false, 'h3')
    saveCurrentSelection()
    syncEditorToEntry()
  }

  function insertQuoteBlock() {
    if (previewMode) return
    restoreEditorSelection()
    document.execCommand('formatBlock', false, 'blockquote')
    saveCurrentSelection()
    syncEditorToEntry()
  }

  function insertDividerBlock() {
    if (previewMode) return
    restoreEditorSelection()
    document.execCommand('insertHorizontalRule')
    saveCurrentSelection()
    syncEditorToEntry()
  }

  function splitChecklistOnEnter(block, range, sel) {
    if (!range.collapsed) {
      range.deleteContents()
    }

    // Never extract the leading .nb-check-box span into the new block
    const box = getChecklistBox(block)
    let startNode = range.startContainer
    let startOff = range.startOffset
    if (box && (startNode === box || box.contains(startNode))) {
      startNode = block
      startOff = 1
    } else if (box && startNode === block && startOff === 0) {
      startOff = 1
    }

    const tailRange = document.createRange()
    tailRange.setStart(startNode, startOff)
    tailRange.setEnd(block, block.childNodes.length)
    const tailFrag = tailRange.extractContents()

    ;[...tailFrag.querySelectorAll('*')].forEach((el) => {
      if (
        el.tagName !== 'BR' &&
        el.tagName !== 'IMG' &&
        el.tagName !== 'HR' &&
        !el.classList.contains('nb-inline-fig') &&
        (el.textContent || '').length === 0 &&
        !el.querySelector('img, figure, hr, br')
      ) {
        el.remove()
      }
    })

    const hasTailContent =
      (tailFrag.textContent || '').length > 0 || Boolean(tailFrag.querySelector('img, figure, hr'))

    const newBlock = document.createElement('div')
    newBlock.className = 'nb-check-item'
    newBlock.setAttribute('data-check', 'todo')
    setBlockIndent(newBlock, getBlockIndent(block))
    newBlock.appendChild(createChecklistBoxElement('todo', writingCheckMode))
    if (hasTailContent) {
      newBlock.appendChild(tailFrag)
    } else {
      newBlock.appendChild(document.createElement('br'))
    }

    ensureEmptyBlockPlaceholder(block)
    block.parentNode.insertBefore(newBlock, block.nextSibling)
    placeCaretAtStartOfBlockText(newBlock, sel)
    saveCurrentSelection()
    syncEditorToEntry()
  }

  function handleEditorKeyDown(event) {
    if (event.key === 'Tab') {
      event.preventDefault()
      adjustParagraphIndent(event.shiftKey ? -1 : 1)
      return
    }

    // Prevent typing before the .nb-check-box span if the caret landed at offset 0
    if (
      event.key.length === 1 &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey
    ) {
      const sel = window.getSelection()
      const editor = editorRef.current
      if (sel && sel.rangeCount > 0 && editor) {
        const range = sel.getRangeAt(0)
        if (range.collapsed && editor.contains(range.startContainer)) {
          const block = findEnclosingBlock(editor, range.startContainer)
          if (block && isChecklistBlock(block)) {
            const box = getChecklistBox(block)
            if (
              box &&
              ((range.startContainer === block && range.startOffset === 0) ||
                range.startContainer === box ||
                box.contains(range.startContainer))
            ) {
              placeCaretAtStartOfBlockText(block, sel)
            }
          }
        }
      }
    }

    if (event.key === 'Backspace' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const sel = window.getSelection()
      const editor = editorRef.current
      if (sel && sel.rangeCount > 0 && editor) {
        const range = sel.getRangeAt(0)
        if (range.collapsed && editor.contains(range.startContainer)) {
          const block = findEnclosingBlock(editor, range.startContainer)
          if (block && getBlockIndent(block) > 0 && isCaretAtStartOfBlock(block, range)) {
            event.preventDefault()
            setBlockIndent(block, getBlockIndent(block) - 1)
            saveCurrentSelection()
            syncEditorToEntry()
            return
          }
          if (
            block &&
            isChecklistBlock(block) &&
            (isCaretAtStartOfBlock(block, range) || !blockHasVisibleContent(block))
          ) {
            event.preventDefault()
            unwrapChecklistBlock(block, sel)
            saveCurrentSelection()
            syncEditorToEntry()
            return
          }
        }
      }
    }

    if (event.key === 'Enter' && !event.shiftKey) {
      const sel = window.getSelection()
      const editor = editorRef.current
      if (!sel || sel.rangeCount === 0 || !editor) return
      let range = sel.getRangeAt(0)
      if (!editor.contains(range.startContainer)) return

      let block = findEnclosingBlock(editor, range.startContainer)

      if (block && isChecklistBlock(block)) {
        event.preventDefault()
        const bodyText = (block.textContent || '').replace(/\u00a0/g, ' ')
        if (!bodyText.trim() && !block.querySelector('img, figure, hr')) {
          // Exit checklist on Enter when the item is empty (keeps active indent)
          unwrapChecklistBlock(block, sel)
          block.innerHTML = '<br>'
          const r = document.createRange()
          r.setStart(block, 0)
          r.collapse(true)
          sel.removeAllRanges()
          sel.addRange(r)
          saveCurrentSelection()
          syncEditorToEntry()
          return
        }
        splitChecklistOnEnter(block, range, sel)
        return
      }

      const linePreview = block
        ? (block.textContent || '').replace(/\u00a0/g, ' ')
        : getLineBeforeCaret()

      const markerMatch = linePreview.match(ANY_LIST_MARKER_RE)
      const numMatch = !markerMatch ? linePreview.match(NUMBERED_PREFIX_RE) : null
      const indent = block ? getBlockIndent(block) : 0

      if (!markerMatch && !numMatch && indent === 0) {
        return
      }

      event.preventDefault()
      if (!block) {
        block = ensureBlockAtPoint(editor, range.startContainer, range.startOffset, sel)
        if (!block || sel.rangeCount === 0) return
        range = sel.getRangeAt(0)
      }

      if (markerMatch) {
        const fullText = (block.textContent || '').replace(/\u00a0/g, ' ')
        const rest = fullText.slice(markerMatch[0].length)
        if (!rest.trim()) {
          // Exit bullet/checklist on Enter when the list item is empty (keeps active indent)
          block.innerHTML = '<br>'
          const r = document.createRange()
          r.setStart(block, 0)
          r.collapse(true)
          sel.removeAllRanges()
          sel.addRange(r)
          saveCurrentSelection()
          syncEditorToEntry()
          return
        }
        if (range.collapsed && caretOffsetInBlock(block, range) < markerMatch[0].length) {
          const emptyBefore = document.createElement('div')
          emptyBefore.innerHTML = '<br>'
          setBlockIndent(emptyBefore, getBlockIndent(block))
          block.parentNode.insertBefore(emptyBefore, block)
          saveCurrentSelection()
          syncEditorToEntry()
          return
        }
        const nextSymbol = markerMatch[1] === '☑' ? '☐' : markerMatch[1]
        splitBlockOnEnter(block, range, sel, `${nextSymbol} `)
        return
      }

      if (numMatch) {
        const fullText = (block.textContent || '').replace(/\u00a0/g, ' ')
        const rest = fullText.slice(numMatch[0].length)
        if (!rest.trim()) {
          block.innerHTML = '<br>'
          const r = document.createRange()
          r.setStart(block, 0)
          r.collapse(true)
          sel.removeAllRanges()
          sel.addRange(r)
          saveCurrentSelection()
          syncEditorToEntry()
          return
        }
        if (range.collapsed && caretOffsetInBlock(block, range) < numMatch[0].length) {
          const emptyBefore = document.createElement('div')
          emptyBefore.innerHTML = '<br>'
          setBlockIndent(emptyBefore, getBlockIndent(block))
          block.parentNode.insertBefore(emptyBefore, block)
          saveCurrentSelection()
          syncEditorToEntry()
          return
        }
        splitBlockOnEnter(block, range, sel, `${Number(numMatch[1]) + 1}. `)
        return
      }

      // Indented regular paragraph: start a new paragraph keeping the active indent level
      splitBlockOnEnter(block, range, sel, '')
    }
  }

  async function handleAddNotebookPictureFile(file) {
    const entry = getActiveEntryObj()
    if (!entry || !file || !file.type.startsWith('image/')) return
    try {
      const dataUrl = await readNotebookImage(file)
      const existing = Array.isArray(entry.images) ? entry.images : []
      const newImg = {
        id: `img-${uid()}`,
        src: dataUrl,
        origSrc: dataUrl,
        mode: 'free',
        x: 24 + (existing.length % 5) * 18,
        y: 24 + (existing.length % 5) * 18,
        width: 220,
        align: 'center',
        crop: { top: 0, right: 0, bottom: 0, left: 0 },
      }
      updateEntry(entry.id, { images: [...existing, newImg] })
      setSelectedImgId(newImg.id)
    } catch {
      /* Ignore unreadable image file. */
    }
  }

  function handleEditorPaste(event) {
    const items = [...(event.clipboardData?.items || [])]
    const imgItem = items.find((item) => item.type.startsWith('image/'))
    if (imgItem) {
      event.preventDefault()
      const file = imgItem.getAsFile()
      if (file) handleAddNotebookPictureFile(file)
      return
    }
    const text = event.clipboardData?.getData('text/plain')
    if (typeof text === 'string') {
      event.preventDefault()
      document.execCommand('insertText', false, text)
      syncEditorToEntry()
    }
  }

  function updateNotebookImage(imgId, patch) {
    const entry = getActiveEntryObj()
    if (!entry) return
    const existing = Array.isArray(entry.images) ? entry.images : []
    const nextImages = existing.map((img) => (img.id === imgId ? { ...img, ...patch } : img))
    const target = nextImages.find((img) => img.id === imgId)
    let nextHtml = entry.richHtml
    if (target && target.mode === 'anchored' && editorRef.current) {
      const fig = editorRef.current.querySelector(`.nb-inline-fig[data-img-id="${imgId}"]`)
      if (fig) {
        fig.style.width = `${Math.round(Number(target.width) || 220)}px`
        fig.className = `nb-inline-fig nb-align-${target.align || 'center'}${selectedImgId === imgId ? ' selected' : ''}`
        const imgEl = fig.querySelector('img')
        if (imgEl && imgEl.src !== target.src) imgEl.src = target.src
        nextHtml = editorRef.current.innerHTML
      }
    }
    updateEntry(entry.id, {
      images: nextImages,
      ...(typeof nextHtml === 'string' ? { richHtml: nextHtml } : {}),
    })
  }

  function toggleImageMode(imgId) {
    const entry = getActiveEntryObj()
    if (!entry) return
    const existing = Array.isArray(entry.images) ? entry.images : []
    const target = existing.find((img) => img.id === imgId)
    if (!target) return

    if (target.mode === 'free') {
      const anchored = { ...target, mode: 'anchored', align: target.align || 'center' }
      const nextImages = existing.map((img) => (img.id === imgId ? anchored : img))
      const figHtml = makeInlineFigureHtml(anchored)
      if (!previewMode && editorRef.current) {
        restoreEditorSelection()
        document.execCommand('insertHTML', false, figHtml)
        const richHtml = editorRef.current.innerHTML
        const plain = (editorRef.current.innerText || '').replace(/\u00a0/g, ' ')
        updateEntry(entry.id, { images: nextImages, richHtml, content: plain })
      } else {
        const baseHtml =
          typeof entry.richHtml === 'string'
            ? entry.richHtml
            : markdownToEditableHtml(entry.content)
        updateEntry(entry.id, { images: nextImages, richHtml: `${baseHtml}${figHtml}` })
      }
    } else {
      let nextHtml = entry.richHtml
      if (editorRef.current) {
        const fig = editorRef.current.querySelector(`.nb-inline-fig[data-img-id="${imgId}"]`)
        if (fig) fig.remove()
        nextHtml = editorRef.current.innerHTML
      } else if (typeof nextHtml === 'string') {
        const doc = new DOMParser().parseFromString(nextHtml, 'text/html')
        doc.querySelector(`.nb-inline-fig[data-img-id="${imgId}"]`)?.remove()
        nextHtml = doc.body.innerHTML
      }
      const freed = { ...target, mode: 'free', x: target.x ?? 28, y: target.y ?? 28 }
      const nextImages = existing.map((img) => (img.id === imgId ? freed : img))
      updateEntry(entry.id, {
        images: nextImages,
        ...(typeof nextHtml === 'string' ? { richHtml: nextHtml } : {}),
      })
    }
  }

  function deleteNotebookImage(imgId) {
    const entry = getActiveEntryObj()
    if (!entry) return
    let nextHtml = entry.richHtml
    if (editorRef.current) {
      editorRef.current.querySelector(`.nb-inline-fig[data-img-id="${imgId}"]`)?.remove()
      nextHtml = editorRef.current.innerHTML
    } else if (typeof nextHtml === 'string') {
      const doc = new DOMParser().parseFromString(nextHtml, 'text/html')
      doc.querySelector(`.nb-inline-fig[data-img-id="${imgId}"]`)?.remove()
      nextHtml = doc.body.innerHTML
    }
    const existing = Array.isArray(entry.images) ? entry.images : []
    updateEntry(entry.id, {
      images: existing.filter((img) => img.id !== imgId),
      ...(typeof nextHtml === 'string' ? { richHtml: nextHtml } : {}),
    })
    if (selectedImgId === imgId) setSelectedImgId(null)
  }

  function startFreeImgPointer(event, img, action) {
    if (previewMode) return
    event.preventDefault()
    event.stopPropagation()
    setSelectedImgId(img.id)
    const sheetRect = sheetRef.current?.getBoundingClientRect()
    dragStateRef.current = {
      imgId: img.id,
      action,
      startX: event.clientX,
      startY: event.clientY,
      origX: Number(img.x) || 0,
      origY: Number(img.y) || 0,
      origW: Number(img.width) || 220,
      maxX: sheetRect ? Math.max(0, sheetRect.width - 80) : 600,
      maxY: sheetRect ? Math.max(0, sheetRect.height - 60) : 800,
      maxW: sheetRect ? Math.max(120, sheetRect.width - 24) : 620,
    }
    event.currentTarget.setPointerCapture?.(event.pointerId)
  }

  function moveFreeImgPointer(event) {
    const drag = dragStateRef.current
    if (!drag) return
    event.preventDefault()
    const dx = event.clientX - drag.startX
    const dy = event.clientY - drag.startY
    if (drag.action === 'move') {
      const nextX = Math.max(4, Math.min(drag.maxX, Math.round(drag.origX + dx)))
      const nextY = Math.max(4, Math.min(drag.maxY, Math.round(drag.origY + dy)))
      updateNotebookImage(drag.imgId, { x: nextX, y: nextY })
    } else if (drag.action === 'resize') {
      const nextW = Math.max(70, Math.min(drag.maxW, Math.round(drag.origW + dx)))
      updateNotebookImage(drag.imgId, { width: nextW })
    }
  }

  function endFreeImgPointer() {
    dragStateRef.current = null
  }

  async function applyCropDialog() {
    if (!cropDialog) return
    const croppedSrc = await cropImageDataUrl(cropDialog.origSrc, cropDialog.crop)
    updateNotebookImage(cropDialog.imgId, {
      src: croppedSrc,
      crop: cropDialog.crop,
    })
    setCropDialog(null)
  }

  function rollWritingPrompt() {
    const next = WRITING_PROMPTS[Math.floor(Math.random() * WRITING_PROMPTS.length)]
    setPromptText(next)
  }

  // ---- Render modal shared between Overview & Opened Notebook ----
  const notebookDialogModal = nbDialog && (
    <div className="modal-backdrop" onClick={() => setNbDialog(null)}>
      <div
        className="modal-slot edit-dialog-slot"
        role="dialog"
        aria-modal="true"
        aria-labelledby="nb-dialog-title"
        onClick={(event) => event.stopPropagation()}
      >
        <PixelWindow
          title={nbDialog.mode === 'new' ? 'new_notebook.dlg' : 'customize_notebook.dlg'}
          onClose={() => setNbDialog(null)}
        >
          <form className="shelf-dialog-form" onSubmit={handleSaveNotebookDialog}>
            <h2 id="nb-dialog-title">
              {nbDialog.mode === 'new' ? 'Create a Notebook' : 'Customize Notebook'}
            </h2>

            <div className="nb-preview-strip">
              <div
                className={`nb-mini-cover binding-${nbDialog.binding}${coverFrameClass(nbDialog.coverFrame)}`}
              >
                <CoverArt
                  tone={nbDialog.tone}
                  coverImage={nbDialog.coverImage}
                  title={nbDialog.title || 'Notebook'}
                />
                {normalizeEmblem(nbDialog.emblem) !== 'none' && (
                  <span className="nb-emblem-badge" aria-hidden="true">
                    <PixelEmblem emblem={normalizeEmblem(nbDialog.emblem)} size={20} />
                  </span>
                )}
              </div>
              <div className="nb-preview-meta">
                <strong>{nbDialog.title.trim() || 'Untitled Notebook'}</strong>
                <p className="muted">
                  {nbDialog.category} · {BINDINGS.find((b) => b.id === nbDialog.binding)?.label} ·{' '}
                  {PAGE_SIZES.find((s) => s.id === nbDialog.pageSize)?.shortLabel || 'Infinite'} (
                  {PAGE_ORIENTATIONS.find((o) => o.id === nbDialog.orientation)?.shortLabel ||
                    'Portrait'}
                  ) · {NOTEBOOK_PAPERS.find((p) => p.id === nbDialog.paper)?.label} (
                  {PAPER_PATTERNS.find((pt) => pt.id === nbDialog.pattern)?.label})
                </p>
              </div>
            </div>

            <div className="list-form-grid">
              <label className="field">
                <span>Notebook Name *</span>
                <input
                  type="text"
                  className="pixel-input"
                  placeholder="e.g. Midnight Diary, Novel Draft"
                  value={nbDialog.title}
                  onChange={(e) => setNbDialog((prev) => ({ ...prev, title: e.target.value }))}
                  autoFocus
                  required
                />
              </label>

              <div className="field">
                <div className="study-field-head">
                  <span>Category</span>
                  <button
                    type="button"
                    className="study-date-link"
                    onClick={() => openNewCategoryDialog({ assignToNbDialog: true })}
                  >
                    + New Category
                  </button>
                </div>
                <select
                  className="pixel-select"
                  aria-label="Notebook category"
                  value={nbDialog.category}
                  onChange={(e) => {
                    const nextName = e.target.value
                    const matched = resolveCustomCategory(nextName)
                    setNbDialog((prev) => ({
                      ...prev,
                      category: nextName,
                      categoryId: matched ? matched.id : '',
                    }))
                  }}
                >
                  <optgroup label="Default Categories">
                    {CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </optgroup>
                  {customCategories.length > 0 && (
                    <optgroup label="Custom Categories">
                      {customCategories.map((cat) => (
                        <option key={cat.id} value={cat.name}>
                          {cat.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>

              <label className="field field-wide">
                <span>Description</span>
                <input
                  type="text"
                  className="pixel-input"
                  placeholder="What will you write in this notebook?"
                  value={nbDialog.description}
                  onChange={(e) =>
                    setNbDialog((prev) => ({ ...prev, description: e.target.value }))
                  }
                />
              </label>
            </div>

            <div className="nb-custom-section">
              <div className="nb-emblem-header">
                <span className="muted control-caption">
                  Cover Emblem
                  {normalizeEmblem(nbDialog.emblem) !== 'none' &&
                    ` · ${PIXEL_EMBLEMS.find((e) => e.id === normalizeEmblem(nbDialog.emblem))?.label ?? ''}`}
                </span>
              </div>
              <div className="btn-segment nb-emblem-tabs" role="group" aria-label="Filter emblems by category">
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
              <div className="nb-emblem-grid" role="group" aria-label="Cover emblem">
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
                    aria-pressed={normalizeEmblem(nbDialog.emblem) === item.id}
                    onClick={() => setNbDialog((prev) => ({ ...prev, emblem: item.id }))}
                  >
                    {item.id === 'none' ? (
                      '× None'
                    ) : (
                      <PixelEmblem emblem={item.id} size={24} />
                    )}
                  </button>
                ))}
              </div>
            </div>

            <div className="nb-custom-section">
              <span className="muted control-caption">Binding Style</span>
              <div className="btn-segment">
                {BINDINGS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="pixel-btn"
                    aria-pressed={nbDialog.binding === item.id}
                    onClick={() => setNbDialog((prev) => ({ ...prev, binding: item.id }))}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="nb-custom-section">
              <span className="muted control-caption">Paper Color</span>
              <PixelPicker
                options={NOTEBOOK_PAPERS.map((paper) => ({
                  id: paper.id,
                  label: paper.label,
                  swatch: paper.bg,
                }))}
                value={nbDialog.paper}
                onChange={(nextPaper) =>
                  setNbDialog((prev) => ({ ...prev, paper: nextPaper }))
                }
                ariaLabel="Paper color"
                className="settings-select"
              />
            </div>

            <div className="nb-custom-section">
              <span className="muted control-caption">Page Size &amp; Orientation</span>
              <div className="nb-layout-controls">
                <div className="btn-segment" role="group" aria-label="Notebook page size">
                  {PAGE_SIZES.map((sz) => (
                    <button
                      key={sz.id}
                      type="button"
                      className="pixel-btn"
                      aria-pressed={nbDialog.pageSize === sz.id}
                      onClick={() => setNbDialog((prev) => ({ ...prev, pageSize: sz.id }))}
                    >
                      {sz.label}
                    </button>
                  ))}
                </div>
                <div className="btn-segment" role="group" aria-label="Notebook orientation">
                  {PAGE_ORIENTATIONS.map((ori) => (
                    <button
                      key={ori.id}
                      type="button"
                      className="pixel-btn"
                      aria-pressed={nbDialog.orientation === ori.id}
                      onClick={() => setNbDialog((prev) => ({ ...prev, orientation: ori.id }))}
                    >
                      {ori.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="nb-custom-section">
              <span className="muted control-caption">Paper Pattern</span>
              <div className="btn-segment" role="group" aria-label="Paper pattern">
                {PAPER_PATTERNS.map((pt) => (
                  <button
                    key={pt.id}
                    type="button"
                    className="pixel-btn"
                    aria-pressed={nbDialog.pattern === pt.id}
                    onClick={() => setNbDialog((prev) => ({ ...prev, pattern: pt.id }))}
                  >
                    {pt.label}
                  </button>
                ))}
              </div>
              {(nbDialog.pattern === 'custom' || nbDialog.customPatternImage) && (
                <div className="nb-pattern-upload-box">
                  <div className="nb-pattern-upload-row">
                    {nbDialog.customPatternImage && (
                      <span
                        className="nb-pattern-thumb"
                        style={{ backgroundImage: `url("${nbDialog.customPatternImage}")` }}
                        aria-hidden="true"
                      />
                    )}
                    <div className="tool-group">
                      <label className="pixel-btn mini-btn upload-btn">
                        {nbDialog.customPatternImage
                          ? '↑ Change Pattern Image'
                          : '↑ Upload Pattern Image'}
                        <input
                          type="file"
                          accept="image/*"
                          className="sr-only"
                          onChange={(e) => handleUploadCustomPattern(e, 'dialog')}
                        />
                      </label>
                      {nbDialog.customPatternImage && (
                        <button
                          type="button"
                          className="pixel-btn mini-btn"
                          onClick={() =>
                            setNbDialog((prev) => ({
                              ...prev,
                              customPatternImage: '',
                              pattern: prev.pattern === 'custom' ? 'lined' : prev.pattern,
                            }))
                          }
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                  {nbDialog.customPatternImage && (
                    <div className="nb-pattern-options">
                      <div className="btn-segment" role="group" aria-label="Custom pattern fit">
                        {CUSTOM_PATTERN_MODES.map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            className="pixel-btn"
                            aria-pressed={(nbDialog.customPatternMode || 'tile') === m.id}
                            onClick={() =>
                              setNbDialog((prev) => ({ ...prev, customPatternMode: m.id }))
                            }
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>
                      <label className="nb-opacity-field">
                        <span className="muted">
                          Opacity {Math.round((nbDialog.customPatternOpacity ?? 0.75) * 100)}%
                        </span>
                        <input
                          type="range"
                          className="nb-img-range"
                          min="0.15"
                          max="1"
                          step="0.05"
                          value={nbDialog.customPatternOpacity ?? 0.75}
                          onChange={(e) =>
                            setNbDialog((prev) => ({
                              ...prev,
                              customPatternOpacity: Number(e.target.value),
                            }))
                          }
                        />
                      </label>
                    </div>
                  )}
                  {patternUploadError && <p className="upload-error">{patternUploadError}</p>}
                </div>
              )}
            </div>

            <div className="nb-custom-section">
              <span className="muted control-caption">
                Page Decor
                {normalizePageDecor(nbDialog).pageDecorStyle !== 'none' &&
                  ` · ${PAGE_DECOR_STYLES.find((s) => s.id === normalizePageDecor(nbDialog).pageDecorStyle)?.label ?? ''}`}
              </span>
              <PageDecorControls
                style={nbDialog.pageDecorStyle}
                placement={nbDialog.pageDecorPlacement}
                color={nbDialog.pageDecorColor}
                opacity={nbDialog.pageDecorOpacity}
                paperTextHex={
                  (NOTEBOOK_PAPERS.find((p) => p.id === nbDialog.paper) ?? NOTEBOOK_PAPERS[0]).text
                }
                onChange={(patch) => setNbDialog((prev) => (prev ? { ...prev, ...patch } : prev))}
              />
            </div>

            <div className="book-edit-row">
              <div className="book-edit-field">
                <span className="muted">Font</span>
                <FontPicker
                  fonts={allNotebookFonts}
                  value={nbDialog.font}
                  onChange={(nextFont) =>
                    setNbDialog((prev) => ({ ...prev, font: nextFont }))
                  }
                  ariaLabel="Notebook font"
                />
              </div>

              <label className="book-edit-field">
                <span className="muted">Text Size (px)</span>
                <input
                  type="number"
                  className="pixel-input"
                  min="14"
                  max="24"
                  value={nbDialog.fontSize}
                  onChange={(e) =>
                    setNbDialog((prev) => ({ ...prev, fontSize: e.target.value }))
                  }
                />
              </label>

              <label className="book-edit-field">
                <span className="muted">Page Word Goal</span>
                <input
                  type="number"
                  className="pixel-input"
                  min="0"
                  step="50"
                  value={nbDialog.wordGoal}
                  onChange={(e) =>
                    setNbDialog((prev) => ({ ...prev, wordGoal: e.target.value }))
                  }
                />
              </label>
            </div>

            <div className="nb-custom-section">
              <div className="nb-font-upload-row">
                <label className="pixel-btn mini-btn upload-btn">
                  ↑ Upload Custom Font (.ttf, .otf, .woff2)
                  <input
                    type="file"
                    accept=".ttf,.otf,.woff2,font/ttf,font/otf,font/woff2"
                    className="sr-only"
                    onChange={(e) => handleUploadCustomFont(e, 'dialog')}
                  />
                </label>
              </div>
              {fontUploadError && <p className="upload-error">{fontUploadError}</p>}
              {customFonts.length > 0 && (
                <div className="nb-custom-font-chips" aria-label="Uploaded custom fonts">
                  {customFonts.map((cf) => (
                    <span key={cf.id} className="tag nb-custom-font-chip">
                      <button
                        type="button"
                        className="nb-font-chip-select"
                        style={{ fontFamily: cf.family }}
                        onClick={() => setNbDialog((prev) => ({ ...prev, font: cf.id }))}
                        title={`Use ${cf.label}`}
                      >
                        {cf.label}
                      </button>
                      <button
                        type="button"
                        className="nb-font-chip-del"
                        aria-label={`Remove ${cf.label} font`}
                        title="Delete custom font"
                        onClick={() => handleDeleteCustomFont(cf.id)}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="book-edit-field">
              <span className="muted">Cover Color or Image</span>
              <CoverPicker
                tone={nbDialog.tone}
                coverImage={nbDialog.coverImage}
                frame={nbDialog.coverFrame}
                onToneChange={(nextTone) =>
                  setNbDialog((prev) => ({ ...prev, tone: nextTone }))
                }
                onImageChange={(nextImg) =>
                  setNbDialog((prev) => ({ ...prev, coverImage: nextImg }))
                }
                onFrameChange={(nextFrame) =>
                  setNbDialog((prev) => ({ ...prev, coverFrame: nextFrame }))
                }
              />
            </div>

            <div className="modal-actions">
              <button type="submit" className="pixel-btn">
                {nbDialog.mode === 'new' ? '♥ Create Notebook' : '♥ Save Customization'}
              </button>
              <button
                type="button"
                className="pixel-btn"
                onClick={() => setNbDialog(null)}
              >
                Cancel
              </button>
            </div>
          </form>
        </PixelWindow>
      </div>
    </div>
  )

  const categoryDialogModal = catDialog && (
    <div
      className="modal-backdrop study-classes-backdrop"
      onClick={() => {
        setCatDialog(null)
        setCatError('')
      }}
    >
      <div
        className="modal-slot edit-dialog-slot study-classes-slot"
        role="dialog"
        aria-modal="true"
        aria-labelledby="nb-cat-dialog-title"
        onClick={(event) => event.stopPropagation()}
      >
        <PixelWindow
          title={catDialog.mode === 'add' ? 'new_category.dlg' : 'edit_category.dlg'}
          onClose={() => {
            setCatDialog(null)
            setCatError('')
          }}
        >
          <form className="shelf-dialog-form" onSubmit={handleSaveCategoryDialog}>
            <h2 id="nb-cat-dialog-title">
              {catDialog.mode === 'add' ? 'New Writing Category' : 'Edit Writing Category'}
            </h2>

            <div className="study-class-preview-row">
              <span className="muted control-caption">Preview</span>
              <span
                className="tag study-class-badge nb-cat-badge"
                data-color={normalizeStudyColor(catDialog.color)}
              >
                {normalizeEmblem(catDialog.icon) !== 'none' && (
                  <PixelEmblem emblem={normalizeEmblem(catDialog.icon)} size={15} />
                )}
                <span>{catDialog.name.trim() || 'Category Name'}</span>
              </span>
            </div>

            <label className="book-edit-field">
              <span className="muted">Category Name *</span>
              <input
                type="text"
                className="pixel-input"
                placeholder="e.g. Poetry, Fanfic, Character Sheets, Recipes"
                value={catDialog.name}
                onChange={(event) => {
                  setCatError('')
                  setCatDialog((prev) => ({ ...prev, name: event.target.value }))
                }}
                autoFocus
                required
              />
            </label>

            {catError && <p className="upload-error">{catError}</p>}

            <div className="book-edit-field">
              <span className="muted">Color Tag</span>
              <div className="study-color-grid" role="group" aria-label="Category color tag">
                {STUDY_COLORS.map((color) => (
                  <button
                    key={color.id}
                    type="button"
                    className="pixel-btn mini-btn study-color-btn"
                    aria-pressed={catDialog.color === color.id}
                    onClick={() =>
                      setCatDialog((prev) => ({ ...prev, color: color.id }))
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
                  Pixel Icon (optional)
                  {normalizeEmblem(catDialog.icon) !== 'none' &&
                    ` · ${PIXEL_EMBLEMS.find((e) => e.id === normalizeEmblem(catDialog.icon))?.label ?? ''}`}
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
                    aria-pressed={catEmblemGroup === group.id}
                    onClick={() => setCatEmblemGroup(group.id)}
                  >
                    {group.label}
                  </button>
                ))}
              </div>
              <div className="nb-emblem-grid" role="group" aria-label="Category pixel icon">
                {PIXEL_EMBLEMS.filter(
                  (item) =>
                    item.id === 'none' ||
                    catEmblemGroup === 'all' ||
                    (item.groups ?? []).includes(catEmblemGroup),
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="pixel-btn nb-emblem-btn"
                    title={item.label}
                    aria-label={item.label}
                    aria-pressed={normalizeEmblem(catDialog.icon) === item.id}
                    onClick={() =>
                      setCatDialog((prev) => ({ ...prev, icon: item.id }))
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
                {catDialog.mode === 'add' ? '♥ Create Category' : '♥ Save Category'}
              </button>
              <button
                type="button"
                className="pixel-btn"
                onClick={() => {
                  setCatDialog(null)
                  setCatError('')
                }}
              >
                Cancel
              </button>
            </div>
          </form>
        </PixelWindow>
      </div>
    </div>
  )

  // ---- OVERVIEW SCREEN: All Notebooks ----
  if (!activeNb) {
    const totalEntries = notebooks.reduce((sum, nb) => sum + (nb.entries?.length ?? 0), 0)
    const totalWords = notebooks.reduce((sum, nb) => sum + notebookWords(nb), 0)
    const pinnedCount = notebooks.reduce(
      (sum, nb) => sum + (nb.entries ?? []).filter((e) => e.pinned).length,
      0,
    )

    const q = searchQuery.trim().toLowerCase()
    const filtered = notebooks
      .filter((nb) => {
        if (categoryFilter !== 'All') {
          const resolved = resolveCustomCategory(nb)
          const effectiveCat = resolved ? resolved.name : nb.category || 'Journal'
          if (effectiveCat.toLowerCase() !== categoryFilter.toLowerCase()) return false
        }
        if (!q) return true
        if (nb.title.toLowerCase().includes(q)) return true
        if ((nb.description || '').toLowerCase().includes(q)) return true
        return (nb.entries ?? []).some(
          (e) =>
            (e.title || '').toLowerCase().includes(q) ||
            (e.content || '').toLowerCase().includes(q) ||
            (e.tags || '').toLowerCase().includes(q),
        )
      })
      .sort((a, b) => {
        if (sortBy === 'title') return a.title.localeCompare(b.title)
        if (sortBy === 'entries') return (b.entries?.length ?? 0) - (a.entries?.length ?? 0)
        if (sortBy === 'words') return notebookWords(b) - notebookWords(a)
        return (b.updatedAt || 0) - (a.updatedAt || 0)
      })

    return (
      <>
        <PixelWindow title="writing_desk.dir">
          <div className="lists-header">
            <div>
              <h2>Your Writing Desk</h2>
              <p className="muted">
                Create customizable notebooks for stories, journals, study notes, and ideas.
              </p>
            </div>
            <div className="tool-group">
              <label
                className="pixel-btn upload-btn"
                title="Import .txt, .md, .docx, or .html into a new notebook"
              >
                ↑ Import File
                <input
                  type="file"
                  accept=".txt,.md,.markdown,.docx,.html,.htm,text/plain,text/markdown,text/html,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  multiple
                  className="sr-only"
                  onChange={(e) => handleImportWritingFiles(e, { createNotebook: true })}
                />
              </label>
              <button
                type="button"
                className="pixel-btn"
                onClick={() => openNotebookDialog()}
              >
                + New Notebook
              </button>
            </div>
          </div>

          {importStatus && <p className="import-ok nb-import-msg">{importStatus}</p>}
          {importError && <p className="upload-error nb-import-msg">{importError}</p>}

          <div className="tracker-stats">
            <div className="stat-box">
              <span className="muted">Notebooks</span>
              <strong>{notebooks.length}</strong>
            </div>
            <div className="stat-box">
              <span className="muted">Total Pages</span>
              <strong>{totalEntries}</strong>
            </div>
            <div className="stat-box">
              <span className="muted">Words Written</span>
              <strong>{totalWords.toLocaleString()}</strong>
            </div>
            <div className="stat-box">
              <span className="muted">Pinned Pages</span>
              <strong>{pinnedCount}</strong>
            </div>
          </div>

          <div className="shelf-controls-panel list-controls-panel">
            <div className="shelf-control-row">
              <div className="shelf-search-bar">
                <input
                  type="search"
                  className="pixel-input"
                  aria-label="Search notebooks or pages"
                  placeholder="Search notebooks, pages, or tags..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>

              <div className="shelf-control-group">
                <label className="sort-label">
                  <span className="muted control-caption">Sort</span>
                  <select
                    className="pixel-select"
                    aria-label="Sort notebooks"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value)}
                  >
                    <option value="updated">Last Edited</option>
                    <option value="title">Alphabet</option>
                    <option value="entries">Most Pages</option>
                    <option value="words">Most Words</option>
                  </select>
                </label>
              </div>
            </div>

            <div className="shelf-control-row shelf-display-row">
              <div className="shelf-control-group nb-cat-filter-group">
                <span className="muted control-caption">Category</span>
                <div className="btn-segment nb-cat-bar" role="group" aria-label="Filter by category">
                  {['All', ...CATEGORIES].map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      className="pixel-btn"
                      aria-pressed={categoryFilter === cat}
                      onClick={() => setCategoryFilter(cat)}
                    >
                      {cat}
                    </button>
                  ))}
                  {customCategories.map((cat) => {
                    const catIcon = normalizeEmblem(cat.icon)
                    const isSelected = categoryFilter.toLowerCase() === cat.name.toLowerCase()
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        className="pixel-btn nb-custom-cat-btn"
                        data-color={normalizeStudyColor(cat.color)}
                        aria-pressed={isSelected}
                        title={`${cat.name} — right-click (or press & hold) to edit or delete`}
                        {...catContextTrigger.getHandlers(cat, { allowInteractive: true })}
                        onClick={() => {
                          if (catContextTrigger.wasLongPress()) return
                          setCategoryFilter(cat.name)
                        }}
                      >
                        <span className="nb-cat-dot" aria-hidden="true" />
                        {catIcon !== 'none' && <PixelEmblem emblem={catIcon} size={14} />}
                        <span>{cat.name}</span>
                      </button>
                    )
                  })}
                </div>
                <button
                  type="button"
                  className="pixel-btn shelf-compact-btn"
                  onClick={() => openNewCategoryDialog()}
                  title="Create a custom writing category with icon & color tag"
                >
                  + Category
                </button>
              </div>
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="coming-next">
              <p className="muted">
                {notebooks.length === 0
                  ? 'No notebooks yet — click “+ New Notebook” to start writing!'
                  : 'No notebooks match your search or category.'}
              </p>
            </div>
          ) : (
            <div className="lists-overview-grid">
              {filtered.map((nb) => {
                const words = notebookWords(nb)
                return (
                  <article
                    key={nb.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`Open ${nb.title}`}
                    className="list-overview-card nb-card nb-card-clickable"
                    {...nbContextTrigger.getHandlers(nb)}
                    onClick={() => {
                      if (nbContextTrigger.wasLongPress()) return
                      openNotebook(nb.id)
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        openNotebook(nb.id)
                      }
                    }}
                  >
                    <div className="list-overview-top">
                      <div
                        className={`cover-slot list-cover nb-cover binding-${nb.binding || 'spiral'}${coverFrameClass(nb.coverFrame)}`}
                      >
                        <CoverArt
                          tone={nb.tone}
                          coverImage={nb.coverImage}
                          title={nb.title}
                        />
                        {normalizeEmblem(nb.emblem) !== 'none' && (
                          <span className="nb-emblem-badge" aria-hidden="true">
                            <PixelEmblem emblem={normalizeEmblem(nb.emblem)} size={20} />
                          </span>
                        )}
                      </div>
                      <div className="list-overview-copy">
                        <h3>{nb.title}</h3>
                        <p className="muted">{nb.description}</p>
                        <div className="list-badges">
                          {renderCategoryBadge(nb)}
                          <span className="muted">
                            {nb.entries?.length ?? 0}{' '}
                            {(nb.entries?.length ?? 0) === 1 ? 'page' : 'pages'}
                          </span>
                          <span className="muted">{words.toLocaleString()} words</span>
                        </div>
                        <p className="muted nb-style-line">
                          Updated {formatShortDate(nb.updatedAt)}
                        </p>
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          )}

          <p className="muted shelves-hint nb-tip">
            Tip: Click any notebook to open it. Right-click (or press and hold on touch) any
            notebook or custom category to edit, customize, move, or delete it.
          </p>
        </PixelWindow>

        {nbMenu && (
          <PixelContextMenu
            x={nbMenu.x}
            y={nbMenu.y}
            openedAt={nbMenu.openedAt}
            ariaLabel="Notebook actions"
            onClose={() => setNbMenu(null)}
          >
            {nbMenu.exportPicker ? (
              <>
                <p className="context-label">Export notebook</p>
                {NOTEBOOK_EXPORT_FORMATS.map((fmt) => (
                  <button
                    key={fmt.id}
                    type="button"
                    role="menuitem"
                    className="context-item"
                    onClick={() => handleExportNotebookFormat(nbMenu.nb, fmt.id)}
                  >
                    ↓ {fmt.label}
                  </button>
                ))}
              </>
            ) : nbMenu.categoryPicker ? (
              <>
                <p className="context-label">Move to category</p>
                {CATEGORIES.map((catName) => {
                  const activeCat =
                    !resolveCustomCategory(nbMenu.nb) &&
                    (nbMenu.nb.category || 'Journal').toLowerCase() === catName.toLowerCase()
                  return (
                    <button
                      key={catName}
                      type="button"
                      role="menuitem"
                      className={`context-item${activeCat ? ' active' : ''}`}
                      onClick={() => handleMoveNotebookCategory(nbMenu.nb.id, catName, '')}
                    >
                      {catName}
                    </button>
                  )
                })}
                {customCategories.map((cat) => {
                  const resolved = resolveCustomCategory(nbMenu.nb)
                  const isActive = resolved?.id === cat.id
                  const catIcon = normalizeEmblem(cat.icon)
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      role="menuitem"
                      className={`context-item${isActive ? ' active' : ''}`}
                      onClick={() => handleMoveNotebookCategory(nbMenu.nb.id, cat.name, cat.id)}
                    >
                      {catIcon !== 'none' && <PixelEmblem emblem={catIcon} size={14} />}
                      <span>{cat.name}</span>
                    </button>
                  )
                })}
                <button
                  type="button"
                  role="menuitem"
                  className="context-item"
                  onClick={() => {
                    setNbMenu(null)
                    openNewCategoryDialog()
                  }}
                >
                  + New Category
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  role="menuitem"
                  className="context-item"
                  onClick={() => openNotebook(nbMenu.nb.id)}
                >
                  <span className="ctx-heart">♥</span> Open
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="context-item"
                  onClick={() => {
                    openNotebookDialog(nbMenu.nb)
                    setNbMenu(null)
                  }}
                >
                  <PixelPencil /> Customize
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="context-item"
                  onClick={() =>
                    setNbMenu((prev) => ({ ...prev, categoryPicker: true, exportPicker: false }))
                  }
                >
                  <PixelArrow /> Move category
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="context-item"
                  onClick={() => handleDuplicateNotebook(nbMenu.nb)}
                >
                  ✦ Duplicate
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="context-item"
                  onClick={() =>
                    setNbMenu((prev) => ({ ...prev, exportPicker: true, categoryPicker: false }))
                  }
                >
                  ↓ Export…
                </button>
                <ContextDeleteItem
                  label="Delete"
                  confirmLabel={`Delete “${nbMenu.nb.title}”?`}
                  onConfirm={() => handleDeleteNotebook(nbMenu.nb.id)}
                />
              </>
            )}
          </PixelContextMenu>
        )}

        {catMenu && (
          <PixelContextMenu
            x={catMenu.x}
            y={catMenu.y}
            openedAt={catMenu.openedAt}
            ariaLabel="Writing category actions"
            onClose={() => setCatMenu(null)}
          >
            <button
              type="button"
              role="menuitem"
              className="context-item"
              onClick={() => openEditCategoryDialog(catMenu.category)}
            >
              <PixelPencil /> Edit category
            </button>
            <ContextDeleteItem
              label="Delete category"
              confirmLabel={`Delete “${catMenu.category.name}”?`}
              onConfirm={() => handleDeleteCategory(catMenu.category)}
            />
          </PixelContextMenu>
        )}

        {notebookDialogModal}
        {categoryDialogModal}
      </>
    )
  }

  // ---- OPENED NOTEBOOK STUDIO ----
  const paper = NOTEBOOK_PAPERS.find((p) => p.id === activeNb.paper) ?? NOTEBOOK_PAPERS[0]
  const font = allNotebookFonts.find((f) => f.id === activeNb.font) ?? NOTEBOOK_FONTS[0]
  const pattern = activeNb.pattern || 'lined'
  const pageSizeId = PAGE_SIZES.some((s) => s.id === activeNb.pageSize)
    ? activeNb.pageSize
    : 'infinite'
  const pageSizeSpec = PAGE_SIZES.find((s) => s.id === pageSizeId) ?? PAGE_SIZES[0]
  const orientation = activeNb.orientation === 'landscape' ? 'landscape' : 'portrait'
  const isSizedPage = pageSizeId !== 'infinite'
  const pagePixelW = isSizedPage
    ? orientation === 'landscape'
      ? pageSizeSpec.portraitH
      : pageSizeSpec.portraitW
    : null
  const pagePixelH = isSizedPage
    ? orientation === 'landscape'
      ? pageSizeSpec.portraitW
      : pageSizeSpec.portraitH
    : null
  const customPatternImage = activeNb.customPatternImage || ''
  const customPatternMode = CUSTOM_PATTERN_MODES.some((m) => m.id === activeNb.customPatternMode)
    ? activeNb.customPatternMode
    : 'tile'
  const customPatternOpacity =
    typeof activeNb.customPatternOpacity === 'number' ? activeNb.customPatternOpacity : 0.75
  const hasCustomPatternBg = pattern === 'custom' && Boolean(customPatternImage)
  const pageDecor = normalizePageDecor(activeNb)
  const hasPageDecor = pageDecor.pageDecorStyle !== 'none'
  const activeDecorMeta = PAGE_DECOR_STYLES.find((s) => s.id === pageDecor.pageDecorStyle)
  const fontSize = Number(activeNb.fontSize) || 17
  const lineStep = Math.round(fontSize * 1.75)

  const allTags = Array.from(
    new Set(
      activeNb.entries.flatMap((e) =>
        (e.tags || '')
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
      ),
    ),
  ).sort((a, b) => a.localeCompare(b))

  const eq = entrySearch.trim().toLowerCase()
  const visibleEntries = [...activeNb.entries]
    .filter((entry) => {
      if (tagFilter !== 'All') {
        const tags = (entry.tags || '')
          .split(',')
          .map((t) => t.trim())
        if (!tags.includes(tagFilter)) return false
      }
      if (!eq) return true
      return (
        (entry.title || '').toLowerCase().includes(eq) ||
        (entry.content || '').toLowerCase().includes(eq) ||
        (entry.tags || '').toLowerCase().includes(eq)
      )
    })
    .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)))

  const activeEntry = activeNb.entries.find((e) => e.id === activeEntryId) ?? null
  const nbChapters = Array.isArray(activeNb.chapters) ? activeNb.chapters : []
  const activeEntryImages = Array.isArray(activeEntry?.images) ? activeEntry.images : []
  const freeImages = activeEntryImages.filter((img) => img.mode !== 'anchored')
  const selectedImg = activeEntryImages.find((img) => img.id === selectedImgId) ?? null
  const activeWordCount = activeEntry ? countWords(activeEntry.content) : 0
  const activeCharCount = activeEntry ? (activeEntry.content || '').length : 0
  const readMins = Math.max(1, Math.ceil(activeWordCount / 200))
  const goalPct =
    activeNb.wordGoal > 0
      ? Math.min(100, Math.round((activeWordCount / activeNb.wordGoal) * 100))
      : 0

  return (
    <>
      <div className={fullscreen ? 'writing-fullscreen' : undefined}>
        <PixelWindow
          title={`${activeNb.title.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.nb`}
          titleAction={
            <button
              type="button"
              className="title-x title-fullscreen"
              aria-label={fullscreen ? 'Exit fullscreen' : 'Open fullscreen'}
              aria-pressed={fullscreen}
              title={fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
              onClick={() => setFullscreen((v) => !v)}
            >
              <PixelFullscreenIcon active={fullscreen} />
            </button>
          }
        >
          <div className="shelf-header writing-header">
            <div className="list-breadcrumb">
              <button
                type="button"
                className="pixel-btn"
                onClick={closeActiveNotebook}
              >
                ← Notebooks
              </button>
              {normalizeEmblem(activeNb.emblem) !== 'none' && (
                <span className="nb-inline-emblem" aria-hidden="true">
                  <PixelEmblem emblem={normalizeEmblem(activeNb.emblem)} size={20} />
                </span>
              )}
              <h2>{activeNb.title}</h2>
              {renderCategoryBadge(activeNb, 'shelf-count-tag')}
            </div>

            <div className="tool-group">
              <button
                type="button"
                className="pixel-btn shelf-compact-btn writing-toolbar-toggle"
                aria-pressed={!showFormatBar}
                onClick={() => {
                  setShowFormatBar((v) => !v)
                  setHlMenuOpen(false)
                  setBulletMenuOpen(false)
                  setLayoutMenuOpen(false)
                  setDecorMenuOpen(false)
                }}
                title={showFormatBar ? 'Hide formatting toolbar' : 'Show formatting toolbar'}
              >
                {showFormatBar ? 'Hide Toolbar' : 'Show Toolbar'}
              </button>
              <button
                type="button"
                className="pixel-btn shelf-compact-btn writing-focus-toggle"
                aria-pressed={focusMode}
                onClick={() => setFocusMode((v) => !v)}
              >
                {focusMode ? 'Show Pages' : 'Focus Mode'}
              </button>
            <button
              type="button"
              className="pixel-btn shelf-compact-btn"
              onClick={() => openNotebookDialog(activeNb)}
            >
              <PixelPencil /> Customize
            </button>
            <ExportMenu
              label="↓ Export"
              buttonClassName="pixel-btn shelf-compact-btn"
              formats={NOTEBOOK_EXPORT_FORMATS}
              onSelect={(fmt) => handleExportNotebookFormat(activeNb, fmt)}
              title="Export this book in PDF, Word, PowerPoint, ODT, EPUB, HTML, TXT, or Markdown"
            />
          </div>
        </div>

        <div className={`writing-studio${focusMode ? ' focus-mode' : ''}`}>
          {!focusMode && (
            <aside className="writing-sidebar" aria-label="Notebook pages">
              <div className="writing-sidebar-top">
                <div className="writing-sidebar-add-row">
                  <button
                    type="button"
                    className="pixel-btn writing-add-btn"
                    onClick={() => addEntry(activeEntry?.chapterId || '')}
                  >
                    + Page
                  </button>
                  <button
                    type="button"
                    className="pixel-btn writing-add-btn"
                    onClick={() => addNotebookChapter()}
                  >
                    + Chapter
                  </button>
                </div>
                <label
                  className="pixel-btn shelf-compact-btn upload-btn writing-import-btn"
                  title="Import .txt, .md, .docx, or .html as page(s)"
                >
                  ↑ Import File (.txt, .md, .docx, .html)
                  <input
                    type="file"
                    accept=".txt,.md,.markdown,.docx,.html,.htm,text/plain,text/markdown,text/html,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                    multiple
                    className="sr-only"
                    onChange={(e) => handleImportWritingFiles(e, { createNotebook: false })}
                  />
                </label>
                {importStatus && <p className="import-ok nb-import-msg">{importStatus}</p>}
                {importError && <p className="upload-error nb-import-msg">{importError}</p>}
                <input
                  type="search"
                  className="pixel-input"
                  aria-label="Search pages"
                  placeholder="Search pages..."
                  value={entrySearch}
                  onChange={(e) => setEntrySearch(e.target.value)}
                />
                {allTags.length > 0 && (
                  <select
                    className="pixel-select"
                    aria-label="Filter pages by tag"
                    value={tagFilter}
                    onChange={(e) => setTagFilter(e.target.value)}
                  >
                    <option value="All">All tags</option>
                    {allTags.map((tag) => (
                      <option key={tag} value={tag}>
                        #{tag}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="writing-page-list">
                {(() => {
                  const renderPageCard = (entry, idx, listLen) => {
                    const isSelected = entry.id === activeEntry?.id
                    const words = countWords(entry.content)
                    const entryMood = entry.mood ? findWritingMood(entry.mood) : null
                    return (
                      <div
                        key={entry.id}
                        className={`writing-page-item${isSelected ? ' active' : ''}`}
                        {...pageContextTrigger.getHandlers(
                          { entry, idx, listLen },
                          { allowInteractive: true },
                        )}
                      >
                        <button
                          type="button"
                          className="writing-page-select"
                          onClick={() => {
                            if (pageContextTrigger.wasLongPress()) return
                            setActiveEntryId(entry.id)
                          }}
                        >
                          <span className="writing-page-title">
                            {entry.pinned && <span className="pin-star">★ </span>}
                            {entry.title || 'Untitled Page'}
                          </span>
                          <span className="muted writing-page-meta">
                            {words} {words === 1 ? 'word' : 'words'} · {formatShortDate(entry.updatedAt)}
                          </span>
                          {entry.mood && (
                            <span className="writing-page-mood">
                              <PixelMoodIcon mood={entryMood?.icon || 'none'} size={14} />
                              <span>{entryMood ? entryMood.name : entry.mood}</span>
                            </span>
                          )}
                        </button>
                      </div>
                    )
                  }

                  if (nbChapters.length === 0) {
                    return visibleEntries.length === 0 ? (
                      <p className="muted">No matching pages.</p>
                    ) : (
                      visibleEntries.map((entry, idx) =>
                        renderPageCard(entry, idx, visibleEntries.length),
                      )
                    )
                  }

                  const chapterIds = new Set(nbChapters.map((c) => c.id))
                  const looseEntries = visibleEntries.filter(
                    (e) => !e.chapterId || !chapterIds.has(e.chapterId),
                  )

                  return (
                    <>
                      {nbChapters.map((ch, chIdx) => {
                        const chEntries = visibleEntries.filter((e) => e.chapterId === ch.id)
                        const isCollapsed = Boolean(collapsedChapters[ch.id])
                        const isEditing = editingChapterId === ch.id
                        return (
                          <div key={ch.id} className="writing-chapter-group">
                            <div
                              className="writing-chapter-head"
                              {...(!isEditing
                                ? chapterContextTrigger.getHandlers(
                                    { chapter: ch, chIdx, total: nbChapters.length },
                                    { allowInteractive: true },
                                  )
                                : {})}
                            >
                              {isEditing ? (
                                <div className="writing-chapter-rename-row">
                                  <input
                                    type="text"
                                    className="pixel-input writing-chapter-rename"
                                    value={chapterTitleDraft}
                                    autoFocus
                                    onChange={(e) => setChapterTitleDraft(e.target.value)}
                                    onBlur={() => saveNotebookChapterTitle(ch.id)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') saveNotebookChapterTitle(ch.id)
                                      if (e.key === 'Escape') setEditingChapterId(null)
                                    }}
                                  />
                                  <button
                                    type="button"
                                    className="pixel-btn mini-btn"
                                    title="Save chapter name"
                                    aria-label="Save chapter name"
                                    onMouseDown={(e) => e.preventDefault()}
                                    onClick={() => saveNotebookChapterTitle(ch.id)}
                                  >
                                    ✓
                                  </button>
                                </div>
                              ) : (
                                <div className="writing-chapter-head-top">
                                  <button
                                    type="button"
                                    className="writing-chapter-toggle"
                                    title="Click to collapse/expand · Right-click (or press & hold) to rename, add page, reorder, or delete"
                                    onClick={() => {
                                      if (chapterContextTrigger.wasLongPress()) return
                                      setCollapsedChapters((prev) => ({
                                        ...prev,
                                        [ch.id]: !prev[ch.id],
                                      }))
                                    }}
                                  >
                                    <span aria-hidden="true">{isCollapsed ? '▸' : '▾'}</span>
                                    <span className="writing-chapter-name">{ch.title}</span>
                                  </button>
                                </div>
                              )}
                            </div>

                            {!isCollapsed && (
                              <div className="writing-chapter-pages">
                                {chEntries.length === 0 ? (
                                  <p className="muted writing-chapter-empty">No pages yet</p>
                                ) : (
                                  chEntries.map((entry, idx) =>
                                    renderPageCard(entry, idx, chEntries.length),
                                  )
                                )}
                              </div>
                            )}
                          </div>
                        )
                      })}

                      {looseEntries.length > 0 && (
                        <div className="writing-chapter-group">
                          <div className="writing-chapter-head">
                            <span className="writing-chapter-toggle">
                              <span className="writing-chapter-name">Loose Pages</span>
                            </span>
                          </div>
                          <div className="writing-chapter-pages">
                            {looseEntries.map((entry, idx) =>
                              renderPageCard(entry, idx, looseEntries.length),
                            )}
                          </div>
                        </div>
                      )}
                    </>
                  )
                })()}
              </div>
            </aside>
          )}

          <section className="writing-desk" aria-label="Writing editor">
            {!activeEntry ? (
              <div className="coming-next">
                <p className="muted">This notebook has no pages yet.</p>
                <button type="button" className="pixel-btn" onClick={addEntry}>
                  + Create First Page
                </button>
              </div>
            ) : (
              <>
                {showFormatBar && (
                <div className="shelf-controls-panel writing-toolbar-panel">
                  <div className="shelf-control-row">
                    <div className="btn-segment" role="group" aria-label="Text formatting">
                      <button
                        type="button"
                        className="pixel-btn"
                        title="Bold"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => applyFormatCmd('bold')}
                      >
                        <strong>B</strong>
                      </button>
                      <button
                        type="button"
                        className="pixel-btn"
                        title="Italic"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => applyFormatCmd('italic')}
                      >
                        <em>I</em>
                      </button>
                      <button
                        type="button"
                        className="pixel-btn"
                        title="Underline"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => applyFormatCmd('underline')}
                      >
                        <u>U</u>
                      </button>
                      <button
                        type="button"
                        className="pixel-btn"
                        title="Crossout (Strikethrough)"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => applyFormatCmd('strikeThrough')}
                      >
                        <s>S</s>
                      </button>
                      <button
                        type="button"
                        className="pixel-btn"
                        title="Heading"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={insertHeadingBlock}
                      >
                        H2
                      </button>
                      <div
                        className="nb-bullet-wrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          className="pixel-btn nb-bullet-main"
                          title={`Bullet point (${(BULLET_STYLES.find((b) => b.id === bulletStyle) ?? BULLET_STYLES[0]).label})`}
                          aria-label="Toggle bullet point"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => applyBulletStyle(bulletStyle, { toggle: true })}
                        >
                          {(BULLET_STYLES.find((b) => b.id === bulletStyle) ?? BULLET_STYLES[0]).symbol}
                        </button>
                        <button
                          type="button"
                          className="pixel-btn nb-bullet-caret"
                          title="Choose bullet style"
                          aria-label="Choose bullet style"
                          aria-expanded={bulletMenuOpen}
                          aria-haspopup="menu"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            setBulletMenuOpen((open) => !open)
                            setCheckMenuOpen(false)
                            setHlMenuOpen(false)
                            setLayoutMenuOpen(false)
                            setDecorMenuOpen(false)
                          }}
                        >
                          ▾
                        </button>
                        {bulletMenuOpen && (
                          <div
                            className="nb-bullet-pop"
                            role="menu"
                            aria-label="Bullet point styles"
                            onMouseDown={(e) => e.preventDefault()}
                          >
                            {BULLET_STYLES.map((style) => (
                              <button
                                key={style.id}
                                type="button"
                                role="menuitemradio"
                                aria-checked={bulletStyle === style.id}
                                aria-pressed={bulletStyle === style.id}
                                className="pixel-btn nb-bullet-option"
                                onClick={() => applyBulletStyle(style.id, { toggle: false })}
                              >
                                <span className="nb-bullet-sym" aria-hidden="true">
                                  {style.symbol}
                                </span>
                                <span>{style.label}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        className="pixel-btn"
                        title="Numbered list"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={insertNumberedItem}
                      >
                        1.
                      </button>
                      <div
                        className="nb-check-wrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          className="pixel-btn nb-bullet-main nb-check-main"
                          title={`Checklist (${
                            writingCheckMode === '3-state'
                              ? '3-state: Unchecked → In Progress → Complete'
                              : '2-state: Unchecked → Complete'
                          })`}
                          aria-label="Toggle checklist item"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={insertChecklistItem}
                        >
                          <PixelCheckboxIcon state="todo" size={15} />
                        </button>
                        <button
                          type="button"
                          className="pixel-btn nb-bullet-caret"
                          title="Checklist options (3-state / 2-state & checkmark style)"
                          aria-label="Checklist options"
                          aria-expanded={checkMenuOpen}
                          aria-haspopup="menu"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            setCheckMenuOpen((open) => !open)
                            setBulletMenuOpen(false)
                            setHlMenuOpen(false)
                            setLayoutMenuOpen(false)
                            setDecorMenuOpen(false)
                          }}
                        >
                          ▾
                        </button>
                        {checkMenuOpen && (
                          <div
                            className="nb-check-pop"
                            role="menu"
                            aria-label="Checklist options"
                            onMouseDown={(e) => e.preventDefault()}
                          >
                            <div className="nb-check-pop-sec">
                              <span className="muted control-caption">Click Cycle</span>
                              <button
                                type="button"
                                role="menuitemradio"
                                aria-checked={writingCheckMode === '3-state'}
                                aria-pressed={writingCheckMode === '3-state'}
                                className="pixel-btn nb-check-option"
                                onClick={() => saveWritingCheckMode('3-state')}
                              >
                                <span className="nb-check-preview-trio" aria-hidden="true">
                                  <PixelCheckboxIcon state="todo" size={13} />
                                  <PixelCheckboxIcon state="in_progress" size={13} />
                                  <PixelCheckboxIcon state="complete" size={13} />
                                </span>
                                <span>3-State (In Progress)</span>
                              </button>
                              <button
                                type="button"
                                role="menuitemradio"
                                aria-checked={writingCheckMode === '2-state'}
                                aria-pressed={writingCheckMode === '2-state'}
                                className="pixel-btn nb-check-option"
                                onClick={() => saveWritingCheckMode('2-state')}
                              >
                                <span className="nb-check-preview-trio" aria-hidden="true">
                                  <PixelCheckboxIcon state="todo" size={13} />
                                  <PixelCheckboxIcon state="complete" size={13} />
                                </span>
                                <span>2-State (Simple)</span>
                              </button>
                            </div>

                            <div className="nb-check-pop-sec">
                              <span className="muted control-caption">Complete Icon</span>
                              <div className="nb-check-style-row">
                                <button
                                  type="button"
                                  role="menuitemradio"
                                  aria-checked={cbStyle === 'check'}
                                  aria-pressed={cbStyle === 'check'}
                                  className="pixel-btn nb-check-option"
                                  onClick={() => saveCheckboxStyle('check')}
                                >
                                  <PixelCheckboxIcon
                                    state="complete"
                                    completeStyle="check"
                                    size={14}
                                  />
                                  <span>Check ✓</span>
                                </button>
                                <button
                                  type="button"
                                  role="menuitemradio"
                                  aria-checked={cbStyle === 'cross'}
                                  aria-pressed={cbStyle === 'cross'}
                                  className="pixel-btn nb-check-option"
                                  onClick={() => saveCheckboxStyle('cross')}
                                >
                                  <PixelCheckboxIcon
                                    state="complete"
                                    completeStyle="cross"
                                    size={14}
                                  />
                                  <span>Cross ×</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        className="pixel-btn"
                        title="Outdent (Shift+Tab)"
                        aria-label="Outdent"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => adjustParagraphIndent(-1)}
                      >
                        ⇤
                      </button>
                      <button
                        type="button"
                        className="pixel-btn"
                        title="Indent (Tab)"
                        aria-label="Indent"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => adjustParagraphIndent(1)}
                      >
                        ⇥
                      </button>
                      <button
                        type="button"
                        className="pixel-btn"
                        title="Quote"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={insertQuoteBlock}
                      >
                        “
                      </button>
                      <button
                        type="button"
                        className="pixel-btn"
                        title="Divider"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={insertDividerBlock}
                      >
                        —
                      </button>
                    </div>

                    <div className="shelf-control-group">
                      <div
                        className="nb-hl-wrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          className="pixel-btn shelf-compact-btn"
                          title="Highlight text"
                          aria-expanded={hlMenuOpen}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            setHlMenuOpen((open) => !open)
                            setBulletMenuOpen(false)
                            setCheckMenuOpen(false)
                            setLayoutMenuOpen(false)
                            setDecorMenuOpen(false)
                          }}
                        >
                          🖍 Highlight
                        </button>
                        {hlMenuOpen && (
                          <div
                            className="nb-hl-pop"
                            onMouseDown={(e) => e.preventDefault()}
                          >
                            {NB_HIGHLIGHT_COLORS.map((c) => (
                              <button
                                key={c.id}
                                type="button"
                                className="hl-swatch"
                                style={{ backgroundColor: c.bg }}
                                title={`Highlight ${c.label}`}
                                aria-label={`Highlight ${c.label}`}
                                onClick={() => {
                                  applyFormatCmd('hiliteColor', c.bg)
                                  setHlMenuOpen(false)
                                }}
                              />
                            ))}
                            <button
                              type="button"
                              className="hl-swatch hl-eraser-swatch"
                              title="Erase highlight"
                              aria-label="Erase highlight"
                              onClick={eraseNotebookHighlight}
                            >
                              ⌫
                            </button>
                          </div>
                        )}
                      </div>

                      <div
                        className="nb-layout-wrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          className="pixel-btn shelf-compact-btn"
                          title="Page size, orientation, background pattern, and custom font"
                          aria-expanded={layoutMenuOpen}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            setLayoutMenuOpen((open) => !open)
                            setHlMenuOpen(false)
                            setBulletMenuOpen(false)
                            setCheckMenuOpen(false)
                            setDecorMenuOpen(false)
                          }}
                        >
                          {isSizedPage
                            ? `${pageSizeSpec.shortLabel} · ${orientation === 'landscape' ? 'Landscape' : 'Portrait'} ▾`
                            : `Page: ${orientation === 'landscape' ? 'Wide' : 'Infinite'} ▾`}
                        </button>
                        {layoutMenuOpen && (
                          <div
                            className="nb-layout-pop"
                            role="dialog"
                            aria-label="Page layout and custom uploads"
                          >
                            <div className="nb-layout-pop-sec">
                              <span className="muted control-caption">Page Size</span>
                              <div className="btn-segment" role="group" aria-label="Page size">
                                {PAGE_SIZES.map((sz) => (
                                  <button
                                    key={sz.id}
                                    type="button"
                                    className="pixel-btn"
                                    aria-pressed={pageSizeId === sz.id}
                                    onClick={() =>
                                      updateActiveNotebook((nb) => ({ ...nb, pageSize: sz.id }))
                                    }
                                  >
                                    {sz.shortLabel}
                                  </button>
                                ))}
                              </div>
                            </div>

                            <div className="nb-layout-pop-sec">
                              <span className="muted control-caption">Orientation</span>
                              <div className="btn-segment" role="group" aria-label="Page orientation">
                                {PAGE_ORIENTATIONS.map((ori) => (
                                  <button
                                    key={ori.id}
                                    type="button"
                                    className="pixel-btn"
                                    aria-pressed={orientation === ori.id}
                                    onClick={() =>
                                      updateActiveNotebook((nb) => ({ ...nb, orientation: ori.id }))
                                    }
                                  >
                                    {ori.label}
                                  </button>
                                ))}
                              </div>
                            </div>

                            <div className="nb-layout-pop-sec">
                              <span className="muted control-caption">Paper Pattern</span>
                              <div className="btn-segment" role="group" aria-label="Paper pattern">
                                {PAPER_PATTERNS.map((pt) => (
                                  <button
                                    key={pt.id}
                                    type="button"
                                    className="pixel-btn"
                                    aria-pressed={pattern === pt.id}
                                    onClick={() =>
                                      updateActiveNotebook((nb) => ({ ...nb, pattern: pt.id }))
                                    }
                                  >
                                    {pt.label}
                                  </button>
                                ))}
                              </div>
                              <div className="tool-group">
                                <label className="pixel-btn mini-btn upload-btn">
                                  {customPatternImage ? '↑ Change Pattern' : '↑ Upload Pattern'}
                                  <input
                                    type="file"
                                    accept="image/*"
                                    className="sr-only"
                                    onChange={(e) => handleUploadCustomPattern(e, 'active')}
                                  />
                                </label>
                                {customPatternImage && (
                                  <button
                                    type="button"
                                    className="pixel-btn mini-btn"
                                    onClick={() =>
                                      updateActiveNotebook((nb) => ({
                                        ...nb,
                                        customPatternImage: '',
                                        pattern: nb.pattern === 'custom' ? 'lined' : nb.pattern,
                                      }))
                                    }
                                  >
                                    Remove
                                  </button>
                                )}
                              </div>
                              {customPatternImage && (
                                <div className="nb-pattern-options">
                                  <div className="btn-segment" role="group" aria-label="Pattern fit">
                                    {CUSTOM_PATTERN_MODES.map((m) => (
                                      <button
                                        key={m.id}
                                        type="button"
                                        className="pixel-btn"
                                        aria-pressed={customPatternMode === m.id}
                                        onClick={() =>
                                          updateActiveNotebook((nb) => ({
                                            ...nb,
                                            customPatternMode: m.id,
                                          }))
                                        }
                                      >
                                        {m.label}
                                      </button>
                                    ))}
                                  </div>
                                  <label className="nb-opacity-field">
                                    <span className="muted">
                                      Opacity {Math.round(customPatternOpacity * 100)}%
                                    </span>
                                    <input
                                      type="range"
                                      className="nb-img-range"
                                      min="0.15"
                                      max="1"
                                      step="0.05"
                                      value={customPatternOpacity}
                                      onChange={(e) =>
                                        updateActiveNotebook((nb) => ({
                                          ...nb,
                                          customPatternOpacity: Number(e.target.value),
                                        }))
                                      }
                                    />
                                  </label>
                                </div>
                              )}
                              {patternUploadError && (
                                <p className="upload-error">{patternUploadError}</p>
                              )}
                            </div>

                            <div className="nb-layout-pop-sec">
                              <span className="muted control-caption">Font</span>
                              <FontPicker
                                fonts={allNotebookFonts}
                                value={activeNb.font || 'serif'}
                                onChange={(nextFont) =>
                                  updateActiveNotebook((nb) => ({ ...nb, font: nextFont }))
                                }
                                ariaLabel="Writing font"
                              />
                              <label className="pixel-btn mini-btn upload-btn">
                                ↑ Upload Font (.ttf, .otf, .woff2)
                                <input
                                  type="file"
                                  accept=".ttf,.otf,.woff2,font/ttf,font/otf,font/woff2"
                                  className="sr-only"
                                  onChange={(e) => handleUploadCustomFont(e, 'active')}
                                />
                              </label>
                              {fontUploadError && <p className="upload-error">{fontUploadError}</p>}
                            </div>
                          </div>
                        )}
                      </div>

                      <div
                        className="nb-layout-wrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          className="pixel-btn shelf-compact-btn"
                          title="Page decor corner & edge ornaments"
                          aria-expanded={decorMenuOpen}
                          aria-pressed={hasPageDecor}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            setDecorMenuOpen((open) => !open)
                            setLayoutMenuOpen(false)
                            setHlMenuOpen(false)
                            setBulletMenuOpen(false)
                            setCheckMenuOpen(false)
                          }}
                        >
                          {hasPageDecor
                            ? `✦ Decor: ${activeDecorMeta?.shortLabel || 'On'} ▾`
                            : '✦ Decor ▾'}
                        </button>
                        {decorMenuOpen && (
                          <div
                            className="nb-layout-pop nb-decor-pop"
                            role="dialog"
                            aria-label="Page decor ornaments"
                          >
                            <div className="nb-layout-pop-sec">
                              <span className="muted control-caption">
                                Page Decor
                                {hasPageDecor && activeDecorMeta ? ` · ${activeDecorMeta.label}` : ''}
                              </span>
                              <PageDecorControls
                                style={pageDecor.pageDecorStyle}
                                placement={pageDecor.pageDecorPlacement}
                                color={pageDecor.pageDecorColor}
                                opacity={pageDecor.pageDecorOpacity}
                                paperTextHex={paper.text}
                                onChange={(patch) =>
                                  updateActiveNotebook((nb) => ({ ...nb, ...patch }))
                                }
                              />
                            </div>
                          </div>
                        )}
                      </div>

                      <label
                        className="pixel-btn shelf-compact-btn upload-btn"
                        title="Import .txt, .md, .docx, or .html as a new page"
                      >
                        ↑ Import
                        <input
                          type="file"
                          accept=".txt,.md,.markdown,.docx,.html,.htm,text/plain,text/markdown,text/html,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                          multiple
                          className="sr-only"
                          onChange={(e) => handleImportWritingFiles(e, { createNotebook: false })}
                        />
                      </label>

                      <label
                        className="pixel-btn shelf-compact-btn upload-btn"
                        title="Upload a picture onto this page"
                      >
                        + Picture
                        <input
                          type="file"
                          accept="image/*"
                          className="sr-only"
                          onChange={(event) => {
                            const file = event.target.files?.[0]
                            event.target.value = ''
                            if (file) handleAddNotebookPictureFile(file)
                          }}
                        />
                      </label>

                      <button
                        type="button"
                        className="pixel-btn shelf-compact-btn"
                        onClick={rollWritingPrompt}
                      >
                        ✦ Prompt
                      </button>
                      <div className="btn-segment" role="group" aria-label="Editor mode">
                        <button
                          type="button"
                          className="pixel-btn"
                          aria-pressed={!previewMode}
                          onClick={() => setPreviewMode(false)}
                        >
                          Write
                        </button>
                        <button
                          type="button"
                          className="pixel-btn"
                          aria-pressed={previewMode}
                          onClick={() => setPreviewMode(true)}
                        >
                          Preview
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
                )}

                {selectedImg && !previewMode && (
                  <div className="nb-img-bar" role="region" aria-label="Selected picture controls">
                    <div className="nb-img-bar-group">
                      <strong>Picture:</strong>
                      <button
                        type="button"
                        className="pixel-btn mini-btn"
                        onClick={() => toggleImageMode(selectedImg.id)}
                      >
                        {selectedImg.mode === 'anchored' ? '✥ Float Freely' : '⚓ Anchor to Text'}
                      </button>
                      {selectedImg.mode === 'anchored' && (
                        <div className="btn-segment" role="group" aria-label="Picture text wrap">
                          {['left', 'center', 'right'].map((al) => (
                            <button
                              key={al}
                              type="button"
                              className="pixel-btn"
                              aria-pressed={(selectedImg.align || 'center') === al}
                              onClick={() => updateNotebookImage(selectedImg.id, { align: al })}
                            >
                              {al[0].toUpperCase() + al.slice(1)}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="nb-img-bar-group">
                      <span className="muted">Size</span>
                      <button
                        type="button"
                        className="pixel-btn mini-btn"
                        aria-label="Shrink picture"
                        onClick={() =>
                          updateNotebookImage(selectedImg.id, {
                            width: Math.max(70, (Number(selectedImg.width) || 220) - 24),
                          })
                        }
                      >
                        −
                      </button>
                      <input
                        type="range"
                        className="nb-img-range"
                        aria-label="Picture width"
                        min="70"
                        max="620"
                        value={Math.round(Number(selectedImg.width) || 220)}
                        onChange={(e) =>
                          updateNotebookImage(selectedImg.id, { width: Number(e.target.value) })
                        }
                      />
                      <button
                        type="button"
                        className="pixel-btn mini-btn"
                        aria-label="Enlarge picture"
                        onClick={() =>
                          updateNotebookImage(selectedImg.id, {
                            width: Math.min(620, (Number(selectedImg.width) || 220) + 24),
                          })
                        }
                      >
                        +
                      </button>
                      <button
                        type="button"
                        className="pixel-btn mini-btn"
                        onClick={() =>
                          setCropDialog({
                            imgId: selectedImg.id,
                            origSrc: selectedImg.origSrc || selectedImg.src,
                            crop: {
                              top: selectedImg.crop?.top ?? 0,
                              right: selectedImg.crop?.right ?? 0,
                              bottom: selectedImg.crop?.bottom ?? 0,
                              left: selectedImg.crop?.left ?? 0,
                            },
                          })
                        }
                      >
                        ✂ Crop
                      </button>
                      <button
                        type="button"
                        className="pixel-btn mini-btn danger-btn"
                        onClick={() => deleteNotebookImage(selectedImg.id)}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                )}

                {promptText && (
                  <div className="writing-prompt-banner">
                    <span>
                      <strong>✦ Prompt:</strong> {promptText}
                    </span>
                    <button
                      type="button"
                      className="pixel-btn mini-btn"
                      onClick={() => setPromptText('')}
                      aria-label="Dismiss prompt"
                    >
                      ×
                    </button>
                  </div>
                )}

                <div className="writing-meta-bar">
                  <input
                    type="text"
                    className="pixel-input writing-title-input"
                    aria-label="Page title"
                    placeholder="Page title..."
                    value={activeEntry.title}
                    onChange={(e) => updateEntry(activeEntry.id, { title: e.target.value })}
                  />
                  {nbChapters.length > 0 && (
                    <select
                      className="pixel-select"
                      aria-label="Page chapter"
                      value={activeEntry.chapterId || ''}
                      onChange={(e) => updateEntry(activeEntry.id, { chapterId: e.target.value })}
                    >
                      <option value="">No chapter</option>
                      {nbChapters.map((ch) => (
                        <option key={ch.id} value={ch.id}>
                          {ch.title}
                        </option>
                      ))}
                    </select>
                  )}
                  <PixelPicker
                    className="writing-mood-picker"
                    ariaLabel="Page mood"
                    value={normalizeWritingMood(activeEntry.mood)}
                    options={(() => {
                      const currentMood = normalizeWritingMood(activeEntry.mood)
                      const base = MOODS.map((m) => ({
                        id: m.id,
                        label: m.name,
                        icon: <PixelMoodIcon mood={m.icon} size={16} />,
                      }))
                      if (currentMood && !base.some((opt) => opt.id === currentMood)) {
                        base.push({
                          id: currentMood,
                          label: currentMood,
                          icon: <PixelMoodIcon mood="none" size={16} />,
                        })
                      }
                      return base
                    })()}
                    onChange={(nextMood) => updateEntry(activeEntry.id, { mood: nextMood })}
                  />
                  <input
                    type="text"
                    className="pixel-input writing-tags-input"
                    aria-label="Page tags"
                    placeholder="Tags (comma-separated)"
                    value={activeEntry.tags || ''}
                    onChange={(e) => updateEntry(activeEntry.id, { tags: e.target.value })}
                  />
                </div>

                <div
                  className={`writing-sheet-stage${isSizedPage ? ' sized-sheet-stage' : ''}`}
                >
                <div
                  ref={sheetRef}
                  className={`writing-sheet pattern-${pattern} binding-sheet-${activeNb.binding || 'spiral'}${isSizedPage ? ` is-sized-page page-size-${pageSizeId} page-ori-${orientation}` : ` page-size-infinite page-ori-${orientation}`}${hasPageDecor ? ` has-page-decor decor-placement-${pageDecor.pageDecorPlacement}` : ''}`}
                  style={{
                    '--sheet-bg': paper.bg,
                    '--sheet-text': paper.text,
                    '--sheet-rule': paper.rule,
                    '--sheet-step': `${lineStep}px`,
                    ...(isSizedPage
                      ? {
                          '--page-w': `${pagePixelW}px`,
                          '--page-ratio': `${pagePixelW} / ${pagePixelH}`,
                        }
                      : {}),
                    fontFamily: font.family,
                    fontSize: `${fontSize}px`,
                    lineHeight: `${lineStep}px`,
                  }}
                  onClick={(event) => {
                    if (
                      !event.target.closest?.('.nb-free-img') &&
                      !event.target.closest?.('.nb-inline-fig')
                    ) {
                      setSelectedImgId(null)
                    }
                  }}
                >
                  {hasCustomPatternBg && (
                    <div
                      className={`writing-sheet-custom-bg bg-mode-${customPatternMode}`}
                      style={{
                        backgroundImage: `url("${customPatternImage}")`,
                        opacity: customPatternOpacity,
                      }}
                      aria-hidden="true"
                    />
                  )}
                  {hasPageDecor && (
                    <PageDecorOverlay
                      styleId={pageDecor.pageDecorStyle}
                      placement={pageDecor.pageDecorPlacement}
                      color={pageDecor.pageDecorColor}
                      opacity={pageDecor.pageDecorOpacity}
                    />
                  )}
                  {previewMode ? (
                    (activeEntry.richHtml || activeEntry.content || freeImages.length > 0) ? (
                      <div
                        className="writing-preview"
                        onMouseDown={(event) => {
                          if (event.target.closest?.('.nb-check-box')) {
                            event.preventDefault()
                          }
                        }}
                        onClick={(event) => {
                          const checkBox = event.target.closest?.('.nb-check-box')
                          if (!checkBox || !activeEntry) return
                          event.preventDefault()
                          event.stopPropagation()
                          const allBoxes = [...event.currentTarget.querySelectorAll('.nb-check-box')]
                          const boxIndex = allBoxes.indexOf(checkBox)
                          if (boxIndex < 0) return
                          const currentHtml = upgradeLegacyChecklistsInHtml(
                            typeof activeEntry.richHtml === 'string'
                              ? activeEntry.richHtml
                              : markdownToEditableHtml(activeEntry.content),
                          )
                          const doc = new DOMParser().parseFromString(currentHtml, 'text/html')
                          const targetBox = doc.querySelectorAll('.nb-check-box')[boxIndex]
                          const targetBlock = targetBox?.closest('.nb-check-item')
                          if (!targetBlock) return
                          const curState = normalizeCheckboxState(targetBlock.getAttribute('data-check'))
                          const nextState = nextCheckboxState(curState, writingCheckMode)
                          setChecklistBlockState(targetBlock, nextState, writingCheckMode)
                          updateEntry(activeEntry.id, { richHtml: doc.body.innerHTML })
                        }}
                        dangerouslySetInnerHTML={{
                          __html: upgradeLegacyChecklistsInHtml(
                            typeof activeEntry.richHtml === 'string'
                              ? activeEntry.richHtml
                              : markdownToEditableHtml(activeEntry.content),
                          ),
                        }}
                      />
                    ) : (
                      <p className="muted">Nothing written on this page yet.</p>
                    )
                  ) : (
                    <div
                      ref={editorRef}
                      className="writing-rich-editor"
                      contentEditable
                      suppressContentEditableWarning
                      role="textbox"
                      aria-multiline="true"
                      aria-label="Page content"
                      data-placeholder="Start writing your thoughts, chapter, or notes..."
                      onInput={syncEditorToEntry}
                      onKeyDown={handleEditorKeyDown}
                      onKeyUp={saveCurrentSelection}
                      onMouseDown={(event) => {
                        if (event.target.closest?.('.nb-check-box')) {
                          event.preventDefault()
                        }
                      }}
                      onMouseUp={(event) => {
                        if (!event.target.closest?.('.nb-check-box')) {
                          saveCurrentSelection()
                        }
                      }}
                      onBlur={saveCurrentSelection}
                      onPaste={handleEditorPaste}
                      onClick={(event) => {
                        const checkBox = event.target.closest?.('.nb-check-box')
                        if (checkBox) {
                          event.preventDefault()
                          event.stopPropagation()
                          const itemBlock = checkBox.closest('.nb-check-item')
                          if (itemBlock) {
                            const curState = normalizeCheckboxState(
                              itemBlock.getAttribute('data-check'),
                            )
                            const nextState = nextCheckboxState(curState, writingCheckMode)
                            setChecklistBlockState(itemBlock, nextState, writingCheckMode)
                            syncEditorToEntry()
                          }
                          return
                        }
                        const fig = event.target.closest?.('.nb-inline-fig')
                        if (fig) {
                          event.stopPropagation()
                          setSelectedImgId(fig.getAttribute('data-img-id'))
                        }
                      }}
                    />
                  )}

                  {freeImages.map((img) => {
                    const isSelected = !previewMode && selectedImgId === img.id
                    return (
                      <div
                        key={img.id}
                        className={`nb-free-img${isSelected ? ' selected' : ''}${previewMode ? ' nb-free-img-readonly' : ''}`}
                        style={{
                          left: `${Math.round(Number(img.x) || 24)}px`,
                          top: `${Math.round(Number(img.y) || 24)}px`,
                          width: `${Math.round(Number(img.width) || 220)}px`,
                        }}
                        onPointerDown={(e) => startFreeImgPointer(e, img, 'move')}
                        onPointerMove={moveFreeImgPointer}
                        onPointerUp={endFreeImgPointer}
                        onPointerCancel={endFreeImgPointer}
                      >
                        <img src={img.src} alt="Notebook picture" draggable={false} />
                        {!previewMode && (
                          <button
                            type="button"
                            className="nb-resize-handle"
                            aria-label="Drag to resize picture"
                            title="Drag to resize"
                            onPointerDown={(e) => startFreeImgPointer(e, img, 'resize')}
                            onPointerMove={moveFreeImgPointer}
                            onPointerUp={endFreeImgPointer}
                            onPointerCancel={endFreeImgPointer}
                          />
                        )}
                      </div>
                    )
                  })}
                </div>
                </div>

                <div className="writing-footer">
                  <div className="writing-stats">
                    <span>
                      <strong>{activeWordCount.toLocaleString()}</strong>{' '}
                      {activeWordCount === 1 ? 'word' : 'words'}
                    </span>
                    <span className="muted">·</span>
                    <span className="muted">{activeCharCount.toLocaleString()} chars</span>
                    <span className="muted">·</span>
                    <span className="muted">~{readMins} min read</span>
                    <span className="muted">·</span>
                    <span className="muted">{saveNotice}</span>
                  </div>

                  <div className="tool-group">
                    <button
                      type="button"
                      className="pixel-btn mini-btn"
                      onClick={() => duplicateEntry(activeEntry)}
                    >
                      Duplicate Page
                    </button>
                    <ExportMenu
                      label="↓ Export Page"
                      buttonClassName="pixel-btn mini-btn"
                      direction="up"
                      formats={NOTEBOOK_EXPORT_FORMATS}
                      onSelect={(fmt) => handleExportPageFormat(activeNb, activeEntry, fmt)}
                      title="Export current page"
                    />
                  </div>
                </div>

                {activeNb.wordGoal > 0 && (
                  <div className="goal-bar-wrap writing-goal-wrap">
                    <div className="goal-bar-label">
                      <span>Page Word Goal ({activeNb.wordGoal.toLocaleString()} words)</span>
                      <span className="muted">
                        {activeWordCount.toLocaleString()} / {activeNb.wordGoal.toLocaleString()} ({goalPct}%)
                      </span>
                    </div>
                    <div className="goal-track">
                      <div className="goal-fill" style={{ width: `${goalPct}%` }} />
                    </div>
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      </PixelWindow>
      </div>

      {pageMenu && (
        <PixelContextMenu
          x={pageMenu.x}
          y={pageMenu.y}
          openedAt={pageMenu.openedAt}
          ariaLabel="Page actions"
          onClose={() => setPageMenu(null)}
        >
          {pageMenu.chapterPicker ? (
            <>
              <p className="context-label">Move to chapter</p>
              <button
                type="button"
                role="menuitem"
                className={`context-item${!pageMenu.entry.chapterId ? ' active' : ''}`}
                onClick={() => {
                  updateEntry(pageMenu.entry.id, { chapterId: '' })
                  setPageMenu(null)
                }}
              >
                No chapter (Loose Pages)
              </button>
              {nbChapters.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  role="menuitem"
                  className={`context-item${pageMenu.entry.chapterId === ch.id ? ' active' : ''}`}
                  onClick={() => {
                    updateEntry(pageMenu.entry.id, { chapterId: ch.id })
                    setCollapsedChapters((prev) => ({ ...prev, [ch.id]: false }))
                    setPageMenu(null)
                  }}
                >
                  {ch.title}
                </button>
              ))}
              <button
                type="button"
                role="menuitem"
                className="context-item"
                onClick={() => {
                  addNotebookChapter(pageMenu.entry.id)
                  setPageMenu(null)
                }}
              >
                + New Chapter
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                role="menuitem"
                className="context-item"
                onClick={() => setPageMenu((prev) => ({ ...prev, chapterPicker: true }))}
              >
                <PixelArrow /> Move to chapter
              </button>
              <button
                type="button"
                role="menuitem"
                className="context-item"
                onClick={() => {
                  updateEntry(pageMenu.entry.id, { pinned: !pageMenu.entry.pinned })
                  setPageMenu(null)
                }}
              >
                ★ {pageMenu.entry.pinned ? 'Unpin page' : 'Pin page'}
              </button>
              {pageMenu.idx > 0 && (
                <button
                  type="button"
                  role="menuitem"
                  className="context-item"
                  onClick={() => {
                    moveEntry(pageMenu.entry.id, -1)
                    setPageMenu(null)
                  }}
                >
                  ↑ Move up
                </button>
              )}
              {pageMenu.idx < pageMenu.listLen - 1 && (
                <button
                  type="button"
                  role="menuitem"
                  className="context-item"
                  onClick={() => {
                    moveEntry(pageMenu.entry.id, 1)
                    setPageMenu(null)
                  }}
                >
                  ↓ Move down
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                className="context-item"
                onClick={() => {
                  duplicateEntry(pageMenu.entry)
                  setPageMenu(null)
                }}
              >
                ✦ Duplicate page
              </button>
              <ContextDeleteItem
                label="Delete page"
                confirmLabel="Delete this page?"
                onConfirm={() => {
                  deleteEntry(pageMenu.entry.id)
                  setPageMenu(null)
                }}
              />
            </>
          )}
        </PixelContextMenu>
      )}

      {chapterMenu && (
        <PixelContextMenu
          x={chapterMenu.x}
          y={chapterMenu.y}
          openedAt={chapterMenu.openedAt}
          ariaLabel="Chapter actions"
          onClose={() => setChapterMenu(null)}
        >
          <button
            type="button"
            role="menuitem"
            className="context-item"
            onClick={() => {
              const targetCh = chapterMenu.chapter
              setChapterMenu(null)
              setCollapsedChapters((prev) => ({ ...prev, [targetCh.id]: false }))
              addEntry(targetCh.id)
            }}
          >
            + Add page
          </button>
          <button
            type="button"
            role="menuitem"
            className="context-item"
            onClick={() => {
              const targetCh = chapterMenu.chapter
              setChapterMenu(null)
              setEditingChapterId(targetCh.id)
              setChapterTitleDraft(targetCh.title)
            }}
          >
            <PixelPencil /> Rename chapter
          </button>
          {chapterMenu.chIdx > 0 && (
            <button
              type="button"
              role="menuitem"
              className="context-item"
              onClick={() => {
                moveNotebookChapter(chapterMenu.chapter.id, -1)
                setChapterMenu(null)
              }}
            >
              ↑ Move up
            </button>
          )}
          {chapterMenu.chIdx < chapterMenu.total - 1 && (
            <button
              type="button"
              role="menuitem"
              className="context-item"
              onClick={() => {
                moveNotebookChapter(chapterMenu.chapter.id, 1)
                setChapterMenu(null)
              }}
            >
              ↓ Move down
            </button>
          )}
          <ContextDeleteItem
            label="Delete chapter"
            confirmLabel="Delete chapter (keeps pages)?"
            onConfirm={() => {
              deleteNotebookChapter(chapterMenu.chapter.id)
              setChapterMenu(null)
            }}
          />
        </PixelContextMenu>
      )}

      {notebookDialogModal}
      {categoryDialogModal}

      {cropDialog && (
        <div className="modal-backdrop" onClick={() => setCropDialog(null)}>
          <div
            className="modal-slot edit-dialog-slot"
            role="dialog"
            aria-modal="true"
            aria-labelledby="crop-img-title"
            onClick={(event) => event.stopPropagation()}
          >
            <PixelWindow title="crop_picture.dlg" onClose={() => setCropDialog(null)}>
              <div className="shelf-dialog-form">
                <h2 id="crop-img-title">Crop Picture</h2>

                <div className="nb-crop-stage">
                  <img src={cropDialog.origSrc} alt="Crop preview" />
                  <div
                    className="nb-crop-box"
                    style={{
                      top: `${cropDialog.crop.top}%`,
                      right: `${cropDialog.crop.right}%`,
                      bottom: `${cropDialog.crop.bottom}%`,
                      left: `${cropDialog.crop.left}%`,
                    }}
                  />
                </div>

                <div className="nb-crop-sliders">
                  {[
                    { key: 'top', label: 'Top', opp: 'bottom' },
                    { key: 'bottom', label: 'Bottom', opp: 'top' },
                    { key: 'left', label: 'Left', opp: 'right' },
                    { key: 'right', label: 'Right', opp: 'left' },
                  ].map((edge) => (
                    <label key={edge.key} className="nb-crop-slider-row">
                      <span className="muted">
                        {edge.label}: {cropDialog.crop[edge.key]}%
                      </span>
                      <input
                        type="range"
                        min="0"
                        max={Math.max(0, 85 - cropDialog.crop[edge.opp])}
                        value={cropDialog.crop[edge.key]}
                        onChange={(e) => {
                          const val = Number(e.target.value)
                          setCropDialog((prev) => ({
                            ...prev,
                            crop: { ...prev.crop, [edge.key]: val },
                          }))
                        }}
                      />
                    </label>
                  ))}
                </div>

                <div className="modal-actions">
                  <button type="button" className="pixel-btn" onClick={applyCropDialog}>
                    ♥ Apply Crop
                  </button>
                  <button
                    type="button"
                    className="pixel-btn"
                    onClick={() =>
                      setCropDialog((prev) => ({
                        ...prev,
                        crop: { top: 0, right: 0, bottom: 0, left: 0 },
                      }))
                    }
                  >
                    Reset Crop
                  </button>
                  <button
                    type="button"
                    className="pixel-btn"
                    onClick={() => setCropDialog(null)}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </PixelWindow>
          </div>
        </div>
      )}
    </>
  )
}
