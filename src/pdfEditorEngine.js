/**
 * Client-side PDF Editor engine powered by `pdf-lib` + `pdfjs-dist`.
 * Uses standard static ES imports so Vite/Netlify builds with zero dynamic fetch errors.
 */

import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib'
import { slugifyFileBase } from './converterEngine.js'
import {
  openPdfDocumentFromSource,
  pdfSourceToBytes,
  renderFirstPageThumbnail,
} from './pdfEngine.js'

export const PDF_HIGHLIGHT_SWATCHES = [
  { id: 'pink', label: 'Pastel Pink', hex: '#f4a8c8' },
  { id: 'yellow', label: 'Butter Yellow', hex: '#ffe885' },
  { id: 'mint', label: 'Matcha Mint', hex: '#a8e6c1' },
  { id: 'sky', label: 'Cloud Blue', hex: '#a8d6ff' },
  { id: 'lavender', label: 'Lavender', hex: '#d3b5f8' },
]

export const PDF_INK_SWATCHES = [
  { id: 'plum', label: 'Plum Ink', hex: '#4a2436' },
  { id: 'black', label: 'Black', hex: '#1c1820' },
  { id: 'rose', label: 'Rose Berry', hex: '#d45584' },
  { id: 'blue', label: 'Cobalt Blue', hex: '#3868b8' },
  { id: 'green', label: 'Forest Mint', hex: '#2e7d57' },
  { id: 'gold', label: 'Warm Gold', hex: '#b57b24' },
]

export const PDF_STROKE_WIDTHS = [
  { id: 'thin', label: 'Thin', value: 2 },
  { id: 'medium', label: 'Medium', value: 4 },
  { id: 'bold', label: 'Bold', value: 7 },
]

const uid = (prefix) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`

function hexToPdfRgb(hex, fallback = [74 / 255, 36 / 255, 54 / 255]) {
  if (typeof hex !== 'string' || !/^#[0-9a-f]{6}$/i.test(hex.trim())) {
    return rgb(fallback[0], fallback[1], fallback[2])
  }
  const h = hex.trim()
  return rgb(
    parseInt(h.slice(1, 3), 16) / 255,
    parseInt(h.slice(3, 5), 16) / 255,
    parseInt(h.slice(5, 7), 16) / 255,
  )
}

function sanitizeWinAnsiText(str) {
  return String(str ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[–—]/g, '-')
    .replace(/…/g, '...')
    .replace(/[•◦▪▫]/g, '-')
    .replace(/[^\x20-\x7E\xA0-\xFF\n]/g, '')
}

function stripPdfExt(name) {
  return (
    String(name || '')
      .replace(/\.pdf$/i, '')
      .replace(/[_-]+/g, ' ')
      .trim() || 'Edited PDF'
  )
}

function bytesToPdfDataUrl(bytes) {
  const chunkSize = 0x4000
  const chunks = []
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize)
    chunks.push(String.fromCharCode.apply(null, slice))
  }
  return `data:application/pdf;base64,${btoa(chunks.join(''))}`
}

function yieldFrame() {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

function normalizeRotation(angle) {
  return ((Math.round(Number(angle) || 0) % 360) + 360) % 360
}

async function renderThumbForPage(pdfDoc, pageIndex, extraRotation = 0) {
  if (typeof document === 'undefined' || !pdfDoc) return ''
  let page = null
  try {
    page = await pdfDoc.getPage(pageIndex + 1)
    const totalRot = normalizeRotation((page.rotate || 0) + extraRotation)
    const base = page.getViewport({ scale: 1, rotation: totalRot })
    const scale = Math.min(160 / Math.max(1, base.width), 220 / Math.max(1, base.height), 1.5)
    const viewport = page.getViewport({ scale: Math.max(0.18, scale), rotation: totalRot })
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(viewport.width))
    canvas.height = Math.max(1, Math.round(viewport.height))
    const ctx = canvas.getContext('2d')
    if (!ctx) return ''
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    await page.render({ canvas, viewport, background: '#ffffff' }).promise
    return canvas.toDataURL('image/jpeg', 0.78)
  } catch {
    return ''
  } finally {
    try {
      page?.cleanup?.()
    } catch {
      /* Ignore cleanup errors. */
    }
  }
}

export async function loadEditablePdfSource({
  file = null,
  pdfSource = null,
  fileName = 'document.pdf',
  fallbackTitle = '',
  fallbackAuthor = '',
  onProgress,
}) {
  let bytes = null
  let resolvedFileName = fileName

  if (file) {
    const lower = (file.name || '').toLowerCase()
    if (file.type !== 'application/pdf' && !lower.endsWith('.pdf')) {
      throw new Error('Please choose a valid .pdf file.')
    }
    const buf = await file.arrayBuffer()
    if (!buf || buf.byteLength === 0) {
      throw new Error('The selected PDF file is empty.')
    }
    bytes = new Uint8Array(buf)
    resolvedFileName = file.name || resolvedFileName
  } else if (pdfSource) {
    bytes = await pdfSourceToBytes(pdfSource)
  }

  if (!bytes || bytes.byteLength === 0) {
    throw new Error('PDF file data is missing or empty.')
  }

  onProgress?.({ percent: 8, label: `Inspecting "${resolvedFileName}"…` })

  // Verify pdf-lib can load the document (catches encrypted / malformed PDFs early)
  let libDoc = null
  try {
    libDoc = await PDFDocument.load(bytes, { ignoreEncryption: false })
  } catch (err) {
    const msg = String(err?.message || '')
    if (/encrypt|password/i.test(msg)) {
      throw new Error(
        'This PDF is password-protected or encrypted and cannot be edited here. Remove its password first.',
      )
    }
    throw new Error('Could not open that PDF — it may be corrupted or not a valid .pdf document.')
  }

  const libTitle = (libDoc.getTitle() || '').trim()
  const libAuthor = (libDoc.getAuthor() || '').trim()

  let jsHandle = null
  try {
    jsHandle = await openPdfDocumentFromSource(bytes)
  } catch (err) {
    const msg = String(err?.message || '')
    if (/password/i.test(msg)) {
      throw new Error('This PDF is password-protected and cannot be opened.')
    }
    throw new Error('Could not render previews for this PDF. The file may be corrupted.')
  }

  const numPages = Math.max(0, Number(jsHandle.pdfDoc.numPages) || 0)
  if (numPages === 0) {
    jsHandle.destroy()
    throw new Error('This PDF has no pages.')
  }

  const sourceId = uid('pdfsrc')
  const pages = []

  for (let i = 0; i < numPages; i += 1) {
    const pct = 14 + Math.round(((i + 1) / numPages) * 82)
    onProgress?.({
      percent: pct,
      label: `Rendering thumbnail ${i + 1} of ${numPages}…`,
    })
    await yieldFrame()
    const thumb = await renderThumbForPage(jsHandle.pdfDoc, i, 0)
    pages.push({
      id: uid('pg'),
      sourceId,
      sourcePageIndex: i,
      rotation: 0,
      thumbnail: thumb,
      annotations: [],
    })
  }

  onProgress?.({ percent: 100, label: 'Ready!' })

  return {
    source: {
      id: sourceId,
      fileName: resolvedFileName,
      bytes,
      pdfDoc: jsHandle.pdfDoc,
      destroy: jsHandle.destroy,
    },
    title: fallbackTitle || (libTitle && !/^untitled$/i.test(libTitle) ? libTitle : stripPdfExt(resolvedFileName)),
    author: fallbackAuthor || libAuthor,
    pages,
  }
}

export async function renderEditorPreviewCanvas({
  pdfDoc,
  sourcePageIndex,
  extraRotation = 0,
  canvas,
  maxWidth = 680,
  renderTaskRef = null,
}) {
  if (!pdfDoc || !canvas) return null
  if (renderTaskRef?.current) {
    try {
      renderTaskRef.current.cancel()
    } catch {
      /* Ignore cancel errors. */
    }
    renderTaskRef.current = null
  }

  let page = null
  try {
    page = await pdfDoc.getPage(sourcePageIndex + 1)
    const totalRot = normalizeRotation((page.rotate || 0) + extraRotation)
    const base = page.getViewport({ scale: 1, rotation: totalRot })
    const scale = Math.min(2, Math.max(0.35, maxWidth / Math.max(1, base.width)))
    const viewport = page.getViewport({ scale, rotation: totalRot })
    const dpr = Math.min(window.devicePixelRatio || 1, 2)

    const cssW = Math.max(1, Math.floor(viewport.width))
    const cssH = Math.max(1, Math.floor(viewport.height))
    canvas.width = Math.max(1, Math.floor(cssW * dpr))
    canvas.height = Math.max(1, Math.floor(cssH * dpr))
    canvas.style.width = `${cssW}px`
    canvas.style.height = `${cssH}px`

    const task = page.render({
      canvas,
      viewport,
      transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
      background: '#ffffff',
    })
    if (renderTaskRef) renderTaskRef.current = task
    await task.promise
    if (renderTaskRef) renderTaskRef.current = null

    return {
      cssWidth: cssW,
      cssHeight: cssH,
      pdfWidth: base.width,
      pdfHeight: base.height,
    }
  } catch (err) {
    if (err?.name === 'RenderingCancelledException') return null
    throw err
  } finally {
    try {
      page?.cleanup?.()
    } catch {
      /* Ignore cleanup errors. */
    }
  }
}

function wrapLinesForPdfLib(text, font, fontSize, maxWidth) {
  const safe = sanitizeWinAnsiText(text)
  const rawParagraphs = safe.split('\n')
  const lines = []
  const limit = Math.max(24, maxWidth)

  for (const para of rawParagraphs) {
    if (!para.trim()) {
      lines.push('')
      continue
    }
    const words = para.split(/\s+/)
    let current = ''
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word
      if (font.widthOfTextAtSize(candidate, fontSize) <= limit) {
        current = candidate
      } else {
        if (current) lines.push(current)
        current = word
      }
    }
    if (current) lines.push(current)
  }
  return lines
}

function drawAnnotationsOnUprightPage(outPage, pageW, pageH, annotations, font) {
  const highlights = annotations.filter((a) => a.type === 'highlight')
  const strokes = annotations.filter((a) => a.type === 'draw')
  const textBoxes = annotations.filter((a) => a.type === 'text')

  // 1. Pastel highlight rectangles
  for (const hl of highlights) {
    const x = Math.max(0, Math.min(1, hl.x)) * pageW
    const w = Math.max(0.01, Math.min(1 - hl.x, hl.w)) * pageW
    const h = Math.max(0.01, Math.min(1 - hl.y, hl.h)) * pageH
    const yTop = Math.max(0, Math.min(1, hl.y)) * pageH
    const yBottom = pageH - yTop - h
    outPage.drawRectangle({
      x,
      y: yBottom,
      width: w,
      height: h,
      color: hexToPdfRgb(hl.color, [244 / 255, 168 / 255, 200 / 255]),
      opacity: 0.42,
    })
  }

  // 2. Freehand ink strokes
  for (const st of strokes) {
    const pts = Array.isArray(st.points) ? st.points : []
    if (pts.length < 2) continue
    const strokeCol = hexToPdfRgb(st.color)
    const thickness = Math.max(1, (Number(st.strokeWidth) || 3) * (pageW / 620))
    for (let i = 1; i < pts.length; i += 1) {
      const p0 = pts[i - 1]
      const p1 = pts[i]
      outPage.drawLine({
        start: { x: p0.x * pageW, y: (1 - p0.y) * pageH },
        end: { x: p1.x * pageW, y: (1 - p1.y) * pageH },
        thickness,
        color: strokeCol,
        opacity: 0.92,
      })
    }
  }

  // 3. Editable text boxes
  for (const tb of textBoxes) {
    const clean = sanitizeWinAnsiText(tb.text || '').trim()
    if (!clean) continue
    const fontSize = Math.max(8, Math.min(48, (Number(tb.fontSize) || 16) * (pageW / 620)))
    const boxX = Math.max(0, Math.min(0.95, tb.x)) * pageW
    const boxW = Math.max(0.12, Math.min(1 - tb.x, tb.w || 0.34)) * pageW
    const boxTopY = Math.max(0, Math.min(0.96, tb.y)) * pageH
    const lineHeight = fontSize * 1.32
    const lines = wrapLinesForPdfLib(clean, font, fontSize, boxW)
    const textCol = hexToPdfRgb(tb.color)

    let cursorY = pageH - boxTopY - fontSize
    for (const line of lines) {
      if (cursorY < 8) break
      if (line) {
        outPage.drawText(line, {
          x: boxX,
          y: cursorY,
          size: fontSize,
          font,
          color: textCol,
        })
      }
      cursorY -= lineHeight
    }
  }
}

export async function buildEditedPdf({
  pages,
  sourcesMap,
  title = 'Edited PDF',
  author = '',
  onProgress,
}) {
  if (!Array.isArray(pages) || pages.length === 0) {
    throw new Error('There are no pages to save.')
  }

  onProgress?.({ percent: 8, label: 'Loading source PDFs into editor…' })
  await yieldFrame()

  const outPdf = await PDFDocument.create()
  const helvetica = await outPdf.embedFont(StandardFonts.Helvetica)

  // Load each unique source PDF with pdf-lib once
  const loadedSrcDocs = new Map()
  const neededSourceIds = Array.from(new Set(pages.map((p) => p.sourceId)))
  for (const srcId of neededSourceIds) {
    const srcEntry = sourcesMap.get(srcId)
    if (!srcEntry?.bytes) {
      throw new Error('One of the source PDF files is missing from memory. Please reload it.')
    }
    const srcDoc = await PDFDocument.load(srcEntry.bytes, { ignoreEncryption: false })
    loadedSrcDocs.set(srcId, srcDoc)
  }

  for (let i = 0; i < pages.length; i += 1) {
    const item = pages[i]
    const pct = 14 + Math.round(((i + 1) / pages.length) * 72)
    onProgress?.({
      percent: pct,
      label: `Building page ${i + 1} of ${pages.length}…`,
    })
    await yieldFrame()

    const srcDoc = loadedSrcDocs.get(item.sourceId)
    const srcPage = srcDoc.getPage(item.sourcePageIndex)
    const baseAngle = normalizeRotation(srcPage.getRotation().angle)
    const extraRot = normalizeRotation(item.rotation)
    const totalCw = normalizeRotation(baseAngle + extraRot)
    const hasAnnotations = Array.isArray(item.annotations) && item.annotations.length > 0

    if (!hasAnnotations) {
      const [copied] = await outPdf.copyPages(srcDoc, [item.sourcePageIndex])
      if (extraRot !== 0) {
        copied.setRotation(degrees(totalCw))
      }
      outPdf.addPage(copied)
      continue
    }

    // If the page is already upright (0°), copyPages works cleanly on both content
    // and blank pages and preserves all original resources directly.
    if (totalCw === 0) {
      const [copied] = await outPdf.copyPages(srcDoc, [item.sourcePageIndex])
      outPdf.addPage(copied)
      const { width: pageW, height: pageH } = copied.getSize()
      drawAnnotationsOnUprightPage(copied, pageW, pageH, item.annotations, helvetica)
      continue
    }

    // For rotated annotated pages, embed into a fresh upright page so text boxes,
    // pastel highlights & freehand ink align with exact visual coordinates.
    // Check `srcPage.node.Contents()` before embedding so blank pages never trigger
    // pdf-lib's MissingPageContentsEmbeddingError during outPdf.save().
    const hasContentsStream = Boolean(srcPage.node?.Contents?.())
    const embedded = hasContentsStream ? await outPdf.embedPage(srcPage) : null
    const rawSize = embedded
      ? { width: embedded.width, height: embedded.height }
      : srcPage.getSize()
    const ew = rawSize.width
    const eh = rawSize.height
    const swapDims = totalCw === 90 || totalCw === 270
    const pageW = swapDims ? eh : ew
    const pageH = swapDims ? ew : eh
    const outPage = outPdf.addPage([pageW, pageH])

    if (embedded) {
      if (totalCw === 90) {
        outPage.drawPage(embedded, { x: 0, y: ew, rotate: degrees(-90) })
      } else if (totalCw === 180) {
        outPage.drawPage(embedded, { x: ew, y: eh, rotate: degrees(180) })
      } else if (totalCw === 270) {
        outPage.drawPage(embedded, { x: eh, y: 0, rotate: degrees(90) })
      }
    }

    drawAnnotationsOnUprightPage(outPage, pageW, pageH, item.annotations, helvetica)
  }

  const cleanTitle = (title || '').trim() || 'Edited PDF'
  const cleanAuthor = (author || '').trim()
  outPdf.setTitle(cleanTitle)
  if (cleanAuthor) outPdf.setAuthor(cleanAuthor)
  outPdf.setCreator('Hongakure PDF Editor')
  outPdf.setModificationDate(new Date())

  onProgress?.({ percent: 90, label: 'Packaging edited PDF & rendering thumbnail…' })
  await yieldFrame()

  const outBytes = await outPdf.save()
  const blob = new Blob([outBytes], { type: 'application/pdf' })
  const pdfDataUrl = bytesToPdfDataUrl(outBytes)

  let thumbnail = ''
  let thumbHandle = null
  try {
    thumbHandle = await openPdfDocumentFromSource(outBytes)
    thumbnail = await renderFirstPageThumbnail(thumbHandle.pdfDoc)
  } catch {
    thumbnail = pages[0]?.thumbnail || ''
  } finally {
    thumbHandle?.destroy?.()
  }

  onProgress?.({ percent: 100, label: 'PDF ready!' })

  return {
    bytes: outBytes,
    blob,
    pdfDataUrl,
    fileName: `${slugifyFileBase(cleanTitle, 'edited-pdf')}.pdf`,
    title: cleanTitle,
    author: cleanAuthor,
    totalPages: pages.length,
    fileSize: outBytes.byteLength,
    thumbnail,
  }
}
