import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { PixelWindow } from './PixelWindow.jsx'
import {
  bookUsesCustomChapterNumbering,
  getChapterTocDisplayParts,
} from './chapterNumbering.js'
import {
  PixelBookmark,
  PixelFullscreenIcon,
  PixelHighlighter,
  PixelHourglass,
  PixelNotebook,
} from './icons.jsx'
import {
  buildBookmarkAnchorRecord,
  extractPagePlainText,
  loadSavedPositionAnchor,
  normalizeBookmarkSnippet,
  resolveBookmarkToPageIndex,
  saveBookPositionAnchor,
} from './storage.js'

const TRACKER_KEY = 'pink-shelf-tracker'
const TRACKER_SECONDS_KEY = 'pink-shelf-tracker-seconds'
const ANNOT_KEY = 'pink-shelf-reader-annotations'
const POSITIONS_KEY = 'pink-shelf-reader-positions'
const MIN_READING_SESSION_SECONDS = 10

function loadSavedPage(bookId) {
  try {
    const raw = localStorage.getItem(POSITIONS_KEY)
    const all = raw ? JSON.parse(raw) : {}
    const idx = Number(all?.[bookId])
    return Number.isInteger(idx) && idx >= 0 ? idx : 0
  } catch {
    return 0
  }
}

function saveBookPage(bookId, pageIndex) {
  try {
    const raw = localStorage.getItem(POSITIONS_KEY)
    const all = raw ? JSON.parse(raw) : {}
    all[bookId] = pageIndex
    localStorage.setItem(POSITIONS_KEY, JSON.stringify(all))
  } catch {
    /* Ignore storage restrictions. */
  }
}

function formatTimer(totalSeconds) {
  const hrs = Math.floor(totalSeconds / 3600)
  const mins = Math.floor((totalSeconds % 3600) / 60)
  const secs = totalSeconds % 60
  const mm = String(mins).padStart(2, '0')
  const ss = String(secs).padStart(2, '0')
  return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`
}

function todayIsoDate() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

const HIGHLIGHT_COLORS = [
  { id: 'pink', label: 'Pink', bg: 'rgba(232, 172, 196, 0.55)' },
  { id: 'yellow', label: 'Yellow', bg: 'rgba(255, 235, 130, 0.65)' },
  { id: 'green', label: 'Green', bg: 'rgba(160, 220, 150, 0.55)' },
  { id: 'blue', label: 'Blue', bg: 'rgba(150, 200, 255, 0.55)' },
  { id: 'purple', label: 'Purple', bg: 'rgba(200, 170, 240, 0.55)' },
]

function addReadingMinutes(bookId, minutes) {
  if (!bookId || minutes <= 0) return
  const now = new Date()
  const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  const day = now.getDate()
  try {
    const raw = localStorage.getItem(TRACKER_KEY)
    const all = raw ? JSON.parse(raw) : {}
    const month =
      all[monthKey] && typeof all[monthKey] === 'object' ? { ...all[monthKey] } : {}
    const dayData = month[day]
    const entries =
      dayData && typeof dayData === 'object'
        ? { ...dayData }
        : typeof dayData === 'number' && dayData > 0
          ? { general: dayData }
          : {}
    entries[bookId] = (entries[bookId] ?? 0) + minutes
    month[day] = entries
    all[monthKey] = month
    localStorage.setItem(TRACKER_KEY, JSON.stringify(all))
  } catch {
    /* Ignore storage restrictions. */
  }
}

function loadTodayRemainders() {
  const today = todayIsoDate()
  try {
    const raw = localStorage.getItem(TRACKER_SECONDS_KEY)
    const parsed = raw ? JSON.parse(raw) : null
    if (parsed && parsed.date === today && parsed.books && typeof parsed.books === 'object') {
      return { ...parsed.books }
    }
  } catch {
    /* Ignore storage restrictions. */
  }
  return {}
}

function saveTodayRemainders(booksMap) {
  try {
    const entries = Object.entries(booksMap).filter(
      ([, secs]) => Number.isFinite(secs) && secs > 0,
    )
    if (entries.length === 0) {
      localStorage.removeItem(TRACKER_SECONDS_KEY)
    } else {
      localStorage.setItem(
        TRACKER_SECONDS_KEY,
        JSON.stringify({ date: todayIsoDate(), books: Object.fromEntries(entries) }),
      )
    }
  } catch {
    /* Ignore storage restrictions. */
  }
}

function consumeBookRemainder(bookId) {
  if (!bookId) return 0
  const map = loadTodayRemainders()
  const secs = Math.max(0, Math.floor(Number(map[bookId]) || 0))
  if (secs > 0) {
    delete map[bookId]
    saveTodayRemainders(map)
  }
  return secs
}

function storeBookRemainder(bookId, seconds) {
  if (!bookId || seconds <= 0) return
  const map = loadTodayRemainders()
  const total = Math.floor(Number(map[bookId]) || 0) + Math.floor(seconds)
  const minutes = Math.floor(total / 60)
  const leftover = total % 60
  if (minutes > 0) addReadingMinutes(bookId, minutes)
  if (leftover > 0) map[bookId] = leftover
  else delete map[bookId]
  saveTodayRemainders(map)
}

export function clearTodayReadingRemainder(bookId = null) {
  try {
    if (!bookId) {
      localStorage.removeItem(TRACKER_SECONDS_KEY)
      return
    }
    const map = loadTodayRemainders()
    if (bookId in map) {
      delete map[bookId]
      saveTodayRemainders(map)
    }
  } catch {
    /* Ignore storage restrictions. */
  }
}

function loadAnnotations(bookId) {
  try {
    const raw = localStorage.getItem(ANNOT_KEY)
    const all = raw ? JSON.parse(raw) : {}
    const data = all[bookId]
    return {
      notes: Array.isArray(data?.notes) ? data.notes : [],
      highlights: Array.isArray(data?.highlights) ? data.highlights : [],
      bookmarks: Array.isArray(data?.bookmarks) ? data.bookmarks : [],
    }
  } catch {
    return { notes: [], highlights: [], bookmarks: [] }
  }
}

function saveAnnotations(bookId, data) {
  try {
    const raw = localStorage.getItem(ANNOT_KEY)
    const all = raw ? JSON.parse(raw) : {}
    all[bookId] = data
    localStorage.setItem(ANNOT_KEY, JSON.stringify(all))
  } catch {
    /* Ignore storage restrictions. */
  }
}

const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`

export const READER_PAPERS = [
  { id: 'white', label: 'White', bg: '#fffdf9', text: '#3c2731' },
  { id: 'ivory', label: 'Ivory', bg: '#f8efe2', text: '#3d2e22' },
  { id: 'tan', label: 'Tan', bg: '#d9c5ba', text: '#332417' },
  { id: 'black', label: 'Black', bg: '#1a1317', text: '#f3e6ec' },
]

export const READER_FONTS = [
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

const READER_PREFS_KEY = 'pink-reader-prefs'
const READER_PREFS_EVENT = 'pink-reader-prefs-changed'

export function loadReaderPrefs() {
  try {
    const raw = localStorage.getItem(READER_PREFS_KEY)
    const parsed = raw ? JSON.parse(raw) : {}
    return {
      fontSize: Number(parsed.fontSize) || 18,
      paper: READER_PAPERS.some((p) => p.id === parsed.paper) ? parsed.paper : 'white',
      font: READER_FONTS.some((f) => f.id === parsed.font) ? parsed.font : 'serif',
      fixedPage: Boolean(parsed.fixedPage),
      twoPage: Boolean(parsed.twoPage),
    }
  } catch {
    return { fontSize: 18, paper: 'white', font: 'serif', fixedPage: false, twoPage: false }
  }
}

export function saveReaderPrefs(prefs) {
  try {
    localStorage.setItem(READER_PREFS_KEY, JSON.stringify(prefs))
  } catch {
    /* Ignore storage restrictions. */
  }
  window.dispatchEvent(new Event(READER_PREFS_EVENT))
}

function isFullPageImageBlock(block, measuredDims) {
  if (!block || typeof block !== 'object' || block.type !== 'image') return false
  if (typeof block.isFullPage === 'boolean') return block.isFullPage
  const dims = measuredDims?.[block.src]
  const w = block.width || dims?.w || 0
  const h = block.height || dims?.h || 0
  if (!w || !h) return false
  const ratio = h / w
  return (h >= 360 && ratio >= 0.78) || (h >= 520 && ratio >= 0.65)
}

function collectBlockAnchorIds(block) {
  if (!block || typeof block !== 'object') return []
  const ids = []
  if (block.type === 'anchor' && block.id) ids.push(block.id)
  if (block.type === 'page-break' && block.pageId) ids.push(block.pageId)
  if (block.type === 'rich-text' && Array.isArray(block.anchorIds)) {
    ids.push(...block.anchorIds)
  }
  if (block.type === 'single-page') {
    if (block.pageId) ids.push(block.pageId)
    for (const sub of block.items || []) {
      ids.push(...collectBlockAnchorIds(sub))
    }
  }
  return ids
}

/**
 * Attaches stable chapter-relative content coordinates (`charOffset`,
 * `charEndOffset`, `chapterProgress`, `topSnippet`, and cached `_normText`) to
 * every page of a chapter right after pagination so bookmarks and repagination
 * restores always land on the exact text regardless of viewport width or font.
 */
function finalizeChapterPagesMeta(chapterPages) {
  if (!Array.isArray(chapterPages) || chapterPages.length === 0) return chapterPages
  let cursor = 0
  for (let i = 0; i < chapterPages.length; i += 1) {
    const pg = chapterPages[i]
    const normText = normalizeBookmarkSnippet(extractPagePlainText(pg), 0)
    const startOff = cursor
    const len = normText.length
    const endOff = startOff + len
    pg._normText = normText
    pg.topSnippet = len > 100 ? normText.slice(0, 100).trim() : normText
    pg.charOffset = startOff
    pg.charEndOffset = endOff
    cursor = len > 0 ? endOff + 1 : endOff
  }
  const totalChars = Math.max(1, cursor)
  const pageCount = chapterPages.length
  for (let i = 0; i < pageCount; i += 1) {
    const pg = chapterPages[i]
    pg.chapterTotalChars = cursor
    pg.chapterProgress =
      pageCount <= 1
        ? 0
        : cursor > 1
          ? Math.min(1, Math.max(0, pg.charOffset / totalChars))
          : i / (pageCount - 1)
  }
  return chapterPages
}

function paginateChapterAuto(ch, measuredDims, charsPerPage = 1400) {
  const paragraphs = ch?.paragraphs ?? []
  if (ch?.fitSinglePage) {
    const allAnchors = [
      ...(ch.firstPageId ? [ch.firstPageId] : []),
      ...paragraphs.flatMap(collectBlockAnchorIds),
    ]
    if (paragraphs.length === 1 && paragraphs[0]?.type === 'single-page') {
      return finalizeChapterPagesMeta([{ paragraphs, isSinglePage: true, anchorIds: allAnchors }])
    }
    const flatItems = paragraphs.flatMap((b) =>
      b && typeof b === 'object' && b.type === 'single-page' ? b.items || [] : b?.type === 'page-break' ? [] : [b],
    )
    return finalizeChapterPagesMeta([
      {
        paragraphs: [{ type: 'single-page', scope: 'chapter', pageId: ch.firstPageId || '', items: flatItems }],
        isSinglePage: true,
        anchorIds: allAnchors,
      },
    ])
  }

  const pages = []
  let current = []
  let currentAnchors = []
  let pendingAnchors = ch?.firstPageId ? [ch.firstPageId] : []
  let length = 0

  const pullPending = () => {
    if (pendingAnchors.length > 0) {
      currentAnchors.push(...pendingAnchors)
      pendingAnchors = []
    }
  }

  const flush = () => {
    if (current.length > 0) {
      pages.push({ paragraphs: current, isSinglePage: false, anchorIds: currentAnchors })
      current = []
      currentAnchors = []
      length = 0
    }
  }

  for (const block of paragraphs) {
    if (block && typeof block === 'object' && block.type === 'page-break') {
      flush()
      if (block.pageId) pendingAnchors.push(block.pageId)
      continue
    }
    if (block && typeof block === 'object' && block.type === 'anchor') {
      if (block.id) {
        if (current.length > 0) currentAnchors.push(block.id)
        else pendingAnchors.push(block.id)
        current.push(block)
      }
      continue
    }
    if (block && typeof block === 'object' && block.type === 'single-page') {
      flush()
      const spAnchors = [...pendingAnchors, ...collectBlockAnchorIds(block)]
      pendingAnchors = []
      pages.push({ paragraphs: [block], isSinglePage: true, anchorIds: spAnchors })
      continue
    }
    if (isFullPageImageBlock(block, measuredDims)) {
      flush()
      const imgAnchors = [...pendingAnchors]
      pendingAnchors = []
      pages.push({ paragraphs: [block], isSinglePage: false, anchorIds: imgAnchors })
      continue
    }
    const weight =
      typeof block === 'string'
        ? block.length
        : block && typeof block === 'object' && (block.type === 'rich-text' || block.type === 'heading')
          ? String(block.text || '').length || 60
          : 220
    if (current.length > 0 && length + weight > charsPerPage) {
      flush()
    }
    pullPending()
    if (block && typeof block === 'object') {
      currentAnchors.push(...collectBlockAnchorIds(block))
    }
    current.push(block)
    length += weight
  }
  flush()
  if (pages.length === 0) {
    return finalizeChapterPagesMeta([{ paragraphs: [], isSinglePage: false, anchorIds: pendingAnchors }])
  }
  if (pendingAnchors.length > 0) {
    pages[pages.length - 1].anchorIds.push(...pendingAnchors)
  }
  return finalizeChapterPagesMeta(pages)
}

function paginateChaptersFixed(chapters, layout, fontFamily, fontSize, measuredDims) {
  const { width, maxBodyHeight } = layout
  if (typeof document === 'undefined' || width < 140 || maxBodyHeight < 120) {
    return chapters.flatMap((ch, ci) =>
      paginateChapterAuto(ch, measuredDims).map((page) => ({
        ...page,
        chapter: ci,
        anchorIds: page.anchorIds || [],
      })),
    )
  }

  const probe = document.createElement('div')
  probe.style.cssText = [
    'position:fixed',
    'left:-99999px',
    'top:0',
    'visibility:hidden',
    'pointer-events:none',
    `width:${Math.floor(width)}px`,
    `font-family:${fontFamily}`,
    `font-size:${fontSize}px`,
    'line-height:1.75',
    'box-sizing:border-box',
    'word-break:break-word',
  ].join(';')
  const pNode = document.createElement('p')
  pNode.style.margin = '0'
  probe.appendChild(pNode)
  document.body.appendChild(probe)

  const gap = 14
  const measureTextHeight = (text) => {
    pNode.textContent = text
    return Math.ceil(pNode.getBoundingClientRect().height)
  }

  const measureInlineImgHeight = (block) => {
    const dims = measuredDims?.[block.src]
    const w = block.width || dims?.w || 0
    const h = block.height || dims?.h || 0
    if (w > 0 && h > 0) {
      const scaledW = Math.min(width, w)
      const scaledH = Math.round((h / w) * scaledW)
      return Math.min(180, Math.max(40, scaledH)) + (block.alt ? 36 : 16)
    }
    return 140
  }

  // Split an oversized paragraph across word boundaries so nothing overflows the fixed page
  const splitOversizedParagraph = (text, maxH) => {
    const words = text.split(/\s+/)
    if (words.length <= 1) return [text]
    const chunks = []
    let startIdx = 0
    while (startIdx < words.length) {
      let lo = startIdx + 1
      let hi = words.length
      let best = startIdx + 1
      while (lo <= hi) {
        const mid = (lo + hi) >> 1
        const candidate = words.slice(startIdx, mid).join(' ')
        if (measureTextHeight(candidate) <= maxH) {
          best = mid
          lo = mid + 1
        } else {
          hi = mid - 1
        }
      }
      chunks.push(words.slice(startIdx, best).join(' '))
      startIdx = best
    }
    return chunks
  }

  const allPages = []
  try {
    chapters.forEach((ch, ci) => {
      const blocks = ch.paragraphs ?? []
      const chPages = []
      if (ch.fitSinglePage) {
        const allAnchors = [
          ...(ch.firstPageId ? [ch.firstPageId] : []),
          ...blocks.flatMap(collectBlockAnchorIds),
        ]
        if (blocks.length === 1 && blocks[0]?.type === 'single-page') {
          chPages.push({ chapter: ci, paragraphs: blocks, isSinglePage: true, anchorIds: allAnchors })
        } else {
          const flatItems = blocks.flatMap((b) =>
            b && typeof b === 'object' && b.type === 'single-page'
              ? b.items || []
              : b?.type === 'page-break'
                ? []
                : [b],
          )
          chPages.push({
            chapter: ci,
            paragraphs: [{ type: 'single-page', scope: 'chapter', pageId: ch.firstPageId || '', items: flatItems }],
            isSinglePage: true,
            anchorIds: allAnchors,
          })
        }
        finalizeChapterPagesMeta(chPages)
        allPages.push(...chPages)
        return
      }

      let current = []
      let currentAnchors = []
      let pendingAnchors = ch.firstPageId ? [ch.firstPageId] : []
      let usedH = 0

      const pullPending = () => {
        if (pendingAnchors.length > 0) {
          currentAnchors.push(...pendingAnchors)
          pendingAnchors = []
        }
      }

      const flush = () => {
        if (current.length > 0) {
          chPages.push({ chapter: ci, paragraphs: current, isSinglePage: false, anchorIds: currentAnchors })
          current = []
          currentAnchors = []
          usedH = 0
        }
      }

      for (const block of blocks) {
        if (block && typeof block === 'object' && block.type === 'page-break') {
          flush()
          if (block.pageId) pendingAnchors.push(block.pageId)
          continue
        }
        if (block && typeof block === 'object' && block.type === 'anchor') {
          if (block.id) {
            if (current.length > 0) currentAnchors.push(block.id)
            else pendingAnchors.push(block.id)
            current.push(block)
          }
          continue
        }
        if (block && typeof block === 'object' && block.type === 'single-page') {
          flush()
          const spAnchors = [...pendingAnchors, ...collectBlockAnchorIds(block)]
          pendingAnchors = []
          chPages.push({ chapter: ci, paragraphs: [block], isSinglePage: true, anchorIds: spAnchors })
          continue
        }
        if (isFullPageImageBlock(block, measuredDims)) {
          flush()
          const imgAnchors = [...pendingAnchors]
          pendingAnchors = []
          chPages.push({ chapter: ci, paragraphs: [block], isSinglePage: false, anchorIds: imgAnchors })
          continue
        }

        if (block && typeof block === 'object' && block.type === 'image') {
          const imgH = measureInlineImgHeight(block)
          const extra = current.length > 0 ? gap + imgH : imgH
          if (current.length > 0 && usedH + extra > maxBodyHeight) {
            flush()
          }
          pullPending()
          current.push(block)
          usedH += current.length === 1 ? imgH : gap + imgH
          continue
        }

        if (block && typeof block === 'object' && (block.type === 'rich-text' || block.type === 'heading')) {
          const textVal = String(block.text || '').trim()
          if (!textVal) continue
          const blockH = measureTextHeight(textVal)
          const needed = current.length > 0 ? gap + blockH : blockH
          if (current.length > 0 && usedH + needed > maxBodyHeight) {
            flush()
          }
          pullPending()
          currentAnchors.push(...collectBlockAnchorIds(block))
          current.push(block)
          usedH += current.length === 1 ? blockH : gap + blockH
          continue
        }

        const text = String(block ?? '')
        if (!text) continue
        const paraH = measureTextHeight(text)

        if (paraH > maxBodyHeight) {
          // Try fitting the first slice into the remaining space on the current page if enough room exists
          const remaining = current.length > 0 ? maxBodyHeight - usedH - gap : maxBodyHeight
          if (current.length > 0 && remaining >= fontSize * 2.2) {
            const firstPieces = splitOversizedParagraph(text, remaining)
            pullPending()
            current.push(firstPieces[0])
            flush()
            const restText = firstPieces.slice(1).join(' ')
            if (restText) {
              const nextChunks = splitOversizedParagraph(restText, maxBodyHeight)
              nextChunks.forEach((chunk, idx) => {
                if (idx < nextChunks.length - 1) {
                  chPages.push({ chapter: ci, paragraphs: [chunk], isSinglePage: false, anchorIds: [] })
                } else {
                  current = [chunk]
                  currentAnchors = []
                  usedH = measureTextHeight(chunk)
                }
              })
            }
          } else {
            flush()
            const chunks = splitOversizedParagraph(text, maxBodyHeight)
            chunks.forEach((chunk, idx) => {
              const chunkAnchors = idx === 0 ? [...pendingAnchors] : []
              if (idx === 0) pendingAnchors = []
              if (idx < chunks.length - 1) {
                chPages.push({ chapter: ci, paragraphs: [chunk], isSinglePage: false, anchorIds: chunkAnchors })
              } else {
                current = [chunk]
                currentAnchors = chunkAnchors
                usedH = measureTextHeight(chunk)
              }
            })
          }
          continue
        }

        const needed = current.length > 0 ? gap + paraH : paraH
        if (current.length > 0 && usedH + needed > maxBodyHeight) {
          flush()
        }
        pullPending()
        current.push(text)
        usedH += current.length === 1 ? paraH : gap + paraH
      }

      flush()
      if (chPages.length === 0) {
        chPages.push({ chapter: ci, paragraphs: [], isSinglePage: false, anchorIds: pendingAnchors })
      } else if (pendingAnchors.length > 0) {
        chPages[chPages.length - 1].anchorIds.push(...pendingAnchors)
      }
      finalizeChapterPagesMeta(chPages)
      allPages.push(...chPages)
    })
  } finally {
    document.body.removeChild(probe)
  }

  return allPages
}

/**
 * Renders a `.hongakure-single-page` chapter or locked section onto one exact
 * viewport-sized page, scaling images proportionally and gently down-scaling
 * the layout if needed so it never spills onto a second page.
 */
function SinglePageViewport({
  items,
  bookTitle,
  chIdx,
  pageId = '',
  renderParagraph,
  renderRichTextBlock,
  fontSize,
  fontId,
}) {
  const frameRef = useRef(null)
  const innerRef = useRef(null)
  const [stageHeight, setStageHeight] = useState(460)
  const [scale, setScale] = useState(1)
  const [imgTick, setImgTick] = useState(0)

  const imgCount = useMemo(
    () => (items || []).filter((item) => item && typeof item === 'object' && item.type === 'image').length,
    [items],
  )
  const textCount = useMemo(
    () =>
      (items || []).filter(
        (item) =>
          typeof item === 'string' ||
          (item && typeof item === 'object' && (item.type === 'heading' || item.type === 'rich-text')),
      ).length,
    [items],
  )

  useEffect(() => {
    const frame = frameRef.current
    const inner = innerRef.current
    if (!frame || !inner) return undefined

    const measure = () => {
      const availH = frame.clientHeight
      const availW = frame.clientWidth
      if (availH < 60 || availW < 60) return
      setStageHeight((prev) => (Math.abs(prev - availH) > 2 ? availH : prev))
      const naturalH = inner.scrollHeight
      const naturalW = inner.scrollWidth
      if (naturalH > availH + 1 || naturalW > availW + 1) {
        const nextScale = Math.max(
          0.42,
          Math.min(1, availH / Math.max(1, naturalH), availW / Math.max(1, naturalW)) - 0.01,
        )
        setScale((prev) => (Math.abs(prev - nextScale) > 0.008 ? nextScale : prev))
      } else {
        setScale((prev) => (prev !== 1 ? 1 : prev))
      }
    }

    measure()
    const raf1 = requestAnimationFrame(measure)
    const raf2 = requestAnimationFrame(() => requestAnimationFrame(measure))
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null
    if (ro) {
      ro.observe(frame)
      ro.observe(inner)
    }
    window.addEventListener('resize', measure)
    return () => {
      cancelAnimationFrame(raf1)
      cancelAnimationFrame(raf2)
      ro?.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [items, fontSize, fontId, imgTick, stageHeight])

  const defaultImgRatio =
    imgCount <= 1 ? (textCount === 0 ? 0.92 : 0.62) : imgCount === 2 ? (textCount === 0 ? 0.46 : 0.36) : Math.max(0.2, 0.66 / imgCount)

  return (
    <div ref={frameRef} className="reader-single-page-frame" data-epub-anchor={pageId || undefined}>
      <div
        ref={innerRef}
        className="reader-single-page-inner hongakure-single-page-render"
        style={
          scale < 0.995
            ? {
                transform: `scale(${scale})`,
                transformOrigin: 'center center',
              }
            : undefined
        }
      >
        {(items || []).map((item, idx) => {
          if (item && typeof item === 'object' && item.type === 'anchor') {
            return (
              <span
                key={idx}
                className="reader-anchor-pin"
                data-epub-anchor={item.id}
                aria-hidden="true"
              />
            )
          }
          if (item && typeof item === 'object' && item.type === 'image') {
            const pct =
              Number.isFinite(Number(item.maxHeightPct)) && Number(item.maxHeightPct) >= 15
                ? Math.min(94, Number(item.maxHeightPct)) / 100
                : defaultImgRatio
            const imgMaxH = Math.max(64, Math.floor(stageHeight * pct))
            const alignClass =
              item.align === 'left'
                ? ' align-left'
                : item.align === 'right'
                  ? ' align-right'
                  : ' align-center'
            return (
              <figure key={idx} className={`reader-single-page-figure${alignClass}`}>
                <img
                  src={item.src}
                  alt={item.alt || `${bookTitle} illustration`}
                  className="reader-img reader-single-page-img"
                  style={{ maxHeight: `${imgMaxH}px` }}
                  onLoad={() => setImgTick((t) => t + 1)}
                />
                {item.alt && <figcaption className="muted reader-caption">{item.alt}</figcaption>}
              </figure>
            )
          }
          if (item && typeof item === 'object' && item.type === 'rich-text') {
            const isHeadingTag = /^h[1-4]$/i.test(String(item.tag || ''))
            const alignClass =
              item.align === 'left'
                ? ' reader-align-left'
                : item.align === 'right'
                  ? ' reader-align-right'
                  : item.align === 'center'
                    ? ' reader-align-center'
                    : ''
            if (isHeadingTag) {
              return (
                <h3
                  key={idx}
                  className={`reader-single-page-heading${alignClass}`}
                  data-epub-anchor={item.anchorIds?.[0] || undefined}
                >
                  {renderRichTextBlock(item, chIdx)}
                </h3>
              )
            }
            return (
              <p
                key={idx}
                className={`reader-single-page-para${alignClass}`}
                data-epub-anchor={item.anchorIds?.[0] || undefined}
              >
                {renderRichTextBlock(item, chIdx)}
              </p>
            )
          }
          if (item && typeof item === 'object' && item.type === 'heading') {
            const text = String(item.text || '').trim()
            if (!text) return null
            return (
              <h3 key={idx} className="reader-single-page-heading">
                {renderParagraph(text, chIdx)}
              </h3>
            )
          }
          const text = String(item ?? '').trim()
          if (!text) return null
          return (
            <p key={idx} className="reader-single-page-para">
              {renderParagraph(text, chIdx)}
            </p>
          )
        })}
      </div>
    </div>
  )
}

export function ReaderView({ book, onBack, onProgressChange }) {
  const chapters = book.chapters ?? []
  const [pageIndex, setPageIndex] = useState(() => loadSavedPage(book.id))
  const [pageDraft, setPageDraft] = useState(null)
  const [prefs, setPrefs] = useState(loadReaderPrefs)
  const { fontSize, paper: paperId, font: fontId, fixedPage, twoPage } = prefs
  const setFontSize = (next) =>
    setPrefs((prev) => ({ ...prev, fontSize: typeof next === 'function' ? next(prev.fontSize) : next }))
  const setPaperId = (next) =>
    setPrefs((prev) => ({ ...prev, paper: typeof next === 'function' ? next(prev.paper) : next }))
  const setFontId = (next) =>
    setPrefs((prev) => ({ ...prev, font: typeof next === 'function' ? next(prev.font) : next }))
  const setFixedPage = (next) =>
    setPrefs((prev) => ({ ...prev, fixedPage: typeof next === 'function' ? next(prev.fixedPage) : next }))
  const setTwoPage = (next) =>
    setPrefs((prev) => ({ ...prev, twoPage: typeof next === 'function' ? next(prev.twoPage) : next }))
  const [fullscreen, setFullscreen] = useState(false)
  const [isWideSpread, setIsWideSpread] = useState(() =>
    typeof window === 'undefined' ? true : window.innerWidth >= 760,
  )
  const [showToc, setShowToc] = useState(false)
  const [annotations, setAnnotations] = useState(() => loadAnnotations(book.id))
  const [openMenu, setOpenMenu] = useState(null)
  const [eraserMode, setEraserMode] = useState(false)
  const [selPopup, setSelPopup] = useState(null)
  const [sidePanel, setSidePanel] = useState(null)
  const [showUserNotes, setShowUserNotes] = useState(true)
  const [noteDraft, setNoteDraft] = useState('')
  const [noteQuote, setNoteQuote] = useState(null)
  const [noteChapter, setNoteChapter] = useState(null)
  const [noteMenu, setNoteMenu] = useState(null)
  const [editingNoteId, setEditingNoteId] = useState(null)
  const [editDraft, setEditDraft] = useState('')
  const [sessionSeconds, setSessionSeconds] = useState(0)
  const [timerPaused, setTimerPaused] = useState(false)
  const [hasTurnedPage, setHasTurnedPage] = useState(false)
  const [measuredDims, setMeasuredDims] = useState({})
  const [pageLayout, setPageLayout] = useState({ width: 640, maxBodyHeight: 420 })
  const spreadRef = useRef(null)
  const articleRef = useRef(null)
  const headerRef = useRef(null)
  const sessionSecondsRef = useRef(0)
  const pendingSeconds = useRef(0)
  const pendingAnchorScrollRef = useRef('')
  const prevBookKeyRef = useRef('')
  const lastSyncedPagesRef = useRef(null)
  const liveReadingAnchorRef = useRef(null)
  const pendingRestoredPageRef = useRef(null)
  const onProgressRef = useRef(onProgressChange)

  useEffect(() => {
    onProgressRef.current = onProgressChange
  }, [onProgressChange])

  useEffect(() => {
    sessionSecondsRef.current = 0
    pendingSeconds.current = 0
    setSessionSeconds(0)
    setHasTurnedPage(false)

    const flushQualifiedSession = () => {
      if (sessionSecondsRef.current < MIN_READING_SESSION_SECONDS) {
        pendingSeconds.current = 0
        return
      }
      const secs = pendingSeconds.current
      if (secs <= 0) return
      pendingSeconds.current = 0
      storeBookRemainder(book.id, secs)
    }

    window.addEventListener('pagehide', flushQualifiedSession)
    return () => {
      window.removeEventListener('pagehide', flushQualifiedSession)
      flushQualifiedSession()
    }
  }, [book.id])

  useEffect(() => {
    if (timerPaused) return undefined
    const interval = setInterval(() => {
      sessionSecondsRef.current += 1
      setSessionSeconds(sessionSecondsRef.current)

      if (sessionSecondsRef.current < MIN_READING_SESSION_SECONDS) {
        return
      }

      if (sessionSecondsRef.current === MIN_READING_SESSION_SECONDS) {
        pendingSeconds.current += consumeBookRemainder(book.id) + MIN_READING_SESSION_SECONDS
      } else {
        pendingSeconds.current += 1
      }

      if (pendingSeconds.current >= 60) {
        const minutes = Math.floor(pendingSeconds.current / 60)
        pendingSeconds.current -= minutes * 60
        addReadingMinutes(book.id, minutes)
      }
    }, 1000)
    return () => clearInterval(interval)
  }, [book.id, timerPaused])

  useEffect(() => {
    if (localStorage.getItem(READER_PREFS_KEY) !== JSON.stringify(prefs)) {
      saveReaderPrefs(prefs)
    }
  }, [prefs])

  useEffect(() => {
    function onPrefsChanged() {
      setPrefs((prev) => {
        const next = loadReaderPrefs()
        return JSON.stringify(prev) === JSON.stringify(next) ? prev : next
      })
    }
    window.addEventListener(READER_PREFS_EVENT, onPrefsChanged)
    return () => window.removeEventListener(READER_PREFS_EVENT, onPrefsChanged)
  }, [])

  useEffect(() => {
    setAnnotations(loadAnnotations(book.id))
  }, [book.id, book.contentVersion])

  useEffect(() => {
    const onBookUpdated = (event) => {
      if (event?.detail?.bookId === book.id) {
        setAnnotations(loadAnnotations(book.id))
        setPageIndex(loadSavedPage(book.id))
      }
    }
    window.addEventListener('hongakure-book-updated', onBookUpdated)
    return () => window.removeEventListener('hongakure-book-updated', onBookUpdated)
  }, [book.id])

  useEffect(() => {
    saveAnnotations(book.id, annotations)
  }, [book.id, annotations])

  useEffect(() => {
    if (!openMenu && !noteMenu && !selPopup) return undefined
    const closeOnClick = () => {
      setOpenMenu(null)
      setNoteMenu(null)
    }
    const closeOnKey = (event) => {
      if (event.key === 'Escape') {
        setOpenMenu(null)
        setNoteMenu(null)
        setSelPopup(null)
      }
    }
    window.addEventListener('click', closeOnClick)
    window.addEventListener('keydown', closeOnKey)
    return () => {
      window.removeEventListener('click', closeOnClick)
      window.removeEventListener('keydown', closeOnKey)
    }
  }, [openMenu, noteMenu, selPopup])

  // Measure any legacy book images that do not yet have stored width/height
  useEffect(() => {
    let active = true
    const srcs = []
    for (const ch of chapters) {
      for (const block of ch.paragraphs ?? []) {
        if (
          block &&
          typeof block === 'object' &&
          block.type === 'image' &&
          typeof block.isFullPage !== 'boolean' &&
          !block.width &&
          block.src &&
          !measuredDims[block.src]
        ) {
          srcs.push(block.src)
        }
      }
    }
    if (srcs.length === 0) return undefined
    Promise.all(
      srcs.map(
        (src) =>
          new Promise((resolve) => {
            const img = new Image()
            img.onload = () =>
              resolve([src, { w: img.naturalWidth || img.width, h: img.naturalHeight || img.height }])
            img.onerror = () => resolve([src, { w: 0, h: 0 }])
            img.src = src
          }),
      ),
    ).then((entries) => {
      if (!active) return
      setMeasuredDims((prev) => {
        const next = { ...prev }
        entries.forEach(([src, dims]) => {
          next[src] = dims
        })
        return next
      })
    })
    return () => {
      active = false
    }
  }, [book.id, chapters])

  useEffect(() => {
    const onResize = () => setIsWideSpread(window.innerWidth >= 760)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const isTwoPage = Boolean(twoPage && isWideSpread)

  // Track reader article box size for exact zero-scroll Fixed Page pagination
  useEffect(() => {
    if (!fixedPage) return undefined
    const measureBox = () => {
      const el = articleRef.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      const style = window.getComputedStyle(el)
      const padX = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0)
      const padY = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0)
      const headerH = headerRef.current?.getBoundingClientRect().height ?? 78
      const innerW = Math.max(160, Math.floor(rect.width - padX))
      const innerH = Math.max(120, Math.floor(rect.height - padY - headerH - 28))
      setPageLayout((prev) =>
        Math.abs(prev.width - innerW) > 2 || Math.abs(prev.maxBodyHeight - innerH) > 4
          ? { width: innerW, maxBodyHeight: innerH }
          : prev,
      )
    }
    measureBox()
    const raf = requestAnimationFrame(measureBox)
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measureBox) : null
    if (ro && articleRef.current) ro.observe(articleRef.current)
    window.addEventListener('resize', measureBox)
    return () => {
      cancelAnimationFrame(raf)
      ro?.disconnect()
      window.removeEventListener('resize', measureBox)
    }
  }, [fixedPage, isTwoPage, fullscreen, book.id, fontSize, fontId])

  const paper = READER_PAPERS.find((item) => item.id === paperId) ?? READER_PAPERS[0]
  const font = READER_FONTS.find((item) => item.id === fontId) ?? READER_FONTS[0]

  const bookPages = useMemo(() => {
    if (fixedPage) {
      return paginateChaptersFixed(chapters, pageLayout, font.family, fontSize, measuredDims)
    }
    return chapters.flatMap((ch, ci) =>
      paginateChapterAuto(ch, measuredDims, isTwoPage ? 780 : 1400).map((page) => ({
        ...page,
        chapter: ci,
        anchorIds: page.anchorIds || [],
      })),
    )
  }, [chapters, fixedPage, isTwoPage, pageLayout, font.family, fontSize, measuredDims])

  const chapterStarts = useMemo(() => {
    const starts = new Array(chapters.length).fill(-1)
    for (let i = 0; i < bookPages.length; i += 1) {
      const ci = bookPages[i].chapter
      if (ci >= 0 && ci < starts.length && starts[ci] === -1) {
        starts[ci] = i
      }
    }
    return starts
  }, [chapters.length, bookPages])

  const usesCustomTocNumbering = useMemo(
    () => bookUsesCustomChapterNumbering(chapters),
    [chapters],
  )
  const rawSafePageIndex = Math.min(pageIndex, Math.max(0, bookPages.length - 1))
  const safePageIndex = isTwoPage ? rawSafePageIndex - (rawSafePageIndex % 2) : rawSafePageIndex
  const rightPageIndex = isTwoPage && safePageIndex + 1 < bookPages.length ? safePageIndex + 1 : -1
  const currentPage = bookPages[safePageIndex]
  const safeIndex = currentPage?.chapter ?? 0
  const chapter = chapters[safeIndex]
  const pageParagraphs = currentPage?.paragraphs ?? []
  const pageStep = isTwoPage ? 2 : 1
  const canPrevPage = safePageIndex > 0
  const canNextPage = safePageIndex + pageStep < bookPages.length

  // Dynamically resolve every bookmark to its live page index in the active layout
  const resolvedBookmarks = useMemo(
    () =>
      annotations.bookmarks.map((bm) => ({
        bookmark: bm,
        resolvedPageIndex: bm.unpinned
          ? -1
          : resolveBookmarkToPageIndex(bm, { chapters, bookPages, chapterStarts }),
      })),
    [annotations.bookmarks, chapters, bookPages, chapterStarts],
  )

  const currentBookmarkEntry = resolvedBookmarks.find(
    ({ resolvedPageIndex }) =>
      resolvedPageIndex >= 0 &&
      (resolvedPageIndex === safePageIndex ||
        (rightPageIndex >= 0 && resolvedPageIndex === rightPageIndex)),
  )
  const currentBookmark = currentBookmarkEntry?.bookmark ?? null

  // Preserve exact reading content position before paint whenever the book repaginates
  // (e.g. window resize, A-/A+, font change, 1/2 Pages, Fixed/Auto, or fullscreen).
  useLayoutEffect(() => {
    if (bookPages.length === 0) return
    const bookKey = `${book.id}:${book.contentVersion || 0}`

    if (prevBookKeyRef.current !== bookKey) {
      prevBookKeyRef.current = bookKey
      lastSyncedPagesRef.current = bookPages
      const savedAnchor = loadSavedPositionAnchor(book.id)
      if (savedAnchor) {
        const resolved = resolveBookmarkToPageIndex(savedAnchor, {
          chapters,
          bookPages,
          chapterStarts,
        })
        if (resolved >= 0) {
          const aligned = isTwoPage ? resolved - (resolved % 2) : resolved
          liveReadingAnchorRef.current = savedAnchor
          pendingRestoredPageRef.current = aligned
          if (aligned !== pageIndex) {
            setPageIndex(aligned)
          }
          return
        }
      }
      const clamped = Math.min(pageIndex, Math.max(0, bookPages.length - 1))
      const aligned = isTwoPage ? clamped - (clamped % 2) : clamped
      const pg = bookPages[aligned]
      if (pg) {
        liveReadingAnchorRef.current = buildBookmarkAnchorRecord({
          id: 'pos',
          pageIndex: aligned,
          chapterIndex: pg.chapter,
          chapter: chapters[pg.chapter],
          page: pg,
        })
      }
      return
    }

    if (lastSyncedPagesRef.current !== bookPages) {
      lastSyncedPagesRef.current = bookPages
      const anchor = liveReadingAnchorRef.current
      if (anchor) {
        const resolved = resolveBookmarkToPageIndex(anchor, {
          chapters,
          bookPages,
          chapterStarts,
        })
        if (resolved >= 0) {
          const aligned = isTwoPage ? resolved - (resolved % 2) : resolved
          pendingRestoredPageRef.current = aligned
          if (aligned !== pageIndex) {
            setPageIndex(aligned)
          }
          return
        }
      }
      const clamped = Math.min(pageIndex, Math.max(0, bookPages.length - 1))
      const aligned = isTwoPage ? clamped - (clamped % 2) : clamped
      pendingRestoredPageRef.current = aligned
      if (aligned !== pageIndex) {
        setPageIndex(aligned)
      }
    }
  }, [book.id, book.contentVersion, bookPages, chapters, chapterStarts, isTwoPage])

  // Keep liveReadingAnchorRef updated only when the user actually navigates to a new page
  useEffect(() => {
    if (bookPages.length === 0) return
    if (lastSyncedPagesRef.current !== bookPages) return
    if (pendingRestoredPageRef.current !== null) {
      if (safePageIndex === pendingRestoredPageRef.current) {
        pendingRestoredPageRef.current = null
      }
      return
    }
    const pg = bookPages[safePageIndex]
    if (!pg) return
    const nextAnchor = buildBookmarkAnchorRecord({
      id: 'pos',
      pageIndex: safePageIndex,
      chapterIndex: pg.chapter,
      chapter: chapters[pg.chapter],
      page: pg,
    })
    liveReadingAnchorRef.current = nextAnchor
    if (hasTurnedPage) {
      saveBookPositionAnchor(book.id, nextAnchor)
    }
  }, [book.id, safePageIndex, hasTurnedPage, chapters, bookPages])

  const hasQualifiedSession = sessionSeconds >= MIN_READING_SESSION_SECONDS

  function scrollToReaderAnchor(fragment) {
    if (!fragment) return false
    const container = spreadRef.current || articleRef.current
    if (!container) return false
    let targetEl = null
    for (const el of container.querySelectorAll('[data-epub-anchor]')) {
      if (el.getAttribute('data-epub-anchor') === fragment) {
        targetEl = el
        break
      }
    }
    if (!targetEl) return false
    try {
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' })
      targetEl.classList.add('reader-anchor-flash')
      setTimeout(() => targetEl.classList.remove('reader-anchor-flash'), 1100)
      return true
    } catch {
      return false
    }
  }

  function resolveInternalLinkDestination(link, sourceChIdx) {
    if (!link) return { targetChIdx: -1, targetPageIdx: -1 }
    const fragment = String(link.fragment || '').trim()
    let targetChIdx = -1

    if (
      Number.isInteger(link.targetChapterIndex) &&
      link.targetChapterIndex >= 0 &&
      link.targetChapterIndex < chapters.length
    ) {
      targetChIdx = link.targetChapterIndex
    }

    if (targetChIdx < 0 && link.targetPath) {
      const wanted = String(link.targetPath).toLowerCase()
      targetChIdx = chapters.findIndex(
        (ch) => String(ch?.sourcePath || '').toLowerCase() === wanted,
      )
      if (targetChIdx < 0) {
        const base = wanted.split('/').pop()
        const baseMatches = chapters
          .map((ch, i) => ({ ch, i }))
          .filter(({ ch }) => String(ch?.sourcePath || '').toLowerCase().split('/').pop() === base)
        if (baseMatches.length === 1) targetChIdx = baseMatches[0].i
      }
    }

    if (targetChIdx < 0 && !link.targetPath && fragment) {
      targetChIdx = sourceChIdx
    }

    if (targetChIdx < 0 && fragment) {
      const anyPageIdx = bookPages.findIndex(
        (pg) => Array.isArray(pg.anchorIds) && pg.anchorIds.includes(fragment),
      )
      if (anyPageIdx >= 0) {
        return { targetChIdx: bookPages[anyPageIdx].chapter, targetPageIdx: anyPageIdx }
      }
    }

    if (targetChIdx < 0) return { targetChIdx: -1, targetPageIdx: -1 }

    if (fragment) {
      const exactPageIdx = bookPages.findIndex(
        (pg) =>
          pg.chapter === targetChIdx &&
          Array.isArray(pg.anchorIds) &&
          pg.anchorIds.includes(fragment),
      )
      if (exactPageIdx >= 0) {
        return { targetChIdx, targetPageIdx: exactPageIdx }
      }
    }

    const startIdx = chapterStarts[targetChIdx]
    return {
      targetChIdx,
      targetPageIdx: typeof startIdx === 'number' && startIdx >= 0 ? startIdx : -1,
    }
  }

  function handleInternalLinkClick(event, link, sourceChIdx) {
    event.preventDefault()
    event.stopPropagation()
    const { targetPageIdx } = resolveInternalLinkDestination(link, sourceChIdx)
    if (targetPageIdx < 0) return

    setSelPopup(null)
    setOpenMenu(null)
    const alignedPage = isTwoPage ? targetPageIdx - (targetPageIdx % 2) : targetPageIdx
    const fragment = String(link.fragment || '').trim()
    setHasTurnedPage(true)

    if (alignedPage === safePageIndex) {
      if (fragment) {
        requestAnimationFrame(() => scrollToReaderAnchor(fragment))
      } else if (articleRef.current) {
        articleRef.current.scrollTop = 0
      }
      return
    }

    pendingAnchorScrollRef.current = fragment
    setPageIndex(alignedPage)
  }

  function getInternalLinkTooltip(link, sourceChIdx) {
    const { targetChIdx } = resolveInternalLinkDestination(link, sourceChIdx)
    if (targetChIdx < 0 || !chapters[targetChIdx]) return 'Jump to section'
    const parts = getChapterTocDisplayParts(
      chapters[targetChIdx],
      targetChIdx,
      usesCustomTocNumbering,
    )
    return link.fragment
      ? `Jump to ${parts.fullText} (#${link.fragment})`
      : `Jump to ${parts.fullText}`
  }

  function renderRichTextBlock(block, chIdx) {
    const segments = Array.isArray(block?.segments) ? block.segments : []
    if (segments.length === 0) return renderParagraph(String(block?.text || ''), chIdx)
    return segments.map((seg, sIdx) => {
      if (typeof seg === 'string') {
        return <Fragment key={sIdx}>{renderParagraph(seg, chIdx)}</Fragment>
      }
      if (seg && typeof seg === 'object' && seg.type === 'link') {
        const cls =
          seg.styleMode === 'standard'
            ? 'reader-internal-link is-standard'
            : 'reader-internal-link is-subtle'
        return (
          <a
            key={sIdx}
            href={seg.href || '#'}
            className={cls}
            title={getInternalLinkTooltip(seg, chIdx)}
            onClick={(event) => handleInternalLinkClick(event, seg, chIdx)}
          >
            {renderParagraph(String(seg.text || ''), chIdx)}
          </a>
        )
      }
      return null
    })
  }

  useEffect(() => {
    if (bookPages.length === 0) return
    const pendingFrag = pendingAnchorScrollRef.current
    if (pendingFrag) {
      pendingAnchorScrollRef.current = ''
      requestAnimationFrame(() => {
        if (!scrollToReaderAnchor(pendingFrag) && articleRef.current) {
          articleRef.current.scrollTop = 0
        }
      })
    } else if (articleRef.current) {
      articleRef.current.scrollTop = 0
    }
    if (hasTurnedPage) {
      saveBookPage(book.id, safePageIndex)
    }
  }, [book.id, safePageIndex, hasTurnedPage, bookPages.length])

  useEffect(() => {
    if (bookPages.length === 0) return
    if (!hasQualifiedSession && !hasTurnedPage) return
    saveBookPage(book.id, safePageIndex)
    const furthestVisible = Math.min(bookPages.length, safePageIndex + (rightPageIndex >= 0 ? 2 : 1))
    const pct = Math.round((furthestVisible / bookPages.length) * 100)
    onProgressRef.current?.(book.id, {
      progress: `${pct}%`,
      lastRead: todayIsoDate(),
      status: pct >= 100 ? 'Finished' : 'Reading',
    })
  }, [book.id, safePageIndex, rightPageIndex, bookPages.length, hasQualifiedSession, hasTurnedPage])

  useEffect(() => {
    const onKeyDown = (event) => {
      const tag = event.target?.tagName
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        event.target?.isContentEditable
      ) {
        return
      }
      if (event.key === 'ArrowLeft') {
        event.preventDefault()
        if (canPrevPage) {
          setHasTurnedPage(true)
          setPageIndex((idx) => {
            const base = isTwoPage ? idx - (idx % 2) : idx
            return Math.max(0, base - pageStep)
          })
        }
      } else if (event.key === 'ArrowRight') {
        event.preventDefault()
        if (canNextPage) {
          setHasTurnedPage(true)
          setPageIndex((idx) => {
            const base = isTwoPage ? idx - (idx % 2) : idx
            return base + pageStep < bookPages.length ? base + pageStep : base
          })
        }
      } else if (event.key === 'Escape') {
        if (showToc || sidePanel) {
          setShowToc(false)
          setSidePanel(null)
        } else if (fullscreen) {
          setFullscreen(false)
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [bookPages.length, pageStep, isTwoPage, canPrevPage, canNextPage, showToc, sidePanel, fullscreen])

  function toggleBookmark() {
    if (currentBookmark) {
      setAnnotations((prev) => ({
        ...prev,
        bookmarks: prev.bookmarks.filter((b) => b.id !== currentBookmark.id),
      }))
      return
    }
    const anchorRecord = buildBookmarkAnchorRecord({
      id: uid(),
      pageIndex: safePageIndex,
      chapterIndex: safeIndex,
      chapter,
      page: currentPage,
      createdAt: Date.now(),
    })
    setAnnotations((prev) => ({
      ...prev,
      bookmarks: [...prev.bookmarks, anchorRecord],
    }))
  }

  function removeBookmark(id) {
    setAnnotations((prev) => ({
      ...prev,
      bookmarks: prev.bookmarks.filter((b) => b.id !== id),
    }))
  }

  function goPrevPage() {
    if (!canPrevPage) return
    setHasTurnedPage(true)
    setPageIndex((idx) => {
      const base = isTwoPage ? idx - (idx % 2) : idx
      return Math.max(0, base - pageStep)
    })
  }

  function goNextPage() {
    if (!canNextPage) return
    setHasTurnedPage(true)
    setPageIndex((idx) => {
      const base = isTwoPage ? idx - (idx % 2) : idx
      return base + pageStep < bookPages.length ? base + pageStep : base
    })
  }

  function jumpToPage() {
    const target = parseInt(pageDraft, 10)
    if (Number.isFinite(target) && target >= 1) {
      const clamped = Math.min(target, bookPages.length) - 1
      setHasTurnedPage(true)
      setPageIndex(isTwoPage ? clamped - (clamped % 2) : clamped)
    }
    setPageDraft(null)
  }

  function getSelectionChapter(range) {
    let node = range?.commonAncestorContainer
    if (node && node.nodeType === 3) node = node.parentElement
    const article = node?.closest?.('[data-chapter-idx]')
    const parsed = article ? Number(article.getAttribute('data-chapter-idx')) : Number.NaN
    return Number.isInteger(parsed) ? parsed : safeIndex
  }

  function handleMouseUp() {
    const sel = window.getSelection()
    const container = spreadRef.current || articleRef.current
    if (!sel || sel.isCollapsed || !container) {
      setSelPopup(null)
      return
    }
    const range = sel.rangeCount ? sel.getRangeAt(0) : null
    if (!range || !container.contains(range.commonAncestorContainer)) {
      setSelPopup(null)
      return
    }
    const quote = sel.toString().trim()
    if (!quote) {
      setSelPopup(null)
      return
    }
    const rect = range.getBoundingClientRect()
    setSelPopup({
      quote,
      chapter: getSelectionChapter(range),
      x: Math.max(120, Math.min(rect.left + rect.width / 2, window.innerWidth - 140)),
      y: Math.max(rect.top - 52, 8),
    })
  }

  function cyclePaper() {
    setPaperId((prev) => {
      const idx = READER_PAPERS.findIndex((item) => item.id === prev)
      return READER_PAPERS[(idx + 1) % READER_PAPERS.length].id
    })
  }

  function getActiveSelectionInfo() {
    if (selPopup?.quote) {
      return { quote: selPopup.quote, chapter: selPopup.chapter ?? safeIndex }
    }
    const sel = window.getSelection()
    const container = spreadRef.current || articleRef.current
    if (!sel || sel.isCollapsed || !container || !sel.rangeCount) {
      return { quote: '', chapter: safeIndex }
    }
    const range = sel.getRangeAt(0)
    if (!container.contains(range.commonAncestorContainer)) {
      return { quote: '', chapter: safeIndex }
    }
    return { quote: sel.toString().trim(), chapter: getSelectionChapter(range) }
  }

  function addHighlight(colorId) {
    const { quote, chapter: targetCh } = getActiveSelectionInfo()
    if (!quote) return
    const color = HIGHLIGHT_COLORS.find((c) => c.id === colorId)
    const chPath = chapters[targetCh]?.sourcePath || ''
    setAnnotations((prev) => ({
      ...prev,
      highlights: [
        ...prev.highlights,
        {
          id: uid(),
          chapter: targetCh,
          ...(chPath ? { chapterPath: chPath } : {}),
          quote,
          color: color?.id ?? 'pink',
        },
      ],
    }))
    window.getSelection()?.removeAllRanges()
    setSelPopup(null)
    setOpenMenu(null)
  }

  function removeHighlight(id) {
    setAnnotations((prev) => ({
      ...prev,
      highlights: prev.highlights.filter((h) => h.id !== id),
    }))
  }

  function eraseSelectedHighlights() {
    const { quote, chapter: targetCh } = getActiveSelectionInfo()
    if (!quote) {
      setEraserMode((v) => !v)
      setOpenMenu(null)
      return
    }
    setAnnotations((prev) => ({
      ...prev,
      highlights: prev.highlights.filter((h) => {
        if (h.chapter !== targetCh) return true
        return !(h.quote.includes(quote) || quote.includes(h.quote))
      }),
    }))
    window.getSelection()?.removeAllRanges()
    setSelPopup(null)
    setOpenMenu(null)
  }

  function addNote() {
    const text = noteDraft.trim()
    if (!text || !noteQuote) return
    const targetCh = noteChapter ?? safeIndex
    const chPath = chapters[targetCh]?.sourcePath || ''
    setAnnotations((prev) => ({
      ...prev,
      notes: [
        ...prev.notes,
        {
          id: uid(),
          chapter: targetCh,
          ...(chPath ? { chapterPath: chPath } : {}),
          quote: noteQuote,
          text,
          createdAt: Date.now(),
        },
      ],
    }))
    setNoteDraft('')
    setNoteQuote(null)
    setNoteChapter(null)
    setSidePanel(null)
  }

  function pageContainsText(pg, needle) {
    const q = String(needle || '').trim()
    if (!pg || !q) return false
    const checkItems = (items) => {
      for (const blk of items || []) {
        if (typeof blk === 'string') {
          if (blk.includes(q)) return true
        } else if (blk && typeof blk === 'object') {
          if ((blk.type === 'rich-text' || blk.type === 'heading') && String(blk.text || '').includes(q)) {
            return true
          }
          if (blk.type === 'single-page' && checkItems(blk.items)) return true
        }
      }
      return false
    }
    return checkItems(pg.paragraphs)
  }

  function findPageIndexForAnnotation(chIdx, quoteText = '', fallbackPageIdx = -1) {
    if (Number.isInteger(chIdx) && chIdx >= 0 && chIdx < chapters.length) {
      if (quoteText && String(quoteText).trim().length >= 4) {
        const matchIdx = bookPages.findIndex(
          (pg) => pg.chapter === chIdx && pageContainsText(pg, quoteText),
        )
        if (matchIdx >= 0) return matchIdx
      }
      if (
        fallbackPageIdx >= 0 &&
        fallbackPageIdx < bookPages.length &&
        bookPages[fallbackPageIdx]?.chapter === chIdx
      ) {
        return fallbackPageIdx
      }
      const start = chapterStarts[chIdx]
      if (typeof start === 'number' && start >= 0) return start
    }
    if (fallbackPageIdx >= 0 && fallbackPageIdx < bookPages.length) {
      return fallbackPageIdx
    }
    return -1
  }

  function saveNoteEdit(id) {
    const text = editDraft.trim()
    if (!text) return
    setAnnotations((prev) => ({
      ...prev,
      notes: prev.notes.map((n) => (n.id === id ? { ...n, text } : n)),
    }))
    setEditingNoteId(null)
  }

  function removeNote(id) {
    setAnnotations((prev) => ({ ...prev, notes: prev.notes.filter((n) => n.id !== id) }))
  }

  function renderParagraph(text, chIdx) {
    const chHls = annotations.highlights.filter((h) => !h.unpinned && h.chapter === chIdx)
    const chNotes = annotations.notes.filter((n) => !n.unpinned && n.chapter === chIdx)
    const events = []
    chHls
      .filter((h) => h.quote && text.includes(h.quote))
      .forEach((h) => {
        const at = text.indexOf(h.quote)
        const color = HIGHLIGHT_COLORS.find((c) => c.id === h.color) ?? HIGHLIGHT_COLORS[0]
        events.push({
          at,
          end: at + h.quote.length,
          node: (
            <mark
              key={`h-${h.id}`}
              className={`hl-custom${eraserMode ? ' erasable' : ''}`}
              style={{ backgroundColor: color.bg }}
              title={eraserMode ? 'Click to erase highlight' : undefined}
              onClick={(event) => {
                if (!eraserMode) return
                event.stopPropagation()
                removeHighlight(h.id)
              }}
            >
              {h.quote}
            </mark>
          ),
        })
      })
    chNotes
      .filter((n) => n.quote && text.includes(n.quote))
      .forEach((n) => {
        const at = text.indexOf(n.quote)
        events.push({
          at,
          end: at + n.quote.length,
          node: <span key={`n-${n.id}`} className="note-quote">{n.quote}</span>,
        })
      })
    if (!events.length) return text
    events.sort((a, b) => a.at - b.at)
    const nodes = []
    let cursor = 0
    events.forEach((ev) => {
      if (ev.at < cursor) return
      if (ev.at > cursor) nodes.push(text.slice(cursor, ev.at))
      nodes.push(ev.node)
      cursor = ev.end
    })
    if (cursor < text.length) nodes.push(text.slice(cursor))
    return nodes
  }

  function renderBookPage(targetPageIdx, isPrimary = true) {
    const pg = bookPages[targetPageIdx]
    if (!pg) {
      return (
        <article
          className={`reader-page reader-page-blank${fixedPage ? ' fixed-page' : ''}`}
          style={{
            backgroundColor: paper.bg,
            color: paper.text,
            fontSize: `${fontSize}px`,
            fontFamily: font.family,
          }}
        >
          <p className="muted reader-end-mark">✦ End of book ✦</p>
        </article>
      )
    }

    const chIdx = pg.chapter
    const ch = chapters[chIdx]
    const blocks = pg.paragraphs ?? []
    const isSinglePage =
      Boolean(pg.isSinglePage) || (blocks.length === 1 && blocks[0]?.type === 'single-page')
    const fullImgOnly = !isSinglePage && blocks.length === 1 && isFullPageImageBlock(blocks[0], measuredDims)
    const isEndOfChapter = bookPages[targetPageIdx + 1]?.chapter !== chIdx
    const chHls = annotations.highlights.filter((h) => !h.unpinned && h.chapter === chIdx)
    const chNotes = annotations.notes.filter((n) => !n.unpinned && n.chapter === chIdx)

    return (
      <article
        ref={isPrimary ? articleRef : undefined}
        data-chapter-idx={chIdx}
        className={`reader-page${fixedPage ? ' fixed-page' : ''}${fullImgOnly ? ' full-img-page' : ''}${isSinglePage ? ' single-page-locked' : ''}`}
        style={{
          backgroundColor: paper.bg,
          color: paper.text,
          fontSize: `${fontSize}px`,
          fontFamily: font.family,
        }}
        onMouseUp={handleMouseUp}
      >
        <header ref={isPrimary ? headerRef : undefined} className="reader-header">
          <div className="reader-header-top">
            <p className="reader-book-label">{book.title}</p>
            <span className="reader-page-num">p. {targetPageIdx + 1}</span>
          </div>
          <h2>{ch?.title}</h2>
          {isPrimary && eraserMode && (
            <div className="eraser-banner">
              <span>Eraser active — click any highlight to remove it</span>
              <button
                type="button"
                className="pixel-btn mini-btn"
                onClick={() => setEraserMode(false)}
              >
                Done
              </button>
            </div>
          )}
        </header>

        {isSinglePage ? (
          <SinglePageViewport
            items={blocks[0]?.type === 'single-page' ? blocks[0].items : blocks}
            bookTitle={book.title}
            chIdx={chIdx}
            pageId={blocks[0]?.type === 'single-page' ? blocks[0].pageId || '' : ''}
            renderParagraph={renderParagraph}
            renderRichTextBlock={renderRichTextBlock}
            fontSize={fontSize}
            fontId={fontId}
          />
        ) : (
          blocks.map((block, idx) => {
            if (block && typeof block === 'object' && block.type === 'page-break') {
              return null
            }
            if (block && typeof block === 'object' && block.type === 'anchor') {
              return (
                <span
                  key={idx}
                  className="reader-anchor-pin"
                  data-epub-anchor={block.id}
                  aria-hidden="true"
                />
              )
            }
            if (block && typeof block === 'object' && block.type === 'rich-text') {
              const plainText = String(block.text || '')
              const pNotes = chNotes.filter((n) => n.quote && plainText.includes(n.quote))
              const tagLower = String(block.tag || 'p').toLowerCase()
              const alignClass =
                block.align === 'left'
                  ? 'reader-align-left'
                  : block.align === 'right'
                    ? 'reader-align-right'
                    : block.align === 'center'
                      ? 'reader-align-center'
                      : undefined
              const anchorAttr = block.anchorIds?.[0] || undefined
              const contentEl = /^h[1-4]$/.test(tagLower) ? (
                <h3 className={alignClass} data-epub-anchor={anchorAttr}>
                  {renderRichTextBlock(block, chIdx)}
                </h3>
              ) : tagLower === 'blockquote' ? (
                <blockquote className={alignClass} data-epub-anchor={anchorAttr}>
                  {renderRichTextBlock(block, chIdx)}
                </blockquote>
              ) : (
                <p className={alignClass} data-epub-anchor={anchorAttr}>
                  {renderRichTextBlock(block, chIdx)}
                </p>
              )
              return (
                <Fragment key={idx}>
                  {contentEl}
                  {showUserNotes &&
                    pNotes.map((n) => (
                      <aside
                        key={n.id}
                        className="reader-note user-note"
                        onContextMenu={(e) => {
                          e.preventDefault()
                          const x = Math.min(e.clientX, Math.max(8, window.innerWidth - 160))
                          const y = Math.min(e.clientY, Math.max(8, window.innerHeight - 104))
                          setNoteMenu({ x, y, note: n })
                        }}
                      >
                        ♥ {n.text}
                      </aside>
                    ))}
                </Fragment>
              )
            }
            if (block && typeof block === 'object' && block.type === 'heading') {
              const text = String(block.text || '').trim()
              if (!text) return null
              return <h3 key={idx}>{renderParagraph(text, chIdx)}</h3>
            }
            if (block && typeof block === 'object' && block.type === 'image') {
              const fullImg = isFullPageImageBlock(block, measuredDims)
              const alignClass =
                block.align === 'left'
                  ? ' align-left'
                  : block.align === 'right'
                    ? ' align-right'
                    : block.align === 'center'
                      ? ' align-center'
                      : ''
              const customMaxH =
                Number.isFinite(Number(block.maxHeightPct)) && Number(block.maxHeightPct) >= 15
                  ? `${Math.min(96, Math.round(Number(block.maxHeightPct)))}vh`
                  : undefined
              return (
                <figure
                  key={idx}
                  className={`reader-figure${fullImg ? ' full-page-figure' : ' inline-banner-figure'}${alignClass}`}
                >
                  <img
                    src={block.src}
                    alt={block.alt || `${book.title} illustration`}
                    className={`reader-img${fullImg ? ' full-page-img' : ' inline-banner-img'}`}
                    style={customMaxH && !fullImg ? { maxHeight: customMaxH } : undefined}
                    loading="lazy"
                  />
                  {block.alt && !fullImg && (
                    <figcaption className="muted reader-caption">{block.alt}</figcaption>
                  )}
                </figure>
              )
            }
            const text = String(block ?? '')
            const pNotes = chNotes.filter((n) => n.quote && text.includes(n.quote))
            return (
              <Fragment key={idx}>
                <p>{renderParagraph(text, chIdx)}</p>
                {showUserNotes &&
                  pNotes.map((n) => (
                    <aside
                      key={n.id}
                      className="reader-note user-note"
                      onContextMenu={(e) => {
                        e.preventDefault()
                        const x = Math.min(e.clientX, Math.max(8, window.innerWidth - 160))
                        const y = Math.min(e.clientY, Math.max(8, window.innerHeight - 104))
                        setNoteMenu({ x, y, note: n })
                      }}
                    >
                      ♥ {n.text}
                    </aside>
                  ))}
              </Fragment>
            )
          })
        )}

        {!fixedPage && isEndOfChapter && ch?.highlight && (
          <p>
            <mark className="hl-pink">{ch.highlight}</mark>
          </p>
        )}

        {!fixedPage && isEndOfChapter && chHls.length > 0 && (
          <div className="chapter-hls">
            {chHls.map((h) => {
              const color = HIGHLIGHT_COLORS.find((c) => c.id === h.color)
              return (
                <span key={h.id} className="chapter-hl" style={{ borderColor: color?.bg }}>
                  “{h.quote.length > 60 ? `${h.quote.slice(0, 60)}…` : h.quote}”
                </span>
              )
            })}
          </div>
        )}

        {!fixedPage && isEndOfChapter && ch?.note && (
          <aside className="reader-note">♥ Note: “{ch.note}”</aside>
        )}

        {!fixedPage && isEndOfChapter && showUserNotes && chNotes.some((n) => !n.quote) && (
          <div className="chapter-notes">
            {chNotes
              .filter((n) => !n.quote)
              .map((n) => (
                <aside
                  key={n.id}
                  className="reader-note user-note"
                  onContextMenu={(e) => {
                    e.preventDefault()
                    const x = Math.min(e.clientX, Math.max(8, window.innerWidth - 160))
                    const y = Math.min(e.clientY, Math.max(8, window.innerHeight - 104))
                    setNoteMenu({ x, y, note: n })
                  }}
                >
                  ♥ {n.text}
                </aside>
              ))}
          </div>
        )}
      </article>
    )
  }

  return (
    <div className={fullscreen ? 'reader-fullscreen' : undefined}>
      <PixelWindow
        title={`${book.id}.epub`}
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
        <div className="reader-controls">
          <div className="tool-group">
            <button
              type="button"
              className="pixel-btn"
              onClick={() => {
                setFullscreen(false)
                onBack()
              }}
            >
              ← Shelves
            </button>
          <button
            type="button"
            className="pixel-btn"
            aria-pressed={showToc}
            onClick={() => {
              setShowToc((open) => !open)
              setOpenMenu(null)
              setSidePanel(null)
            }}
          >
            Chapters ({chapters.length})
          </button>
        </div>

        <div className="reader-center-meta">
          <button
            type="button"
            className="pixel-btn reader-timer-pill"
            aria-pressed={timerPaused}
            title={
              timerPaused
                ? 'Resume reading timer'
                : sessionSeconds < MIN_READING_SESSION_SECONDS
                  ? "Pause reading timer (sessions under 10s aren't logged)"
                  : 'Pause reading timer'
            }
            onClick={() => setTimerPaused((paused) => !paused)}
          >
            <PixelHourglass />
            <span className="reader-timer-text">{formatTimer(sessionSeconds)}</span>
            <span className="reader-timer-state" aria-hidden="true">
              {timerPaused ? '▶' : '⏸'}
            </span>
          </button>
        </div>

        <div className="tool-group reader-right-tools">
          <span className="reader-size-controls" role="group" aria-label="Text size">
            <button
              type="button"
              className="pixel-btn"
              disabled={fontSize <= 14}
              onClick={() => setFontSize((size) => Math.max(14, size - 2))}
              aria-label="Decrease text size"
            >
              A-
            </button>
            <span className="muted reader-size">{fontSize}px</span>
            <button
              type="button"
              className="pixel-btn"
              disabled={fontSize >= 28}
              onClick={() => setFontSize((size) => Math.min(28, size + 2))}
              aria-label="Increase text size"
            >
              A+
            </button>
          </span>

          <button
            type="button"
            className="pixel-btn"
            onClick={cyclePaper}
            aria-label={`Page color: ${paper.label} — click to change`}
            title="Switch page color"
          >
            {paper.label}
          </button>

          <button
            type="button"
            className="pixel-btn"
            aria-pressed={fixedPage}
            onClick={() => setFixedPage((v) => !v)}
            title={fixedPage ? 'Switch to auto page height' : 'Keep every page a fixed size'}
          >
            {fixedPage ? 'Fixed' : 'Auto'}
          </button>

          <button
            type="button"
            className="pixel-btn"
            aria-pressed={twoPage}
            onClick={() => setTwoPage((v) => !v)}
            title={twoPage ? 'Switch to single page' : 'Open two pages side by side like a book'}
          >
            {twoPage ? '2 Pages' : '1 Page'}
          </button>
        </div>
      </div>

      <div className="reader-layout">
        {(showToc || sidePanel) && (
          <div
            className="reader-drawer-scrim"
            aria-hidden="true"
            onClick={() => {
              setShowToc(false)
              setSidePanel(null)
            }}
          />
        )}

        {showToc && (
          <aside
            className="toc-drawer reader-overlay-drawer is-left"
            aria-label="Table of contents"
          >
            <div className="annot-head">
              <p className="toc-heading">Chapters ({chapters.length})</p>
              <button
                type="button"
                className="pixel-btn annot-close"
                onClick={() => setShowToc(false)}
                aria-label="Close chapters"
              >
                ×
              </button>
            </div>
            <div className="toc-scroll-list">
              {chapters.map((item, idx) => {
                const tocParts = getChapterTocDisplayParts(item, idx, usesCustomTocNumbering)
                return (
                  <button
                    key={`${idx}-${item.title}`}
                    type="button"
                    className="pixel-btn toc-item"
                    aria-pressed={idx === safeIndex}
                    title={tocParts.fullText}
                    onClick={() => {
                      const rawTarget = Math.max(0, chapterStarts[idx])
                      setHasTurnedPage(true)
                      setPageIndex(isTwoPage ? rawTarget - (rawTarget % 2) : rawTarget)
                      setShowToc(false)
                    }}
                  >
                    {tocParts.prefix && <span className="toc-item-num">{tocParts.prefix}</span>}
                    <span className="toc-item-title">{tocParts.title}</span>
                  </button>
                )
              })}
            </div>
          </aside>
        )}

        {sidePanel === 'notes' && (
          <aside
            className="toc-drawer annot-drawer reader-overlay-drawer is-right"
            aria-label="Notes"
          >
            <div className="annot-head">
              <p className="toc-heading">♥ Notes</p>
              <button
                type="button"
                className="pixel-btn annot-close"
                onClick={() => setSidePanel(null)}
                aria-label="Close notes"
              >
                ×
              </button>
            </div>

            <div className="note-compose">
              <p className="menu-label">
                {noteQuote
                  ? `New note on “${noteQuote.length > 60 ? `${noteQuote.slice(0, 60)}…` : noteQuote}”`
                  : `New note on “${chapter?.title ?? 'this chapter'}”`}
              </p>
              {noteQuote && (
                <button
                  type="button"
                  className="pixel-btn annot-clear-quote"
                  onClick={() => setNoteQuote(null)}
                >
                  Detach quote
                </button>
              )}
              {noteQuote ? (
                <>
                  <textarea
                    className="pixel-input note-textarea"
                    rows={3}
                    placeholder="Write a note…"
                    value={noteDraft}
                    onChange={(e) => setNoteDraft(e.target.value)}
                  />
                  <button type="button" className="pixel-btn" onClick={addNote}>
                    ♥ Save note
                  </button>
                </>
              ) : (
                <p className="muted">
                  Notes must be attached to a sentence — select text in the book,
                  then choose ♥ Note.
                </p>
              )}
            </div>

            <div className="annot-list">
              {annotations.notes.length === 0 && (
                <p className="muted">No notes yet — write one above.</p>
              )}
              {[...annotations.notes]
                .sort((a, b) => b.createdAt - a.createdAt)
                .map((n) => {
                  const isUnpinned = Boolean(n.unpinned)
                  const chTitle = isUnpinned
                    ? n.originalChapterTitle || chapters[n.chapter]?.title || 'Edited passage'
                    : chapters[n.chapter]?.title ?? `Chapter ${n.chapter + 1}`
                  const targetPage = isUnpinned
                    ? -1
                    : findPageIndexForAnnotation(n.chapter, n.quote)
                  const editing = editingNoteId === n.id
                  return (
                    <div key={n.id} className={`annot-item${isUnpinned ? ' is-unpinned' : ''}`}>
                      <p className="annot-meta">
                        {chTitle}
                        {!isUnpinned && n.chapter === safeIndex && ' · current'}
                        {isUnpinned && (
                          <span className="annot-unpinned-badge">Unpinned — text edited</span>
                        )}
                        {n.quote && (
                          <span className="annot-quote">
                            {' '}
                            on “{n.quote.length > 50 ? `${n.quote.slice(0, 50)}…` : n.quote}”
                          </span>
                        )}
                      </p>
                      {editing ? (
                        <>
                          <textarea
                            className="pixel-input note-textarea"
                            rows={2}
                            value={editDraft}
                            onChange={(e) => setEditDraft(e.target.value)}
                          />
                          <div className="tool-group">
                            <button
                              type="button"
                              className="pixel-btn"
                              onClick={() => saveNoteEdit(n.id)}
                            >
                              ♥ Save
                            </button>
                            <button
                              type="button"
                              className="pixel-btn"
                              onClick={() => setEditingNoteId(null)}
                            >
                              Cancel
                            </button>
                          </div>
                        </>
                      ) : (
                        <>
                          <p className="annot-text">{n.text}</p>
                          <div className="tool-group">
                            {!isUnpinned && targetPage >= 0 && (
                              <button
                                type="button"
                                className="pixel-btn"
                                onClick={() => {
                                  setHasTurnedPage(true)
                                  setPageIndex(isTwoPage ? targetPage - (targetPage % 2) : targetPage)
                                  setSidePanel(null)
                                }}
                              >
                                Go to page
                              </button>
                            )}
                            <button
                              type="button"
                              className="pixel-btn"
                              onClick={() => {
                                setEditingNoteId(n.id)
                                setEditDraft(n.text)
                              }}
                            >
                              ♥ Edit
                            </button>
                            <button
                              type="button"
                              className="pixel-btn"
                              onClick={() => removeNote(n.id)}
                            >
                              Delete
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  )
                })}
            </div>
          </aside>
        )}

        {sidePanel === 'highlights' && (
          <aside
            className="toc-drawer annot-drawer reader-overlay-drawer is-right"
            aria-label="Highlights"
          >
            <div className="annot-head">
              <p className="toc-heading">Highlights</p>
              <button
                type="button"
                className="pixel-btn annot-close"
                onClick={() => setSidePanel(null)}
                aria-label="Close highlights"
              >
                ×
              </button>
            </div>
            <div className="annot-list">
              {annotations.highlights.length === 0 && (
                <p className="muted">
                  No highlights yet — select text in the book, then pick a color.
                </p>
              )}
              {[...annotations.highlights]
                .sort((a, b) => b.id.localeCompare(a.id))
                .map((h) => {
                  const color = HIGHLIGHT_COLORS.find((c) => c.id === h.color)
                  const isUnpinned = Boolean(h.unpinned)
                  const chTitle = isUnpinned
                    ? h.originalChapterTitle || chapters[h.chapter]?.title || 'Edited passage'
                    : chapters[h.chapter]?.title ?? `Chapter ${h.chapter + 1}`
                  const targetPage = isUnpinned
                    ? -1
                    : findPageIndexForAnnotation(h.chapter, h.quote)
                  return (
                    <div key={h.id} className={`annot-item${isUnpinned ? ' is-unpinned' : ''}`}>
                      <p className="annot-meta">
                        <span
                          className="hl-dot"
                          style={{ backgroundColor: color?.bg ?? '#eee' }}
                        />
                        {chTitle}
                        {!isUnpinned && h.chapter === safeIndex && ' · current'}
                        {isUnpinned && (
                          <span className="annot-unpinned-badge">Unpinned — text edited</span>
                        )}
                      </p>
                      <p className="annot-text">“{h.quote}”</p>
                      <div className="tool-group">
                        {!isUnpinned && targetPage >= 0 && (
                          <button
                            type="button"
                            className="pixel-btn"
                            onClick={() => {
                              setHasTurnedPage(true)
                              setPageIndex(isTwoPage ? targetPage - (targetPage % 2) : targetPage)
                              setSidePanel(null)
                            }}
                          >
                            Go to page
                          </button>
                        )}
                        <button
                          type="button"
                          className="pixel-btn"
                          onClick={() => removeHighlight(h.id)}
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  )
                })}
            </div>
          </aside>
        )}

        {sidePanel === 'bookmarks' && (
          <aside
            className="toc-drawer annot-drawer reader-overlay-drawer is-right"
            aria-label="Bookmarks"
          >
            <div className="annot-head">
              <p className="toc-heading">Bookmarks</p>
              <button
                type="button"
                className="pixel-btn annot-close"
                onClick={() => setSidePanel(null)}
                aria-label="Close bookmarks"
              >
                ×
              </button>
            </div>
            <button
              type="button"
              className="pixel-btn"
              onClick={toggleBookmark}
            >
              {currentBookmark ? '× Remove this page bookmark' : '♥ Bookmark this page'}
            </button>
            <div className="annot-list">
              {resolvedBookmarks.length === 0 && (
                <p className="muted">
                  No bookmarks yet — save any page to jump right back to it.
                </p>
              )}
              {[...resolvedBookmarks]
                .sort((a, b) => {
                  const pa = a.resolvedPageIndex >= 0 ? a.resolvedPageIndex : Number.MAX_SAFE_INTEGER
                  const pb = b.resolvedPageIndex >= 0 ? b.resolvedPageIndex : Number.MAX_SAFE_INTEGER
                  return pa - pb
                })
                .map(({ bookmark: bm, resolvedPageIndex }) => {
                  const isUnpinned = Boolean(bm.unpinned)
                  const isOnScreen =
                    !isUnpinned &&
                    resolvedPageIndex >= 0 &&
                    (resolvedPageIndex === safePageIndex ||
                      (rightPageIndex >= 0 && resolvedPageIndex === rightPageIndex))
                  const livePageObj =
                    resolvedPageIndex >= 0 ? bookPages[resolvedPageIndex] : null
                  const liveChTitle =
                    (livePageObj && chapters[livePageObj.chapter]?.title) ||
                    bm.chapterTitle ||
                    'Bookmark'
                  const previewSnippet = (bm.snippet || bm.anchorSnippet || '').trim()
                  return (
                    <div key={bm.id} className={`annot-item${isUnpinned ? ' is-unpinned' : ''}`}>
                      <p className="annot-meta">
                        {!isUnpinned && resolvedPageIndex >= 0
                          ? `Page ${resolvedPageIndex + 1} · `
                          : ''}
                        {liveChTitle}
                        {isOnScreen && ' · current'}
                        {isUnpinned && (
                          <span className="annot-unpinned-badge">Unpinned — text edited</span>
                        )}
                      </p>
                      {previewSnippet && (
                        <p className="annot-text">
                          “{previewSnippet.length > 72 ? `${previewSnippet.slice(0, 72)}…` : `${previewSnippet}…`}”
                        </p>
                      )}
                      <div className="tool-group">
                        {!isUnpinned && resolvedPageIndex >= 0 && (
                          <button
                            type="button"
                            className="pixel-btn"
                            onClick={() => {
                              setHasTurnedPage(true)
                              setPageIndex(
                                isTwoPage
                                  ? resolvedPageIndex - (resolvedPageIndex % 2)
                                  : resolvedPageIndex,
                              )
                              setSidePanel(null)
                            }}
                          >
                            Go to page
                          </button>
                        )}
                        <button
                          type="button"
                          className="pixel-btn"
                          onClick={() => removeBookmark(bm.id)}
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  )
                })}
            </div>
          </aside>
        )}

        {chapter ? (
          <div
            ref={spreadRef}
            className={`reader-spread${isTwoPage ? ' two-page-spread' : ''}${fixedPage ? ' fixed-spread' : ''}`}
          >
            {renderBookPage(safePageIndex, true)}
            {isTwoPage && renderBookPage(rightPageIndex, false)}
          </div>
        ) : (
          <p className="muted">No chapters added yet for this book.</p>
        )}
      </div>

      {chapter && (
        <div className="reader-footer">
          <div className="reader-footer-tools" onClick={(e) => e.stopPropagation()}>
            <div className="menu-wrap">
              <button
                type="button"
                className="pixel-btn icon-btn"
                aria-pressed={openMenu === 'notes'}
                aria-expanded={openMenu === 'notes'}
                aria-label="Notes"
                title="Notes"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setOpenMenu((m) => (m === 'notes' ? null : 'notes'))
                  setShowToc(false)
                }}
              >
                <PixelNotebook />
              </button>
              {openMenu === 'notes' && (
                <div className="menu-pop" onMouseDown={(e) => e.preventDefault()}>
                  <button
                    type="button"
                    className="pixel-btn menu-item"
                    onClick={() => {
                      const { quote, chapter: targetCh } = getActiveSelectionInfo()
                      if (quote) {
                        setNoteQuote(quote)
                        setNoteChapter(targetCh)
                        window.getSelection()?.removeAllRanges()
                        setSelPopup(null)
                      }
                      setOpenMenu(null)
                      setShowToc(false)
                      setSidePanel('notes')
                    }}
                  >
                    ♥ New note
                  </button>
                  <button
                    type="button"
                    className="pixel-btn menu-item"
                    onClick={() => {
                      setOpenMenu(null)
                      setShowToc(false)
                      setSidePanel('notes')
                    }}
                  >
                    View all notes ({annotations.notes.length})
                  </button>
                </div>
              )}
            </div>

            <div className="menu-wrap">
              <button
                type="button"
                className="pixel-btn icon-btn"
                aria-pressed={openMenu === 'highlights'}
                aria-expanded={openMenu === 'highlights'}
                aria-label="Highlights"
                title="Highlights"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setOpenMenu((m) => (m === 'highlights' ? null : 'highlights'))
                  setShowToc(false)
                }}
              >
                <PixelHighlighter />
              </button>
              {openMenu === 'highlights' && (
                <div className="menu-pop" onMouseDown={(e) => e.preventDefault()}>
                  <p className="menu-label">Highlight colors</p>
                  <div className="hl-color-row">
                    {HIGHLIGHT_COLORS.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        className="hl-swatch"
                        style={{ backgroundColor: c.bg }}
                        title={c.label}
                        aria-label={`Highlight ${c.label}`}
                        onClick={() => {
                          setEraserMode(false)
                          addHighlight(c.id)
                        }}
                      />
                    ))}
                    <button
                      type="button"
                      className={`hl-swatch hl-eraser-swatch${eraserMode ? ' active' : ''}`}
                      title={eraserMode ? 'Turn off highlight eraser' : 'Erase highlight'}
                      aria-label="Highlight eraser"
                      aria-pressed={eraserMode}
                      onClick={eraseSelectedHighlights}
                    >
                      ⌫
                    </button>
                  </div>
                  <p className="menu-hint">Select text first, or click ⌫ to erase highlights</p>
                  <button
                    type="button"
                    className="pixel-btn menu-item"
                    aria-pressed={eraserMode}
                    onClick={() => {
                      setEraserMode((v) => !v)
                      setOpenMenu(null)
                    }}
                  >
                    ⌫ {eraserMode ? 'Turn off Highlight Eraser' : 'Highlight Eraser'}
                  </button>
                  <button
                    type="button"
                    className="pixel-btn menu-item"
                    onClick={() => {
                      setOpenMenu(null)
                      setShowToc(false)
                      setSidePanel('highlights')
                    }}
                  >
                    View all highlights ({annotations.highlights.length})
                  </button>
                </div>
              )}
            </div>
            <div className="menu-wrap">
              <button
                type="button"
                className="pixel-btn icon-btn"
                aria-pressed={openMenu === 'bookmarks' || Boolean(currentBookmark)}
                aria-expanded={openMenu === 'bookmarks'}
                aria-label="Bookmarks"
                title={currentBookmark ? 'Page bookmarked' : 'Bookmarks'}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setOpenMenu((m) => (m === 'bookmarks' ? null : 'bookmarks'))
                  setShowToc(false)
                }}
              >
                <PixelBookmark active={Boolean(currentBookmark)} />
              </button>
              {openMenu === 'bookmarks' && (
                <div className="menu-pop" onMouseDown={(e) => e.preventDefault()}>
                  <button
                    type="button"
                    className="pixel-btn menu-item"
                    onClick={() => {
                      toggleBookmark()
                      setOpenMenu(null)
                    }}
                  >
                    {currentBookmark ? '× Remove bookmark' : '♥ Bookmark page'}
                  </button>
                  <button
                    type="button"
                    className="pixel-btn menu-item"
                    onClick={() => {
                      setOpenMenu(null)
                      setShowToc(false)
                      setSidePanel('bookmarks')
                    }}
                  >
                    View bookmarks ({annotations.bookmarks.length})
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="reader-footer-pages">
            <button
              type="button"
              className="pixel-btn"
              disabled={!canPrevPage}
              aria-label="Previous page"
              onClick={goPrevPage}
            >
              ←
            </button>
            <input
              type="text"
              inputMode="numeric"
              className="pixel-input reader-page-input"
              aria-label="Go to page"
              placeholder={`0/${bookPages.length}`}
              value={
                pageDraft ??
                (rightPageIndex >= 0
                  ? `${safePageIndex + 1}–${rightPageIndex + 1}`
                  : String(safePageIndex + 1))
              }
              onFocus={() => setPageDraft(String(safePageIndex + 1))}
              onChange={(event) => setPageDraft(event.target.value)}
              onBlur={jumpToPage}
              onKeyDown={(event) => {
                if (event.key === 'Enter') event.currentTarget.blur()
              }}
            />
            <span className="muted reader-page-total">/ {bookPages.length}</span>
            <button
              type="button"
              className="pixel-btn"
              disabled={!canNextPage}
              aria-label="Next page"
              onClick={goNextPage}
            >
              →
            </button>
          </div>

          <div className="reader-footer-right">
            <button
              type="button"
              className="pixel-btn reader-corner-btn"
              aria-pressed={showUserNotes}
              onClick={() => setShowUserNotes((v) => !v)}
            >
              {showUserNotes ? 'Hide notes' : 'View notes'}
            </button>
          </div>
        </div>
      )}

      {noteMenu && (
        <>
          <div
            className="note-ctx-backdrop"
            onClick={() => setNoteMenu(null)}
            onContextMenu={(e) => {
              e.preventDefault()
              setNoteMenu(null)
            }}
          />
          <div
            className="note-ctx"
            style={{ left: noteMenu.x, top: noteMenu.y }}
          >
            <button
              type="button"
              className="pixel-btn menu-item"
              onClick={() => {
                setEditingNoteId(noteMenu.note.id)
                setEditDraft(noteMenu.note.text)
                setSidePanel('notes')
                setNoteMenu(null)
              }}
            >
              ♥ Edit note
            </button>
            <button
              type="button"
              className="pixel-btn menu-item"
              onClick={() => {
                removeNote(noteMenu.note.id)
                setNoteMenu(null)
              }}
            >
              Delete note
            </button>
          </div>
        </>
      )}

      {selPopup && (
        <div
          className="hl-popup"
          style={{ left: selPopup.x, top: selPopup.y }}
          onMouseDown={(e) => e.preventDefault()}
        >
          {HIGHLIGHT_COLORS.map((c) => (
            <button
              key={c.id}
              type="button"
              className="hl-swatch"
              style={{ backgroundColor: c.bg }}
              title={`Highlight ${c.label}`}
              aria-label={`Highlight ${c.label}`}
              onClick={() => {
                setEraserMode(false)
                addHighlight(c.id)
              }}
            />
          ))}
          <button
            type="button"
            className="hl-swatch hl-eraser-swatch"
            title="Erase highlight on selected text"
            aria-label="Erase highlight"
            onClick={eraseSelectedHighlights}
          >
            ⌫
          </button>
          <button
            type="button"
            className="pixel-btn hl-note-btn"
            onClick={() => {
              setNoteQuote(selPopup.quote)
              setNoteChapter(selPopup.chapter ?? safeIndex)
              window.getSelection()?.removeAllRanges()
              setSelPopup(null)
              setSidePanel('notes')
            }}
          >
            ♥ Note
          </button>
        </div>
      )}

      </PixelWindow>
    </div>
  )
}
