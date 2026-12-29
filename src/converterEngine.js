/**
 * Client-side two-way EPUB <-> PDF converter for Hongakure.
 *
 * Uses standard static imports (`jszip`, `jspdf`, `pdfjs-dist` via `pdfEngine.js`)
 * so Vite/Netlify bundles everything cleanly with zero dynamic module fetch errors.
 */

import JSZip from 'jszip'
import { jsPDF } from 'jspdf'
import { exportFileToDevice } from './nativeFileExport.js'
import {
  openPdfDocumentFromSource,
  pdfSourceToBytes,
  renderFirstPageThumbnail,
} from './pdfEngine.js'

const MIME_BY_EXT = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
}

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function sanitizeControlChars(str) {
  // Remove illegal XML 1.0 control characters while preserving tabs/newlines
  return String(str ?? '').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
}

function sanitizePdfText(str) {
  return sanitizeControlChars(str)
    .replace(/\u00a0/g, ' ')
    .replace(/[•◦▪▫◆]/g, '-')
    .replace(/[▸→]/g, '->')
    .replace(/[–—]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/…/g, '...')
    .replace(/☐/g, '[ ]')
    .replace(/☑/g, '[x]')
    .replace(/[★✦✿❀☀※]/g, '*')
    .replace(/[♥♡]/g, '<3')
    .replace(/·/g, ' | ')
    .replace(/[^\x20-\x7E\xA0-\xFF\n]/g, '')
}

export function slugifyFileBase(title, fallback = 'converted') {
  const clean = String(title || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
  return clean || fallback
}

function stripExtension(filename, fallback = 'Untitled') {
  return (
    String(filename || '')
      .replace(/\.[^.]+$/, '')
      .replace(/[_-]+/g, ' ')
      .trim() || fallback
  )
}

function resolveZipPath(baseDir, href) {
  const cleanHref = decodeURIComponent(String(href || '').split('#')[0].split('?')[0])
  const stack = (baseDir ? baseDir.split('/') : []).filter(Boolean)
  for (const part of cleanHref.split('/')) {
    if (!part || part === '.') continue
    if (part === '..') stack.pop()
    else stack.push(part)
  }
  return stack.join('/')
}

function findZipEntry(zip, path) {
  if (!path) return null
  const direct = zip.file(path)
  if (direct) return direct
  const lower = path.toLowerCase()
  const matchKey = Object.keys(zip.files).find((k) => k.toLowerCase() === lower)
  return matchKey ? zip.file(matchKey) : null
}

function guessMimeFromPath(path) {
  const ext = String(path || '').split('.').pop()?.toLowerCase() || ''
  return MIME_BY_EXT[ext] || 'application/octet-stream'
}

function bytesToDataUrl(bytes, mime) {
  const chunkSize = 0x4000
  const chunks = []
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize)
    chunks.push(String.fromCharCode.apply(null, slice))
  }
  return `data:${mime};base64,${btoa(chunks.join(''))}`
}

async function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Could not encode generated file.'))
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '')
    reader.readAsDataURL(blob)
  })
}

async function normalizeImageForPdf(dataUrl, { maxW = 1000, maxH = 1400 } = {}) {
  if (!dataUrl || typeof document === 'undefined' || typeof Image === 'undefined') return null
  return new Promise((resolve) => {
    const img = new Image()
    img.onerror = () => resolve(null)
    img.onload = () => {
      try {
        const natW = img.naturalWidth || img.width || 0
        const natH = img.naturalHeight || img.height || 0
        if (!natW || !natH) {
          resolve(null)
          return
        }
        const scale = Math.min(1, maxW / natW, maxH / natH)
        const w = Math.max(1, Math.round(natW * scale))
        const h = Math.max(1, Math.round(natH * scale))
        const canvas = document.createElement('canvas')
        canvas.width = w
        canvas.height = h
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          resolve(null)
          return
        }
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, w, h)
        ctx.drawImage(img, 0, 0, w, h)
        resolve({
          dataUrl: canvas.toDataURL('image/jpeg', 0.86),
          width: w,
          height: h,
        })
      } catch {
        resolve(null)
      }
    }
    img.src = dataUrl
  })
}

function classifyPdfError(err) {
  const msg = String(err?.message || err || '')
  const name = String(err?.name || '')
  if (name === 'PasswordException' || /password/i.test(msg)) {
    return new Error(
      'This PDF is password-protected or encrypted. Remove the password first, then try converting again.',
    )
  }
  if (name === 'InvalidPDFException' || /invalid pdf|corrupt|header/i.test(msg)) {
    return new Error(
      'This PDF file appears to be corrupted or unreadable. Please check the file and try again.',
    )
  }
  return new Error(msg || 'Could not read this PDF file. Please verify it is a valid .pdf document.')
}

function yieldFrame() {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

/* ==========================================================================
 * 1. EPUB -> PDF (JSZip extraction + jsPDF layout with text & images)
 * ========================================================================== */

async function extractImageDataUrlFromZip(zip, fullPath, cache) {
  if (!fullPath) return null
  if (cache.has(fullPath)) return cache.get(fullPath)
  const entry = findZipEntry(zip, fullPath)
  if (!entry) {
    cache.set(fullPath, null)
    return null
  }
  try {
    const bytes = await entry.async('uint8array')
    if (!bytes || bytes.byteLength === 0) {
      cache.set(fullPath, null)
      return null
    }
    const mime = guessMimeFromPath(fullPath)
    if (!mime.startsWith('image/')) {
      cache.set(fullPath, null)
      return null
    }
    const url = bytesToDataUrl(bytes, mime)
    cache.set(fullPath, url)
    return url
  } catch {
    cache.set(fullPath, null)
    return null
  }
}

export async function parseEpubArchiveWithJsZip(file, onProgress) {
  if (!file) throw new Error('Please choose an .epub file to convert.')
  const lower = (file.name || '').toLowerCase()
  if (!lower.endsWith('.epub') && file.type !== 'application/epub+zip') {
    throw new Error('Please select a valid .epub file.')
  }

  onProgress?.({ percent: 6, label: 'Unzipping EPUB archive…' })
  let zip
  try {
    const buffer = await file.arrayBuffer()
    if (!buffer || buffer.byteLength < 30) {
      throw new Error('The selected EPUB file is empty or incomplete.')
    }
    zip = await JSZip.loadAsync(buffer)
  } catch (err) {
    throw new Error(
      err?.message?.includes('encrypted')
        ? 'This EPUB archive is encrypted or DRM-protected and cannot be converted.'
        : 'Could not unzip that EPUB file — it may be corrupted or not a valid .epub archive.',
    )
  }

  const parser = new DOMParser()
  const containerEntry = findZipEntry(zip, 'META-INF/container.xml')
  let opfPath = ''
  if (containerEntry) {
    const containerXml = await containerEntry.async('text')
    const containerDoc = parser.parseFromString(containerXml, 'application/xml')
    const rootfile = containerDoc.querySelector('rootfile')
    opfPath = rootfile?.getAttribute('full-path') || ''
  }
  if (!opfPath) {
    opfPath = Object.keys(zip.files).find((name) => name.toLowerCase().endsWith('.opf')) || ''
  }
  if (!opfPath) {
    throw new Error('This EPUB is missing its package index (.opf) and appears corrupted.')
  }

  const opfEntry = findZipEntry(zip, opfPath)
  if (!opfEntry) {
    throw new Error('Could not locate the EPUB package metadata inside the archive.')
  }

  onProgress?.({ percent: 14, label: 'Reading EPUB metadata & table of contents…' })
  const opfXml = await opfEntry.async('text')
  const opfDoc = parser.parseFromString(opfXml, 'application/xml')
  const opfDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/')) : ''

  const findMetaText = (tag) => {
    const byLocal =
      opfDoc.getElementsByTagNameNS('*', tag)?.[0]?.textContent ||
      opfDoc.querySelector(tag)?.textContent ||
      ''
    return byLocal.replace(/\s+/g, ' ').trim()
  }

  const title = findMetaText('title') || stripExtension(file.name, 'Converted Book')
  const author = findMetaText('creator') || ''
  const description = findMetaText('description') || ''

  const manifest = new Map()
  let epub2CoverId = ''
  for (const meta of opfDoc.querySelectorAll('meta')) {
    if ((meta.getAttribute('name') || '').toLowerCase() === 'cover') {
      epub2CoverId = meta.getAttribute('content') || ''
      break
    }
  }

  let coverFullPath = ''
  for (const item of opfDoc.querySelectorAll('manifest > item')) {
    const id = item.getAttribute('id') || ''
    const href = item.getAttribute('href') || ''
    const mediaType = (item.getAttribute('media-type') || '').toLowerCase()
    const properties = (item.getAttribute('properties') || '').toLowerCase()
    if (!id || !href) continue
    const fullPath = resolveZipPath(opfDir, href)
    manifest.set(id, { id, href, fullPath, mediaType, properties })

    if (!coverFullPath && mediaType.startsWith('image/') && properties.split(/\s+/).includes('cover-image')) {
      coverFullPath = fullPath
    }
  }

  if (!coverFullPath && epub2CoverId) {
    const byId = manifest.get(epub2CoverId)
    if (byId?.mediaType.startsWith('image/')) {
      coverFullPath = byId.fullPath
    } else {
      for (const entry of manifest.values()) {
        if (entry.mediaType.startsWith('image/') && (entry.href === epub2CoverId || entry.href.endsWith(`/${epub2CoverId}`))) {
          coverFullPath = entry.fullPath
          break
        }
      }
    }
  }

  if (!coverFullPath) {
    for (const entry of manifest.values()) {
      if (entry.mediaType.startsWith('image/') && /cover/i.test(`${entry.id} ${entry.href}`)) {
        coverFullPath = entry.fullPath
        break
      }
    }
  }

  const imageCache = new Map()
  const coverImage = coverFullPath
    ? (await extractImageDataUrlFromZip(zip, coverFullPath, imageCache)) || ''
    : ''

  const spineIds = [...opfDoc.querySelectorAll('spine > itemref')]
    .map((ref) => ref.getAttribute('idref'))
    .filter(Boolean)

  const spineItems = spineIds
    .map((id) => manifest.get(id))
    .filter((item) => item && /xhtml|html/i.test(item.mediaType || item.href))

  if (spineItems.length === 0) {
    throw new Error('No readable chapters were found inside this EPUB.')
  }

  const chapters = []
  let imageCount = 0

  for (let i = 0; i < spineItems.length; i += 1) {
    const item = spineItems[i]
    const pct = 16 + Math.round(((i + 1) / spineItems.length) * 34)
    onProgress?.({
      percent: pct,
      label: `Extracting chapter ${i + 1} of ${spineItems.length}…`,
    })
    await yieldFrame()

    const chapEntry = findZipEntry(zip, item.fullPath)
    if (!chapEntry) continue
    const rawHtml = await chapEntry.async('text')
    const chapDir = item.fullPath.includes('/')
      ? item.fullPath.slice(0, item.fullPath.lastIndexOf('/'))
      : ''

    const doc = parser.parseFromString(rawHtml, 'text/html')
    doc.querySelectorAll('script, style, nav[epub\\:type="toc"]').forEach((el) => el.remove())

    const headingText =
      doc.querySelector('h1, h2, h3, title')?.textContent?.replace(/\s+/g, ' ').trim() ||
      `Chapter ${chapters.length + 1}`

    const body = doc.body || doc.documentElement
    const blocks = []
    const seenImages = new Set()

    const walk = async (node) => {
      if (!node) return
      if (node.nodeType === 1) {
        const tag = node.tagName.toLowerCase()
        if (tag === 'img' || tag === 'image') {
          const rawSrc =
            node.getAttribute('src') ||
            node.getAttribute('xlink:href') ||
            node.getAttribute('href') ||
            ''
          if (rawSrc && !rawSrc.startsWith('http://') && !rawSrc.startsWith('https://')) {
            const dataUrl = rawSrc.startsWith('data:image/')
              ? rawSrc
              : await extractImageDataUrlFromZip(zip, resolveZipPath(chapDir, rawSrc), imageCache)
            if (dataUrl && !seenImages.has(dataUrl)) {
              seenImages.add(dataUrl)
              imageCount += 1
              blocks.push({
                type: 'image',
                src: dataUrl,
                alt: node.getAttribute('alt') || '',
              })
            }
          }
          return
        }

        if (['p', 'h1', 'h2', 'h3', 'h4', 'blockquote', 'li', 'pre'].includes(tag)) {
          // Extract any images nested inside this block first
          const nestedImgs = node.querySelectorAll('img, image')
          for (const imgEl of nestedImgs) {
            await walk(imgEl)
          }
          const txt = (node.textContent || '').replace(/\s+/g, ' ').trim()
          if (txt) {
            const isHeading = tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4'
            blocks.push({
              type: isHeading ? 'heading' : tag === 'blockquote' ? 'quote' : 'text',
              text: txt,
            })
          }
          return
        }

        if (tag === 'div' || tag === 'section' || tag === 'article' || tag === 'figure') {
          const hasBlockChild = Boolean(
            node.querySelector('p, h1, h2, h3, h4, blockquote, li, pre, div, section, article, img, image'),
          )
          if (!hasBlockChild) {
            const txt = (node.textContent || '').replace(/\s+/g, ' ').trim()
            if (txt) blocks.push({ type: 'text', text: txt })
            return
          }
        }
      }

      for (const child of node.childNodes || []) {
        await walk(child)
      }
    }

    await walk(body)
    if (blocks.length > 0) {
      chapters.push({ title: headingText, blocks })
    }
  }

  if (chapters.length === 0) {
    throw new Error('This EPUB did not contain any readable text or images.')
  }

  return { title, author, description, coverImage, chapters, imageCount }
}

function libraryBookToChapters(book) {
  const rawChapters = Array.isArray(book?.chapters) ? book.chapters : []
  const collectBlocks = (items, out) => {
    for (const para of items || []) {
      if (typeof para === 'string') {
        const clean = para.replace(/\s+/g, ' ').trim()
        if (clean) out.push({ type: 'text', text: clean })
      } else if (para && typeof para === 'object') {
        if (para.type === 'image' && para.src) {
          out.push({ type: 'image', src: para.src, alt: para.alt || '' })
        } else if (para.type === 'rich-text' || para.type === 'heading') {
          const clean = String(para.text || '').replace(/\s+/g, ' ').trim()
          if (clean) out.push({ type: 'text', text: clean })
        } else if (para.type === 'single-page' && Array.isArray(para.items)) {
          collectBlocks(para.items, out)
        }
      }
    }
  }
  return rawChapters.map((ch, idx) => {
    const blocks = []
    collectBlocks(ch.paragraphs, blocks)
    return {
      title: ch.title || `Chapter ${idx + 1}`,
      blocks,
    }
  })
}

export async function convertEpubToPdf({
  file = null,
  libraryBook = null,
  coverImageOverride = '',
  titleOverride = '',
  authorOverride = '',
  pageFormat = 'a4',
  onProgress,
}) {
  let title = ''
  let author = ''
  let description = ''
  let coverImage = ''
  let chapters = []
  let imageCount = 0

  if (file) {
    const parsed = await parseEpubArchiveWithJsZip(file, onProgress)
    title = parsed.title
    author = parsed.author
    description = parsed.description
    coverImage = parsed.coverImage
    chapters = parsed.chapters
    imageCount = parsed.imageCount
  } else if (libraryBook) {
    onProgress?.({ percent: 18, label: `Loading "${libraryBook.title}" from Library…` })
    await yieldFrame()
    title = libraryBook.title || 'Converted Book'
    author = libraryBook.author || ''
    description = libraryBook.description || ''
    coverImage = coverImageOverride || ''
    chapters = libraryBookToChapters(libraryBook)
    imageCount = chapters.reduce(
      (sum, ch) => sum + ch.blocks.filter((b) => b.type === 'image').length,
      0,
    )
    if (chapters.length === 0) {
      throw new Error('This Library book has no chapter content to convert.')
    }
  } else {
    throw new Error('Please upload an .epub file or pick a book from your Library.')
  }

  const finalTitle = titleOverride.trim() || title || 'Converted Book'
  const finalAuthor = authorOverride.trim() || author || ''
  const format = ['a4', 'a5', 'letter'].includes(pageFormat) ? pageFormat : 'a4'

  onProgress?.({ percent: 54, label: 'Setting up PDF layout…' })
  await yieldFrame()

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'pt', format })
  const pageW = pdf.internal.pageSize.getWidth()
  const pageH = pdf.internal.pageSize.getHeight()
  const marginX = format === 'a5' ? 38 : 50
  const marginTop = format === 'a5' ? 42 : 54
  const marginBottom = format === 'a5' ? 40 : 50
  const usableW = pageW - marginX * 2
  const usableH = pageH - marginTop - marginBottom

  // ---- Cover / Title Page ----
  let titleY = marginTop + 18
  if (coverImage) {
    const normCover = await normalizeImageForPdf(coverImage, { maxW: 900, maxH: 1200 })
    if (normCover) {
      const maxCoverW = Math.min(usableW * 0.72, 260)
      const maxCoverH = usableH * 0.52
      const ratio = Math.min(maxCoverW / normCover.width, maxCoverH / normCover.height)
      const drawW = normCover.width * ratio
      const drawH = normCover.height * ratio
      pdf.addImage(normCover.dataUrl, 'JPEG', (pageW - drawW) / 2, titleY, drawW, drawH)
      titleY += drawH + 28
    }
  } else {
    titleY = pageH * 0.34
  }

  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(format === 'a5' ? 18 : 24)
  pdf.setTextColor(74, 36, 54)
  const coverTitleLines = pdf.splitTextToSize(sanitizePdfText(finalTitle), usableW)
  pdf.text(coverTitleLines, pageW / 2, titleY, { align: 'center' })
  titleY += coverTitleLines.length * (format === 'a5' ? 23 : 30) + 6

  if (finalAuthor) {
    pdf.setFont('helvetica', 'italic')
    pdf.setFontSize(format === 'a5' ? 11 : 13)
    pdf.setTextColor(141, 92, 114)
    const authorLines = pdf.splitTextToSize(sanitizePdfText(finalAuthor), usableW)
    pdf.text(authorLines, pageW / 2, titleY, { align: 'center' })
    titleY += authorLines.length * 16 + 10
  }

  pdf.setDrawColor(217, 137, 170)
  pdf.setLineWidth(1.2)
  pdf.line(pageW * 0.25, titleY, pageW * 0.75, titleY)
  titleY += 18

  if (description) {
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(format === 'a5' ? 9.5 : 10.5)
    pdf.setTextColor(102, 68, 84)
    const descLines = pdf.splitTextToSize(sanitizePdfText(description).slice(0, 600), usableW * 0.85)
    const maxDescLines = Math.max(2, Math.floor((pageH - marginBottom - titleY) / 14))
    pdf.text(descLines.slice(0, maxDescLines), pageW / 2, titleY, { align: 'center' })
  }

  // ---- Chapters ----
  let y = marginTop
  const bodySize = format === 'a5' ? 10 : 11
  const lineH = bodySize * 1.48

  const addNewPage = () => {
    pdf.addPage()
    y = marginTop
  }

  const ensureSpace = (needed) => {
    if (y + needed > pageH - marginBottom) {
      addNewPage()
    }
  }

  for (let cIdx = 0; cIdx < chapters.length; cIdx += 1) {
    const ch = chapters[cIdx]
    const pct = 56 + Math.round(((cIdx + 1) / chapters.length) * 34)
    onProgress?.({
      percent: pct,
      label: `Typesetting chapter ${cIdx + 1} of ${chapters.length}…`,
    })
    await yieldFrame()

    addNewPage()

    // Chapter heading
    const cleanChTitle = sanitizePdfText(ch.title || `Chapter ${cIdx + 1}`).trim()
    if (cleanChTitle) {
      pdf.setFont('helvetica', 'bold')
      pdf.setFontSize(format === 'a5' ? 13 : 15)
      pdf.setTextColor(74, 36, 54)
      const hLines = pdf.splitTextToSize(cleanChTitle, usableW)
      pdf.text(hLines, marginX, y)
      y += hLines.length * (format === 'a5' ? 17 : 20) + 4
      pdf.setDrawColor(232, 172, 196)
      pdf.setLineWidth(0.9)
      pdf.line(marginX, y, pageW - marginX, y)
      y += 14
    }

    for (const blk of ch.blocks || []) {
      if (blk.type === 'image' && blk.src) {
        const normImg = await normalizeImageForPdf(blk.src, { maxW: 1100, maxH: 1500 })
        if (!normImg) continue
        const maxImgW = usableW
        const maxImgH = usableH * 0.88
        const ratio = Math.min(maxImgW / normImg.width, maxImgH / normImg.height)
        const drawW = normImg.width * ratio
        const drawH = normImg.height * ratio
        if (y + drawH > pageH - marginBottom && y > marginTop + 20) {
          addNewPage()
        }
        const fitH = Math.min(drawH, pageH - marginBottom - y)
        const fitW = (drawW * fitH) / Math.max(1, drawH)
        pdf.addImage(normImg.dataUrl, 'JPEG', (pageW - fitW) / 2, y, fitW, fitH)
        y += fitH + 12
        continue
      }

      const cleanText = sanitizePdfText(blk.text || '').trim()
      if (!cleanText) continue

      if (blk.type === 'heading') {
        if (cleanText.toLowerCase() === cleanChTitle.toLowerCase()) continue
        ensureSpace(22)
        pdf.setFont('helvetica', 'bold')
        pdf.setFontSize(bodySize + 1.5)
        pdf.setTextColor(74, 36, 54)
        const lines = pdf.splitTextToSize(cleanText, usableW)
        for (const ln of lines) {
          ensureSpace(lineH + 2)
          pdf.text(ln, marginX, y)
          y += lineH + 1
        }
        y += 4
        continue
      }

      const isQuote = blk.type === 'quote'
      pdf.setFont('helvetica', isQuote ? 'italic' : 'normal')
      pdf.setFontSize(bodySize)
      pdf.setTextColor(isQuote ? 112 : 52, isQuote ? 68 : 34, isQuote ? 88 : 44)
      const xStart = isQuote ? marginX + 14 : marginX
      const maxW = isQuote ? usableW - 18 : usableW
      const lines = pdf.splitTextToSize(cleanText, maxW)
      for (const ln of lines) {
        ensureSpace(lineH)
        if (isQuote) {
          pdf.setDrawColor(217, 137, 170)
          pdf.setLineWidth(1.8)
          pdf.line(marginX + 4, y - bodySize + 2, marginX + 4, y + 3)
        }
        pdf.text(ln, xStart, y)
        y += lineH
      }
      y += 6
    }
  }

  // Page numbers (skip page 1 title/cover)
  const totalPages = pdf.getNumberOfPages()
  for (let p = 2; p <= totalPages; p += 1) {
    pdf.setPage(p)
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(8.5)
    pdf.setTextColor(141, 92, 114)
    pdf.text(`Page ${p} of ${totalPages}`, pageW / 2, pageH - 20, { align: 'center' })
  }

  onProgress?.({ percent: 94, label: 'Generating PDF file & cover thumbnail…' })
  await yieldFrame()

  const blob = pdf.output('blob')
  const pdfDataUrl = await blobToDataUrl(blob)
  let thumbnail = coverImage
  if (!thumbnail) {
    let thumbHandle = null
    try {
      thumbHandle = await openPdfDocumentFromSource(pdfDataUrl)
      thumbnail = await renderFirstPageThumbnail(thumbHandle.pdfDoc)
    } catch {
      thumbnail = ''
    } finally {
      thumbHandle?.destroy?.()
    }
  }

  onProgress?.({ percent: 100, label: 'Conversion complete!' })

  return {
    direction: 'epub-to-pdf',
    blob,
    pdfDataUrl,
    fileName: `${slugifyFileBase(finalTitle, 'book')}.pdf`,
    title: finalTitle,
    author: finalAuthor,
    description,
    totalPages,
    chapterCount: chapters.length,
    imageCount,
    fileSize: blob.size,
    thumbnail,
  }
}

/* ==========================================================================
 * 2. PDF -> EPUB (pdfjs-dist extraction + valid JSZip EPUB 2/3 archive)
 * ========================================================================== */

function extractStructuredParagraphsFromTextContent(textContent) {
  const rawItems = (textContent?.items || []).filter(
    (item) => typeof item?.str === 'string' && item.str.trim().length > 0,
  )
  if (rawItems.length === 0) return []

  // Sort items top-to-bottom (descending PDF Y), then left-to-right (ascending X)
  const sorted = rawItems
    .map((item) => {
      const tx = item.transform || [1, 0, 0, 1, 0, 0]
      const fontSize = Math.max(6, Math.hypot(tx[2] || 0, tx[3] || 12))
      return {
        str: sanitizeControlChars(item.str),
        x: Number(tx[4]) || 0,
        y: Number(tx[5]) || 0,
        width: Number(item.width) || 0,
        fontSize,
        hasEOL: Boolean(item.hasEOL),
      }
    })
    .sort((a, b) => {
      const yTol = Math.max(a.fontSize, b.fontSize) * 0.45
      if (Math.abs(a.y - b.y) > yTol) return b.y - a.y
      return a.x - b.x
    })

  // Group into visual lines
  const lines = []
  for (const item of sorted) {
    const prevLine = lines[lines.length - 1]
    const yTol = Math.max(item.fontSize, prevLine?.fontSize || 10) * 0.55
    if (prevLine && Math.abs(prevLine.y - item.y) <= yTol) {
      const gap = item.x - prevLine.endX
      const needsSpace =
        gap > item.fontSize * 0.18 &&
        !prevLine.text.endsWith(' ') &&
        !item.str.startsWith(' ')
      prevLine.text += (needsSpace ? ' ' : '') + item.str
      prevLine.endX = Math.max(prevLine.endX, item.x + item.width)
      prevLine.fontSize = Math.max(prevLine.fontSize, item.fontSize)
    } else {
      lines.push({
        y: item.y,
        endX: item.x + item.width,
        fontSize: item.fontSize,
        text: item.str,
      })
    }
  }

  // Merge consecutive lines into paragraphs based on vertical spacing
  const lineGaps = []
  for (let i = 1; i < lines.length; i += 1) {
    const diff = lines[i - 1].y - lines[i].y
    if (diff > 2 && diff < 80) lineGaps.push(diff)
  }
  lineGaps.sort((a, b) => a - b)
  const medianGap = lineGaps.length > 0 ? lineGaps[Math.floor(lineGaps.length / 2)] : 15
  const paraThreshold = Math.max(medianGap * 1.42, 18)

  const paragraphs = []
  let current = ''
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]
    const text = line.text.replace(/\s+/g, ' ').trim()
    if (!text) continue
    const prev = i > 0 ? lines[i - 1] : null
    const gap = prev ? prev.y - line.y : 0
    const isNewPara = !current || gap > paraThreshold || /^(\d+\.|[•\-–—*])\s/.test(text)
    if (isNewPara) {
      if (current) paragraphs.push(current.trim())
      current = text
    } else if (current.endsWith('-') && !current.endsWith(' -')) {
      current = current.slice(0, -1) + text
    } else {
      current += ` ${text}`
    }
  }
  if (current) paragraphs.push(current.trim())
  return paragraphs.filter(Boolean)
}

async function renderPdfPageToJpeg(pdfDoc, pageNumber, { maxW = 1080, quality = 0.84 } = {}) {
  let page = null
  try {
    page = await pdfDoc.getPage(pageNumber)
    const baseViewport = page.getViewport({ scale: 1 })
    const scale = Math.min(2, Math.max(0.5, maxW / Math.max(1, baseViewport.width)))
    const viewport = page.getViewport({ scale })
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(viewport.width))
    canvas.height = Math.max(1, Math.round(viewport.height))
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas 2D context unavailable.')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    await page.render({ canvas, viewport, background: '#ffffff' }).promise
    const dataUrl = canvas.toDataURL('image/jpeg', quality)
    const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1)
    const binary = atob(base64)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
    return {
      bytes,
      dataUrl,
      width: canvas.width,
      height: canvas.height,
    }
  } finally {
    try {
      page?.cleanup?.()
    } catch {
      /* Ignore cleanup errors. */
    }
  }
}

export async function convertPdfToEpub({
  file = null,
  pdfSource = null,
  libraryPdf = null,
  mode = 'reflowable', // 'reflowable' | 'images'
  titleOverride = '',
  authorOverride = '',
  onProgress,
}) {
  const safeMode = mode === 'images' ? 'images' : 'reflowable'

  let rawBytes = null
  let fallbackTitle = 'Converted Book'
  let fallbackAuthor = ''

  if (file) {
    const lower = (file.name || '').toLowerCase()
    if (file.type !== 'application/pdf' && !lower.endsWith('.pdf')) {
      throw new Error('Please choose a valid .pdf file.')
    }
    onProgress?.({ percent: 5, label: 'Reading PDF file…' })
    const buf = await file.arrayBuffer()
    if (!buf || buf.byteLength === 0) {
      throw new Error('The selected PDF file is empty.')
    }
    rawBytes = new Uint8Array(buf)
    fallbackTitle = stripExtension(file.name, 'Converted Book')
  } else if (pdfSource) {
    onProgress?.({ percent: 5, label: 'Loading PDF from Library…' })
    rawBytes = await pdfSourceToBytes(pdfSource)
    fallbackTitle = libraryPdf?.title || 'Converted Book'
    fallbackAuthor = libraryPdf?.author || ''
  } else {
    throw new Error('Please upload a .pdf file or pick one from your PDF Library.')
  }

  let handle = null
  try {
    onProgress?.({ percent: 10, label: 'Opening PDF document…' })
    try {
      handle = await openPdfDocumentFromSource(rawBytes)
    } catch (err) {
      throw classifyPdfError(err)
    }

    const pdfDoc = handle.pdfDoc
    const totalPages = Math.max(0, Number(pdfDoc.numPages) || 0)
    if (totalPages === 0) {
      throw new Error('This PDF has no readable pages.')
    }

    let metaTitle = ''
    let metaAuthor = ''
    try {
      const meta = await pdfDoc.getMetadata()
      metaTitle = typeof meta?.info?.Title === 'string' ? meta.info.Title.trim() : ''
      metaAuthor = typeof meta?.info?.Author === 'string' ? meta.info.Author.trim() : ''
      if (/^untitled$/i.test(metaTitle)) metaTitle = ''
    } catch {
      /* Metadata is optional. */
    }

    const finalTitle = titleOverride.trim() || metaTitle || fallbackTitle
    const finalAuthor = authorOverride.trim() || metaAuthor || fallbackAuthor || 'Unknown Author'

    onProgress?.({ percent: 15, label: 'Rendering cover thumbnail…' })
    const coverRender = await renderPdfPageToJpeg(pdfDoc, 1, { maxW: 640, quality: 0.86 })
    const coverThumbUrl = await renderFirstPageThumbnail(pdfDoc)

    const zip = new JSZip()
    // 1. Strictly uncompressed mimetype as the VERY FIRST ZIP entry per EPUB spec
    zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' })

    // 2. META-INF/container.xml
    zip.file(
      'META-INF/container.xml',
      `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`,
    )

    // 3. OEBPS/styles.css
    zip.file(
      'OEBPS/styles.css',
      `body { font-family: Georgia, "Times New Roman", serif; line-height: 1.65; margin: 1.2em; color: #2b1d24; }
h1, h2 { color: #4a2436; line-height: 1.3; }
p { margin: 0 0 0.85em; }
.cover-wrap, .img-page { margin: 0; padding: 0; text-align: center; }
.cover-wrap img, .img-page img { max-width: 100%; max-height: 96vh; height: auto; display: block; margin: 0 auto; }
`,
    )

    // 4. Cover image & cover XHTML
    zip.file('OEBPS/images/cover.jpg', coverRender.bytes)
    zip.file(
      'OEBPS/cover.xhtml',
      `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" lang="en">
<head>
  <title>${escapeXml(finalTitle)}</title>
  <link rel="stylesheet" type="text/css" href="styles.css"/>
</head>
<body class="cover-wrap">
  <img src="images/cover.jpg" alt="${escapeXml(finalTitle)} cover"/>
</body>
</html>`,
    )

    const manifestItems = [
      `<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>`,
      `<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>`,
      `<item id="css" href="styles.css" media-type="text/css"/>`,
      `<item id="cover-image" href="images/cover.jpg" media-type="image/jpeg" properties="cover-image"/>`,
      `<item id="cover" href="cover.xhtml" media-type="application/xhtml+xml"/>`,
    ]
    const spineItems = [`<itemref idref="cover"/>`]
    const navLinks = [`<li><a href="cover.xhtml">Cover</a></li>`]
    const ncxPoints = [
      `<navPoint id="navPoint-0" playOrder="1"><navLabel><text>Cover</text></navLabel><content src="cover.xhtml"/></navPoint>`,
    ]

    const libraryChapters = []
    let extractedCharCount = 0

    for (let p = 1; p <= totalPages; p += 1) {
      const pct = 18 + Math.round((p / totalPages) * 70)
      onProgress?.({
        percent: pct,
        label:
          safeMode === 'images'
            ? `Rendering PDF page ${p} of ${totalPages} as image…`
            : `Extracting text from page ${p} of ${totalPages}…`,
      })
      await yieldFrame()

      const pad = String(p).padStart(4, '0')
      const chapHref = `page-${pad}.xhtml`
      const chapId = `page-${pad}`
      const chapTitle = `Page ${p}`

      if (safeMode === 'images') {
        const rendered = await renderPdfPageToJpeg(pdfDoc, p, { maxW: 1080, quality: 0.84 })
        const imgHref = `images/page-${pad}.jpg`
        const imgId = `img-${pad}`
        zip.file(`OEBPS/${imgHref}`, rendered.bytes)
        manifestItems.push(`<item id="${imgId}" href="${imgHref}" media-type="image/jpeg"/>`)

        zip.file(
          `OEBPS/${chapHref}`,
          `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" lang="en">
<head>
  <title>${escapeXml(chapTitle)}</title>
  <link rel="stylesheet" type="text/css" href="styles.css"/>
</head>
<body class="img-page">
  <img src="${imgHref}" alt="${escapeXml(chapTitle)}"/>
</body>
</html>`,
        )

        libraryChapters.push({
          title: chapTitle,
          paragraphs: [
            {
              type: 'image',
              src: rendered.dataUrl,
              alt: chapTitle,
              width: rendered.width,
              height: rendered.height,
              isFullPage: true,
            },
          ],
        })
      } else {
        let pageObj = null
        let paragraphs = []
        try {
          pageObj = await pdfDoc.getPage(p)
          const textContent = await pageObj.getTextContent()
          paragraphs = extractStructuredParagraphsFromTextContent(textContent)
        } finally {
          try {
            pageObj?.cleanup?.()
          } catch {
            /* Ignore cleanup errors. */
          }
        }

        const pageChars = paragraphs.reduce((sum, s) => sum + s.length, 0)
        extractedCharCount += pageChars

        const paraHtml =
          paragraphs.length > 0
            ? paragraphs.map((txt) => `  <p>${escapeXml(txt)}</p>`).join('\n')
            : `  <p><em>(Page ${p} contains no selectable text.)</em></p>`

        zip.file(
          `OEBPS/${chapHref}`,
          `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" lang="en">
<head>
  <title>${escapeXml(chapTitle)}</title>
  <link rel="stylesheet" type="text/css" href="styles.css"/>
</head>
<body>
  <h2>${escapeXml(chapTitle)}</h2>
${paraHtml}
</body>
</html>`,
        )

        libraryChapters.push({
          title: chapTitle,
          paragraphs:
            paragraphs.length > 0 ? paragraphs : [`(Page ${p} contains no selectable text.)`],
        })
      }

      manifestItems.push(
        `<item id="${chapId}" href="${chapHref}" media-type="application/xhtml+xml"/>`,
      )
      spineItems.push(`<itemref idref="${chapId}"/>`)
      navLinks.push(`<li><a href="${chapHref}">${escapeXml(chapTitle)}</a></li>`)
      ncxPoints.push(
        `<navPoint id="navPoint-${p}" playOrder="${p + 1}"><navLabel><text>${escapeXml(chapTitle)}</text></navLabel><content src="${chapHref}"/></navPoint>`,
      )
    }

    onProgress?.({ percent: 91, label: 'Packaging valid EPUB archive…' })
    await yieldFrame()

    const bookUid = `urn:uuid:hbv-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
    const modifiedIso = `${new Date().toISOString().slice(0, 19)}Z`

    // 5. OEBPS/nav.xhtml (EPUB 3 Navigation Document)
    zip.file(
      'OEBPS/nav.xhtml',
      `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="en">
<head>
  <title>Table of Contents</title>
  <link rel="stylesheet" type="text/css" href="styles.css"/>
</head>
<body>
  <nav epub:type="toc" id="toc">
    <h1>Table of Contents</h1>
    <ol>
      ${navLinks.join('\n      ')}
    </ol>
  </nav>
</body>
</html>`,
    )

    // 6. OEBPS/toc.ncx (EPUB 2 backwards-compatible TOC)
    zip.file(
      'OEBPS/toc.ncx',
      `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head>
    <meta name="dtb:uid" content="${escapeXml(bookUid)}"/>
    <meta name="dtb:depth" content="1"/>
    <meta name="dtb:totalPageCount" content="${totalPages}"/>
    <meta name="dtb:maxPageNumber" content="${totalPages}"/>
  </head>
  <docTitle><text>${escapeXml(finalTitle)}</text></docTitle>
  <navMap>
    ${ncxPoints.join('\n    ')}
  </navMap>
</ncx>`,
    )

    // 7. OEBPS/content.opf
    zip.file(
      'OEBPS/content.opf',
      `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="BookId">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>${escapeXml(finalTitle)}</dc:title>
    <dc:creator>${escapeXml(finalAuthor)}</dc:creator>
    <dc:language>en</dc:language>
    <dc:identifier id="BookId">${escapeXml(bookUid)}</dc:identifier>
    <meta property="dcterms:modified">${modifiedIso}</meta>
    <meta name="cover" content="cover-image"/>
  </metadata>
  <manifest>
    ${manifestItems.join('\n    ')}
  </manifest>
  <spine toc="ncx">
    ${spineItems.join('\n    ')}
  </spine>
</package>`,
    )

    const blob = await zip.generateAsync({
      type: 'blob',
      mimeType: 'application/epub+zip',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    })

    const warning =
      safeMode === 'reflowable' && extractedCharCount < 40
        ? 'Very little selectable text was found — this PDF may be scanned or image-based. Try switching to "Image Pages" mode for crisp page-by-page visuals!'
        : ''

    onProgress?.({ percent: 100, label: 'Conversion complete!' })

    return {
      direction: 'pdf-to-epub',
      blob,
      fileName: `${slugifyFileBase(finalTitle, 'book')}.epub`,
      title: finalTitle,
      author: finalAuthor,
      pageCount: totalPages,
      mode: safeMode,
      fileSize: blob.size,
      coverImage: coverThumbUrl || coverRender.dataUrl,
      warning,
      libraryBookDraft: {
        title: finalTitle,
        author: finalAuthor,
        description: `Converted from PDF (${totalPages} ${totalPages === 1 ? 'page' : 'pages'}, ${safeMode === 'images' ? 'Image Pages' : 'Reflowable Text'}).`,
        coverImage: coverThumbUrl || coverRender.dataUrl,
        chapters: libraryChapters,
      },
    }
  } finally {
    handle?.destroy?.()
  }
}

export function triggerBlobDownload(blob, filename) {
  if (!blob) return Promise.resolve({ method: 'none', filename: '', cancelled: false })
  return exportFileToDevice(blob, filename || 'converted-file', {
    mimeType: blob.type || 'application/octet-stream',
  })
}
