/**
 * Zero-dependency client-side book importer supporting .txt, .md, and .epub files.
 * Extracts title, author, description, embedded cover image, and structured chapters
 * [{ title, paragraphs: Array<string | { type: 'image', src: string, alt?: string, width?: number, height?: number, isFullPage?: boolean }> }].
 */

function stripExt(filename) {
  return filename.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'Imported Book'
}

function splitParagraphs(raw) {
  return raw
    .replace(/\r\n?/g, '\n')
    .split(/\n{2,}/)
    .map((block) => block.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
}

function chunkParagraphs(paragraphs, perChapter = 14) {
  if (paragraphs.length === 0) {
    return [{ title: 'Chapter 1', paragraphs: ['(This book has no readable text yet.)'] }]
  }
  const chapters = []
  for (let i = 0; i < paragraphs.length; i += perChapter) {
    chapters.push({
      title: `Chapter ${chapters.length + 1}`,
      paragraphs: paragraphs.slice(i, i + perChapter),
    })
  }
  return chapters
}

export function parsePlainTextBook(text, filename) {
  const clean = text.replace(/\r\n?/g, '\n')
  const headingRegex = /^(?:#{1,3}\s+(.+)|(chapter\s+(?:\d+|[ivxlcdm]+)(?:\s*[:.\-–—]\s*.*)?))$/gim
  const matches = [...clean.matchAll(headingRegex)]

  const chapters = []
  if (matches.length >= 1) {
    const preamble = clean.slice(0, matches[0].index).trim()
    if (preamble) {
      const preParas = splitParagraphs(preamble)
      if (preParas.length > 0) {
        chapters.push({ title: 'Prologue', paragraphs: preParas })
      }
    }
    matches.forEach((match, idx) => {
      const title = (match[1] || match[2] || `Chapter ${idx + 1}`).trim()
      const bodyStart = match.index + match[0].length
      const bodyEnd = idx + 1 < matches.length ? matches[idx + 1].index : clean.length
      const paragraphs = splitParagraphs(clean.slice(bodyStart, bodyEnd))
      if (paragraphs.length > 0) {
        chapters.push({ title, paragraphs })
      }
    })
  }

  const finalChapters =
    chapters.length > 0 ? chapters : chunkParagraphs(splitParagraphs(clean))

  return {
    title: stripExt(filename),
    author: 'Imported',
    description: `Imported from ${filename}.`,
    coverImage: '',
    imageCount: 0,
    chapters: finalChapters,
  }
}

/* ---- Minimal ZIP reader for .epub files (Stored + Deflate via native DecompressionStream) ---- */

function findEndOfCentralDirectory(view) {
  const minOffset = Math.max(0, view.byteLength - 65557)
  for (let i = view.byteLength - 22; i >= minOffset; i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) return i
  }
  return -1
}

async function inflateRaw(bytes) {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('This browser does not support EPUB decompression.')
  }
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
  const buf = await new Response(stream).arrayBuffer()
  return new Uint8Array(buf)
}

export async function unzipEntries(buffer) {
  const bytes = new Uint8Array(buffer)
  const view = new DataView(buffer)
  const eocd = findEndOfCentralDirectory(view)
  if (eocd === -1) throw new Error('Invalid ZIP archive (missing ZIP header).')

  const totalEntries = view.getUint16(eocd + 10, true)
  let offset = view.getUint32(eocd + 16, true)
  const decoder = new TextDecoder('utf-8')
  const files = new Map()
  const lowerIndex = new Map()

  for (let i = 0; i < totalEntries; i += 1) {
    if (view.getUint32(offset, true) !== 0x02014b50) break
    const method = view.getUint16(offset + 10, true)
    const compressedSize = view.getUint32(offset + 20, true)
    const nameLen = view.getUint16(offset + 28, true)
    const extraLen = view.getUint16(offset + 30, true)
    const commentLen = view.getUint16(offset + 32, true)
    const localHeaderOffset = view.getUint32(offset + 42, true)
    const name = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLen))

    offset += 46 + nameLen + extraLen + commentLen

    if (name.endsWith('/')) continue
    if (view.getUint32(localHeaderOffset, true) !== 0x04034b50) continue

    const localNameLen = view.getUint16(localHeaderOffset + 26, true)
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true)
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen
    const slice = bytes.subarray(dataStart, dataStart + compressedSize)

    const entry = { method, slice }
    files.set(name, entry)
    lowerIndex.set(name.toLowerCase(), entry)
  }

  function lookup(path) {
    if (!path) return null
    const clean = path.replace(/^\/+/, '')
    let decoded = clean
    try {
      decoded = decodeURIComponent(clean)
    } catch {
      /* Keep raw path if percent-encoding is malformed. */
    }
    return (
      files.get(clean) ??
      files.get(decoded) ??
      lowerIndex.get(clean.toLowerCase()) ??
      lowerIndex.get(decoded.toLowerCase()) ??
      null
    )
  }

  async function readBytes(path) {
    const entry = lookup(path)
    if (!entry) return null
    if (entry.method === 0) return entry.slice
    if (entry.method === 8) return inflateRaw(entry.slice)
    return null
  }

  async function readText(path) {
    const raw = await readBytes(path)
    if (!raw) return null
    return decoder.decode(raw)
  }

  return { files, readBytes, readText }
}

function resolvePath(baseDir, href) {
  const cleanHref = (href || '').split('#')[0].split('?')[0]
  let decodedHref = cleanHref
  try {
    decodedHref = decodeURIComponent(cleanHref)
  } catch {
    /* Keep raw href if malformed. */
  }
  const combined = baseDir ? `${baseDir}/${decodedHref}` : decodedHref
  const parts = combined.split('/')
  const out = []
  for (const part of parts) {
    if (!part || part === '.') continue
    if (part === '..') out.pop()
    else out.push(part)
  }
  return out.join('/')
}

function splitHrefAndFragment(baseDir, rawHref) {
  const [pathPart, fragPart = ''] = (rawHref || '').split('#')
  const fullPath = resolvePath(baseDir, pathPart)
  let fragment = fragPart
  try {
    fragment = decodeURIComponent(fragPart)
  } catch {
    /* Keep raw fragment. */
  }
  return { fullPath, fragment }
}

function dirOf(path) {
  return path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : ''
}

function guessImageMime(path, declaredType = '') {
  if (declaredType && declaredType.startsWith('image/')) return declaredType
  const lower = (path || '').toLowerCase()
  if (lower.endsWith('.png')) return 'image/png'
  if (lower.endsWith('.webp')) return 'image/webp'
  if (lower.endsWith('.gif')) return 'image/gif'
  if (lower.endsWith('.svg')) return 'image/svg+xml'
  return 'image/jpeg'
}

function bytesToBase64DataUrl(bytes, mime) {
  let binary = ''
  const chunkSize = 0x8000
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize))
  }
  return `data:${mime};base64,${btoa(binary)}`
}

/**
 * Determine whether an image is a full-page book illustration / manga page
 * versus a short horizontal chapter heading graphic or ornament.
 */
function classifyFullPageImage(width, height) {
  if (!width || !height) return false
  const ratio = height / width
  // Portrait / tall or large near-square illustration (not a wide/short heading banner)
  return (height >= 360 && ratio >= 0.78) || (height >= 520 && ratio >= 0.65)
}

async function bytesToOptimizedImage(bytes, mime, maxWidth = 960, quality = 0.82) {
  if (!bytes || bytes.length === 0) return null
  if (mime === 'image/gif' || mime === 'image/svg+xml' || typeof document === 'undefined') {
    return {
      src: bytesToBase64DataUrl(bytes, mime),
      width: 0,
      height: 0,
      isFullPage: false,
    }
  }

  const blob = new Blob([bytes], { type: mime })
  const objectUrl = URL.createObjectURL(blob)
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = reject
      el.src = objectUrl
    })

    const naturalW = img.naturalWidth || img.width
    const naturalH = img.naturalHeight || img.height
    if (!naturalW || !naturalH) {
      return {
        src: bytesToBase64DataUrl(bytes, mime),
        width: 0,
        height: 0,
        isFullPage: false,
      }
    }

    const scale = naturalW > maxWidth ? maxWidth / naturalW : 1
    const targetW = Math.max(1, Math.round(naturalW * scale))
    const targetH = Math.max(1, Math.round(naturalH * scale))

    const canvas = document.createElement('canvas')
    canvas.width = targetW
    canvas.height = targetH
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      return {
        src: bytesToBase64DataUrl(bytes, mime),
        width: naturalW,
        height: naturalH,
        isFullPage: classifyFullPageImage(naturalW, naturalH),
      }
    }

    ctx.drawImage(img, 0, 0, targetW, targetH)
    const webp = canvas.toDataURL('image/webp', quality)
    const src = webp.startsWith('data:image/webp')
      ? webp
      : canvas.toDataURL(mime === 'image/png' ? 'image/png' : 'image/jpeg', quality)

    return {
      src,
      width: targetW,
      height: targetH,
      isFullPage: classifyFullPageImage(naturalW, naturalH),
    }
  } catch {
    return {
      src: bytesToBase64DataUrl(bytes, mime),
      width: 0,
      height: 0,
      isFullPage: false,
    }
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}

function getSvgImageHref(el) {
  return (
    el.getAttribute('href') ||
    el.getAttribute('xlink:href') ||
    el.getAttributeNS?.('http://www.w3.org/1999/xlink', 'href') ||
    ''
  )
}

const CHAPTER_HEADING_RE =
  /^(?:prologue|epilogue|interlude|afterword|preface|introduction|appendix|chapter\s+(?:\d+|[ivxlcdm]+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)(?:\s*[:.\-–—].*)?|part\s+(?:\d+|[ivxlcdm]+)(?:\s*[:.\-–—].*)?|act\s+(?:\d+|[ivxlcdm]+)(?:\s*[:.\-–—].*)?)$/i

function isStandaloneChapterHeading(text) {
  const clean = (text || '').replace(/\s+/g, ' ').trim()
  if (!clean || clean.length > 96) return false
  return CHAPTER_HEADING_RE.test(clean)
}

/**
 * Parse EPUB 3 nav.xhtml or EPUB 2 toc.ncx into ordered TOC entries:
 * [{ title, baseTitle, numberLabel, customNumbered, fullPath, fragment }]
 */
async function parseEpubToc(opfDoc, opfDir, manifest, readText) {
  const parser = new DOMParser()
  const entries = []

  // Check optional Hongakure OPF metadata backup for separate numberLabel + title
  const opfLabelMetaByPath = new Map()
  let opfCustomNumbering = false
  for (const meta of [...opfDoc.getElementsByTagName('meta')]) {
    const mName = (meta.getAttribute('name') || '').toLowerCase()
    const mContent = meta.getAttribute('content') || ''
    if (mName === 'hongakure:numbering' && mContent.toLowerCase() === 'custom') {
      opfCustomNumbering = true
    } else if (mName === 'hongakure:chapter-labels' && mContent) {
      try {
        const parsed = JSON.parse(mContent)
        if (Array.isArray(parsed)) {
          opfCustomNumbering = true
          for (const row of parsed) {
            if (!row || typeof row !== 'object' || !row.href) continue
            const p = resolvePath(opfDir, row.href)
            const info = {
              label: typeof row.label === 'string' ? row.label.trim() : '',
              title: typeof row.title === 'string' ? row.title.trim() : '',
            }
            opfLabelMetaByPath.set(p.toLowerCase(), info)
          }
        }
      } catch {
        /* Optional metadata fallback. */
      }
    }
  }

  // Try EPUB 3 navigation document (properties="nav")
  let navItem = null
  for (const item of manifest.values()) {
    if (item.properties.split(/\s+/).includes('nav')) {
      navItem = item
      break
    }
  }
  if (navItem) {
    const navPath = resolvePath(opfDir, navItem.href)
    const navHtml = await readText(navPath)
    if (navHtml) {
      const navDir = dirOf(navPath)
      const navDoc = parser.parseFromString(navHtml, 'text/html')
      const tocNav =
        navDoc.querySelector('nav[epub\\:type~="toc"], nav[role="doc-toc"], nav#toc, nav') ??
        navDoc.body
      const navCustomNumbering =
        opfCustomNumbering ||
        Boolean(navDoc.querySelector('nav[data-hongakure-numbering="custom"]'))
      if (tocNav) {
        for (const a of [...tocNav.querySelectorAll('a[href]')]) {
          const title = a.textContent.replace(/\s+/g, ' ').trim()
          const href = a.getAttribute('href')
          if (!title || !href) continue
          const { fullPath, fragment } = splitHrefAndFragment(navDir, href)
          if (!fullPath) continue
          const hasNavAttrs =
            a.hasAttribute('data-hongakure-label') || a.hasAttribute('data-hongakure-title')
          const opfMeta = opfLabelMetaByPath.get(fullPath.toLowerCase()) || null
          const numberLabel = hasNavAttrs
            ? (a.getAttribute('data-hongakure-label') || '').trim()
            : opfMeta?.label || ''
          const baseTitle = hasNavAttrs
            ? (a.getAttribute('data-hongakure-title') || '').trim()
            : opfMeta?.title || ''
          entries.push({
            title,
            baseTitle,
            numberLabel,
            customNumbered: Boolean(navCustomNumbering || hasNavAttrs || opfMeta),
            fullPath,
            fragment,
          })
        }
      }
    }
  }

  // Fallback to EPUB 2 NCX (toc.ncx)
  if (entries.length === 0) {
    const spineEl = opfDoc.getElementsByTagName('spine')[0]
    const tocId = spineEl?.getAttribute('toc') || ''
    let ncxItem = tocId ? manifest.get(tocId) : null
    if (!ncxItem) {
      for (const item of manifest.values()) {
        if (
          item.mediaType.includes('dtbncx') ||
          item.href.toLowerCase().endsWith('.ncx')
        ) {
          ncxItem = item
          break
        }
      }
    }
    if (ncxItem) {
      const ncxPath = resolvePath(opfDir, ncxItem.href)
      const ncxXml = await readText(ncxPath)
      if (ncxXml) {
        const ncxDir = dirOf(ncxPath)
        const ncxDoc = parser.parseFromString(ncxXml, 'application/xml')
        for (const point of [...ncxDoc.getElementsByTagName('navPoint')]) {
          const labelEl = point.getElementsByTagName('text')[0]
          const contentEl = point.getElementsByTagName('content')[0]
          const title = labelEl?.textContent?.replace(/\s+/g, ' ').trim() || ''
          const src = contentEl?.getAttribute('src') || ''
          if (!title || !src) continue
          const { fullPath, fragment } = splitHrefAndFragment(ncxDir, src)
          if (!fullPath) continue
          const opfMeta = opfLabelMetaByPath.get(fullPath.toLowerCase()) || null
          entries.push({
            title,
            baseTitle: opfMeta?.title || '',
            numberLabel: opfMeta?.label || '',
            customNumbered: Boolean(opfCustomNumbering || opfMeta),
            fullPath,
            fragment,
          })
        }
      }
    }
  }

  return entries
}

function isExternalHref(rawHref) {
  return /^(?:https?:|mailto:|tel:|javascript:|data:|blob:|ftp:)/i.test(String(rawHref || '').trim())
}

function parseInternalLinkHref(rawHref, chapterPath) {
  const trimmed = String(rawHref || '').trim()
  if (!trimmed || isExternalHref(trimmed)) {
    return { isInternal: false, rawHref: trimmed, targetPath: '', fragment: '' }
  }
  const hashIdx = trimmed.indexOf('#')
  const pathPart = hashIdx >= 0 ? trimmed.slice(0, hashIdx) : trimmed
  const fragRaw = hashIdx >= 0 ? trimmed.slice(hashIdx + 1) : ''
  let fragment = fragRaw
  try {
    fragment = decodeURIComponent(fragRaw)
  } catch {
    /* Keep raw fragment. */
  }
  const targetPath = pathPart ? resolvePath(dirOf(chapterPath), pathPart) : chapterPath
  return {
    isInternal: true,
    rawHref: trimmed,
    targetPath,
    fragment: fragment.trim(),
  }
}

/**
 * Extract one or more chapters from a single EPUB spine XHTML file.
 * Handles single-chapter files, multi-chapter files linked by TOC #fragments,
 * and multi-chapter files separated by <h1>/<h2>/<h3> or "Chapter X" paragraphs.
 */
async function extractChaptersFromHtml(
  html,
  chapterPath,
  fallbackTitle,
  tocEntriesForFile,
  loadImage,
  referencedFragments = null,
) {
  const parser = new DOMParser()
  const doc = parser.parseFromString(html, 'text/html')
  doc.querySelectorAll('script, style, nav').forEach((node) => node.remove())

  const chapterDir = dirOf(chapterPath)

  // Map fragment IDs inside this file to TOC entries (preserving custom numberLabel + baseTitle)
  const fragmentEntryMap = new Map()
  let fileRootTocEntry = null
  for (const toc of tocEntriesForFile) {
    if (!toc.fragment) {
      if (!fileRootTocEntry) fileRootTocEntry = toc
    } else if (!fragmentEntryMap.has(toc.fragment)) {
      fragmentEntryMap.set(toc.fragment, toc)
    }
  }
  const hasFragmentToc = fragmentEntryMap.size > 0
  const fileRootTocTitle = fileRootTocEntry?.title || ''

  const firstHeadingText =
    doc.querySelector('h1, h2, h3')?.textContent?.replace(/\s+/g, ' ').trim() || ''

  const toChapterRecord = (state) => {
    const rec = { title: state.title, paragraphs: state.paragraphs, sourcePath: chapterPath }
    if (state.baseTitle) rec.baseTitle = state.baseTitle
    if (typeof state.numberLabel === 'string' && (state.numberLabel || state.customNumbered)) {
      rec.numberLabel = state.numberLabel
    }
    if (state.customNumbered) rec.customNumbered = true
    if (state.fitSinglePage) rec.fitSinglePage = true
    if (state.firstPageId) rec.firstPageId = state.firstPageId
    if (state.firstPageTitle) rec.firstPageTitle = state.firstPageTitle
    if (state.anchorIds && state.anchorIds.size > 0) rec._anchorIds = [...state.anchorIds]
    return rec
  }

  const extractRichTextFromEl = (el, tag) => {
    const localAnchorIds = []
    const seenIds = new Set()
    const collectId = (val) => {
      const clean = String(val || '').trim()
      if (!clean || seenIds.has(clean)) return
      if (!referencedFragments || referencedFragments.has(clean)) {
        seenIds.add(clean)
        localAnchorIds.push(clean)
      }
    }
    collectId(el.getAttribute?.('id'))
    el.querySelectorAll?.('[id], a[name]').forEach((child) => {
      collectId(child.getAttribute('id') || child.getAttribute('name'))
    })

    const rawSegments = []
    let hasInternalLink = false

    const pushStr = (str) => {
      const norm = String(str || '').replace(/\s+/g, ' ')
      if (!norm) return
      if (rawSegments.length > 0 && typeof rawSegments[rawSegments.length - 1] === 'string') {
        rawSegments[rawSegments.length - 1] += norm
      } else {
        rawSegments.push(norm)
      }
    }

    const walkInline = (n) => {
      if (!n) return
      if (n.nodeType === 3) {
        pushStr(n.nodeValue)
        return
      }
      if (n.nodeType !== 1) return
      const t = n.tagName.toLowerCase()
      if (t === 'img' || t === 'image' || t === 'svg' || t === 'script' || t === 'style') return
      if (t === 'br') {
        pushStr(' ')
        return
      }
      if (t === 'a' && n.hasAttribute('href')) {
        const rawHref = (n.getAttribute('href') || '').trim()
        const linkText = (n.textContent || '').replace(/\s+/g, ' ').trim()
        if (!linkText) return
        const parsed = parseInternalLinkHref(rawHref, chapterPath)
        if (parsed.isInternal && (parsed.targetPath || parsed.fragment)) {
          hasInternalLink = true
          const styleMode = n.classList?.contains('hongakure-link-standard')
            ? 'standard'
            : 'subtle'
          rawSegments.push({
            type: 'link',
            text: linkText,
            href: rawHref,
            targetPath: parsed.targetPath,
            targetChapterIndex: -1,
            fragment: parsed.fragment,
            styleMode,
          })
          return
        }
        pushStr(linkText)
        return
      }
      for (const child of n.childNodes || []) walkInline(child)
    }

    for (const child of el.childNodes || []) walkInline(child)

    if (rawSegments.length > 0 && typeof rawSegments[0] === 'string') {
      rawSegments[0] = rawSegments[0].replace(/^\s+/, '')
      if (!rawSegments[0]) rawSegments.shift()
    }
    if (rawSegments.length > 0 && typeof rawSegments[rawSegments.length - 1] === 'string') {
      rawSegments[rawSegments.length - 1] = rawSegments[rawSegments.length - 1].replace(/\s+$/, '')
      if (!rawSegments[rawSegments.length - 1]) rawSegments.pop()
    }

    const fullText = rawSegments
      .map((s) => (typeof s === 'string' ? s : s.text || ''))
      .join('')
      .replace(/\s+/g, ' ')
      .trim()

    if (!fullText) return { text: '', richBlock: null, anchorIds: localAnchorIds }
    if (!hasInternalLink) return { text: fullText, richBlock: null, anchorIds: localAnchorIds }

    const align = readAlignFromEl(el)
    const richBlock = {
      type: 'rich-text',
      tag,
      text: fullText,
      segments: rawSegments,
    }
    if (localAnchorIds.length > 0) richBlock.anchorIds = localAnchorIds
    if (align) richBlock.align = align
    return { text: fullText, richBlock, anchorIds: localAnchorIds }
  }

  const readAlignFromEl = (el) => {
    const check = (n) => {
      if (!n || n.nodeType !== 1) return ''
      if (n.classList?.contains('hongakure-align-left')) return 'left'
      if (n.classList?.contains('hongakure-align-right')) return 'right'
      if (n.classList?.contains('hongakure-align-center')) return 'center'
      const ta = (n.style?.textAlign || '').toLowerCase()
      if (ta === 'left' || ta === 'right' || ta === 'center') return ta
      return ''
    }
    return check(el) || check(el?.parentElement)
  }

  const readMaxHeightPctFromEl = (el) => {
    if (!el || el.nodeType !== 1) return 0
    const attr = Number(el.getAttribute('data-hongakure-max-h'))
    if (Number.isFinite(attr) && attr >= 15 && attr <= 100) return Math.round(attr)
    const mh = String(el.style?.maxHeight || '').match(/^(\d+(?:\.\d+)?)\s*(?:vh|%)$/i)
    if (mh) return Math.min(100, Math.max(15, Math.round(Number(mh[1]))))
    return 0
  }

  const extractImageBlock = async (imgNode, allowDuplicate = false) => {
    const t = imgNode.tagName.toLowerCase()
    const rawSrc = t === 'img' ? imgNode.getAttribute('src') : getSvgImageHref(imgNode)
    const alt = (imgNode.getAttribute('alt') || '').replace(/\s+/g, ' ').trim()
    if (!rawSrc || rawSrc.startsWith('http://') || rawSrc.startsWith('https://')) {
      return { alt, block: null }
    }
    const align = readAlignFromEl(imgNode)
    const maxHeightPct = readMaxHeightPctFromEl(imgNode)
    const explicitFullPage = imgNode.classList?.contains('hongakure-img-fullpage') || maxHeightPct >= 90

    if (rawSrc.startsWith('data:image/')) {
      const block = {
        type: 'image',
        src: rawSrc,
        alt,
        width: 0,
        height: 0,
        isFullPage: Boolean(explicitFullPage),
      }
      if (align) block.align = align
      if (maxHeightPct) block.maxHeightPct = maxHeightPct
      return { alt, block }
    }

    const fullImgPath = resolvePath(chapterDir, rawSrc)
    if (!fullImgPath) return { alt, block: null }
    if (!allowDuplicate && seenImgPathsInChapter.has(fullImgPath)) {
      return { alt, block: null }
    }
    seenImgPathsInChapter.add(fullImgPath)
    const imgData = await loadImage(fullImgPath, 960, 0.82)
    if (!imgData?.src) return { alt, block: null }
    const insideHeading = Boolean(imgNode.closest('h1, h2, h3'))
    const block = {
      type: 'image',
      src: imgData.src,
      alt,
      width: imgData.width,
      height: imgData.height,
      isFullPage: explicitFullPage
        ? true
        : maxHeightPct
          ? false
          : insideHeading
            ? false
            : Boolean(imgData.isFullPage),
    }
    if (align) block.align = align
    if (maxHeightPct) block.maxHeightPct = maxHeightPct
    return { alt, block }
  }

  const extractSinglePageItems = async (containerEl) => {
    const items = []
    const walkSingle = async (el) => {
      if (!el || el.nodeType !== 1) return
      const t = el.tagName.toLowerCase()
      if (t === 'img' || t === 'image') {
        const { block } = await extractImageBlock(el, true)
        if (block) items.push(block)
        return
      }
      if (['h1', 'h2', 'h3', 'h4'].includes(t)) {
        for (const im of [...el.querySelectorAll('img, image')]) {
          const { block } = await extractImageBlock(im, true)
          if (block) items.push(block)
        }
        const { text: txt, richBlock } = extractRichTextFromEl(el, t)
        if (richBlock) items.push(richBlock)
        else if (txt) items.push({ type: 'heading', level: Number(t[1]) || 2, text: txt })
        return
      }
      if (['p', 'blockquote', 'li', 'pre'].includes(t)) {
        for (const im of [...el.querySelectorAll('img, image')]) {
          const { block } = await extractImageBlock(im, true)
          if (block) items.push(block)
        }
        const { text: txt, richBlock } = extractRichTextFromEl(el, t)
        if (richBlock) items.push(richBlock)
        else if (txt) items.push(txt)
        return
      }
      if (t === 'div' || t === 'section' || t === 'article' || t === 'figure') {
        const hasNested = Boolean(
          el.querySelector('p, h1, h2, h3, h4, blockquote, li, pre, div, section, article, figure, img, image, svg'),
        )
        if (!hasNested) {
          const { text: txt, richBlock } = extractRichTextFromEl(el, 'p')
          if (richBlock) items.push(richBlock)
          else if (txt) items.push(txt)
          return
        }
      }
      for (const child of [...el.childNodes]) {
        if (child.nodeType === 1) await walkSingle(child)
        else if (child.nodeType === 3) {
          const txt = (child.nodeValue || '').replace(/\s+/g, ' ').trim()
          if (txt && el === containerEl) items.push(txt)
        }
      }
    }
    for (const child of [...containerEl.childNodes]) {
      if (child.nodeType === 1) await walkSingle(child)
      else if (child.nodeType === 3) {
        const txt = (child.nodeValue || '').replace(/\s+/g, ' ').trim()
        if (txt) items.push(txt)
      }
    }
    return items
  }

  const chapters = []
  let current = {
    title: fileRootTocTitle || firstHeadingText || fallbackTitle,
    baseTitle: fileRootTocEntry?.baseTitle || '',
    numberLabel: fileRootTocEntry?.numberLabel || '',
    customNumbered: Boolean(fileRootTocEntry?.customNumbered),
    fitSinglePage: false,
    firstPageId: '',
    firstPageTitle: '',
    anchorIds: new Set(),
    titleSet: Boolean(fileRootTocTitle),
    paragraphs: [],
  }
  let seenImgPathsInChapter = new Set()
  const handledSinglePages = new Set()
  let seenPageSectionsInCurrent = 0

  const startNewChapter = (title, meta = null) => {
    if (current.paragraphs.length > 0) {
      chapters.push(toChapterRecord(current))
    }
    current = {
      title: title || fallbackTitle,
      baseTitle: meta?.baseTitle || '',
      numberLabel: meta?.numberLabel || '',
      customNumbered: Boolean(meta?.customNumbered),
      fitSinglePage: false,
      firstPageId: '',
      firstPageTitle: '',
      anchorIds: new Set(),
      titleSet: Boolean(title),
      paragraphs: [],
    }
    seenImgPathsInChapter = new Set()
    seenPageSectionsInCurrent = 0
  }

  const walker = doc.createTreeWalker(doc.body || doc.documentElement, NodeFilter.SHOW_ELEMENT)
  let node = walker.nextNode()
  while (node) {
    const enclosingSingle = node.closest?.('.hongakure-single-page')
    if (enclosingSingle && handledSinglePages.has(enclosingSingle)) {
      node = walker.nextNode()
      continue
    }

    const tag = node.tagName.toLowerCase()
    const nodeId = node.getAttribute('id') || node.getAttribute('name') || ''

    // Split Trigger A: Explicit TOC fragment anchor inside this file
    if (nodeId && fragmentEntryMap.has(nodeId)) {
      const tocEntry = fragmentEntryMap.get(nodeId)
      fragmentEntryMap.delete(nodeId)
      if (current.paragraphs.length > 0) {
        startNewChapter(tocEntry.title, tocEntry)
      } else {
        current.title = tocEntry.title
        current.baseTitle = tocEntry.baseTitle || ''
        current.numberLabel = tocEntry.numberLabel || ''
        current.customNumbered = Boolean(tocEntry.customNumbered)
        current.titleSet = true
      }
    }

    if (nodeId) {
      current.anchorIds.add(nodeId)
      if (
        referencedFragments?.has(nodeId) &&
        !node.classList?.contains('hongakure-page') &&
        !node.classList?.contains('hongakure-single-page') &&
        !['p', 'blockquote', 'li', 'h1', 'h2', 'h3'].includes(tag)
      ) {
        current.paragraphs.push({ type: 'anchor', id: nodeId })
      }
    }

    if (node.classList?.contains('hongakure-page') && !node.classList?.contains('hongakure-single-page')) {
      const pId = node.getAttribute('id') || ''
      const pTitle = (node.getAttribute('data-page-title') || '').trim()
      if (pId) current.anchorIds.add(pId)
      if (seenPageSectionsInCurrent === 0) {
        if (pId && !current.firstPageId) current.firstPageId = pId
        if (pTitle && !current.firstPageTitle) current.firstPageTitle = pTitle
      } else if (current.paragraphs.length > 0) {
        const pb = { type: 'page-break' }
        if (pId) pb.pageId = pId
        if (pTitle) pb.pageTitle = pTitle
        current.paragraphs.push(pb)
      }
      seenPageSectionsInCurrent += 1
      node = walker.nextNode()
      continue
    }

    if (node.classList?.contains('hongakure-single-page')) {
      handledSinglePages.add(node)
      const items = await extractSinglePageItems(node)
      if (items.length > 0) {
        const pId = node.getAttribute('id') || ''
        const pTitle = (node.getAttribute('data-page-title') || '').trim()
        if (pId) current.anchorIds.add(pId)
        const rawScope = node.getAttribute('data-hongakure-single-page')
        const scope =
          rawScope === 'chapter'
            ? 'chapter'
            : node.classList.contains('hongakure-page')
              ? 'page'
              : 'section'
        if (scope === 'chapter') current.fitSinglePage = true
        if (seenPageSectionsInCurrent === 0) {
          if (pId && !current.firstPageId) current.firstPageId = pId
          if (pTitle && !current.firstPageTitle) current.firstPageTitle = pTitle
        }
        const spBlock = { type: 'single-page', scope, items }
        if (pId) spBlock.pageId = pId
        if (pTitle) spBlock.pageTitle = pTitle
        current.paragraphs.push(spBlock)
        seenPageSectionsInCurrent += 1
      }
      node = walker.nextNode()
      continue
    }

    if (node.classList?.contains('hongakure-page-break') || tag === 'hr') {
      if (current.paragraphs.length > 0) {
        current.paragraphs.push({ type: 'page-break' })
      }
      node = walker.nextNode()
      continue
    }

    const inlineStyle = node.getAttribute('style') || ''
    if (/(?:page-)?break-before\s*:\s*(?:always|page)/i.test(inlineStyle) && current.paragraphs.length > 0) {
      current.paragraphs.push({ type: 'page-break' })
    }

    if (tag === 'img' || tag === 'image') {
      const { alt, block } = await extractImageBlock(node, false)
      // If an image heading carries alt text like "Chapter 1: Holidays", use it if chapter has no title yet
      if (alt && !current.titleSet && isStandaloneChapterHeading(alt) && current.paragraphs.length === 0) {
        current.title = alt
        current.titleSet = true
      }
      if (block) current.paragraphs.push(block)
    } else if (tag === 'h1' || tag === 'h2' || tag === 'h3') {
      const { text: headingText, richBlock, anchorIds } = extractRichTextFromEl(node, tag)
      if (headingText) {
        const shouldSplit =
          !richBlock &&
          current.paragraphs.length > 0 &&
          !fileRootTocEntry?.customNumbered &&
          (!hasFragmentToc || isStandaloneChapterHeading(headingText)) &&
          (tag === 'h1' || tag === 'h2' || isStandaloneChapterHeading(headingText))
        if (shouldSplit) {
          startNewChapter(headingText)
          for (const aid of anchorIds) {
            current.anchorIds.add(aid)
            current.paragraphs.push({ type: 'anchor', id: aid })
          }
        } else if (!current.titleSet && current.paragraphs.length === 0 && !richBlock) {
          current.title = headingText
          current.titleSet = true
          for (const aid of anchorIds) {
            current.anchorIds.add(aid)
            current.paragraphs.push({ type: 'anchor', id: aid })
          }
        } else if (richBlock) {
          anchorIds.forEach((aid) => current.anchorIds.add(aid))
          current.paragraphs.push(richBlock)
        } else if (headingText !== current.title && headingText !== current.baseTitle) {
          for (const aid of anchorIds) {
            current.anchorIds.add(aid)
            current.paragraphs.push({ type: 'anchor', id: aid })
          }
          current.paragraphs.push(headingText)
        }
      }
    } else if (tag === 'p' || tag === 'blockquote' || tag === 'li') {
      const parentBlock = node.parentElement?.closest('p, blockquote, li')
      if (!parentBlock) {
        const { text, richBlock, anchorIds } = extractRichTextFromEl(node, tag)
        if (text.length > 0) {
          // Split Trigger C: Standalone "Chapter X" / "Prologue" / "Epilogue" paragraph inside a combined file
          if (
            !richBlock &&
            tag === 'p' &&
            !hasFragmentToc &&
            !fileRootTocEntry?.customNumbered &&
            isStandaloneChapterHeading(text)
          ) {
            if (current.paragraphs.length > 0) {
              startNewChapter(text)
            } else {
              current.title = text
              current.titleSet = true
            }
            for (const aid of anchorIds) {
              current.anchorIds.add(aid)
              current.paragraphs.push({ type: 'anchor', id: aid })
            }
          } else if (richBlock) {
            anchorIds.forEach((aid) => current.anchorIds.add(aid))
            current.paragraphs.push(richBlock)
          } else {
            for (const aid of anchorIds) {
              current.anchorIds.add(aid)
              current.paragraphs.push({ type: 'anchor', id: aid })
            }
            current.paragraphs.push(text)
          }
        }
      }
    }
    node = walker.nextNode()
  }

  if (current.paragraphs.length > 0) {
    chapters.push(toChapterRecord(current))
  }

  if (chapters.length === 0 && doc.body) {
    const fallbackParas = splitParagraphs(doc.body.textContent || '')
    if (fallbackParas.length > 0) {
      chapters.push(
        toChapterRecord({
          title: fileRootTocTitle || firstHeadingText || fallbackTitle,
          baseTitle: fileRootTocEntry?.baseTitle || '',
          numberLabel: fileRootTocEntry?.numberLabel || '',
          customNumbered: Boolean(fileRootTocEntry?.customNumbered),
          paragraphs: fallbackParas,
        }),
      )
    }
  }

  return chapters
}

export async function parseEpubBook(buffer, filename) {
  const { readBytes, readText } = await unzipEntries(buffer)
  const containerXml = await readText('META-INF/container.xml')
  if (!containerXml) throw new Error('Could not find META-INF/container.xml in EPUB.')

  const parser = new DOMParser()
  const containerDoc = parser.parseFromString(containerXml, 'application/xml')
  const rootfileEl = containerDoc.querySelector('rootfile')
  const opfPath = rootfileEl?.getAttribute('full-path')
  if (!opfPath) throw new Error('Could not locate OPF package file in EPUB.')

  const opfXml = await readText(opfPath)
  if (!opfXml) throw new Error('Could not read OPF manifest in EPUB.')

  const opfDir = dirOf(opfPath)
  const opfDoc = parser.parseFromString(opfXml, 'application/xml')

  const getMeta = (tag) => {
    const el =
      opfDoc.getElementsByTagName(`dc:${tag}`)[0] ?? opfDoc.getElementsByTagName(tag)[0]
    return el?.textContent?.replace(/\s+/g, ' ').trim() || ''
  }

  const title = getMeta('title') || stripExt(filename)
  const author = getMeta('creator') || 'Unknown Author'
  const description = getMeta('description') || `Imported from ${filename}.`

  const manifest = new Map()
  let coverManifestPath = ''

  // Check EPUB 2 <meta name="cover" content="cover-id" />
  let epub2CoverId = ''
  for (const meta of [...opfDoc.getElementsByTagName('meta')]) {
    if ((meta.getAttribute('name') || '').toLowerCase() === 'cover') {
      epub2CoverId = meta.getAttribute('content') || ''
      break
    }
  }

  const isImageItem = (item) =>
    Boolean(item) &&
    (item.mediaType.startsWith('image/') || /\.(jpe?g|png|webp|gif|svg)$/i.test(item.href))

  for (const item of [...opfDoc.getElementsByTagName('item')]) {
    const id = item.getAttribute('id')
    const href = item.getAttribute('href')
    const mediaType = item.getAttribute('media-type') || ''
    const properties = (item.getAttribute('properties') || '').toLowerCase()
    if (!id || !href) continue

    const entry = { id, href, mediaType, properties }
    manifest.set(id, entry)

    // Priority 1: EPUB 3 properties="cover-image"
    if (isImageItem(entry) && properties.split(/\s+/).includes('cover-image')) {
      coverManifestPath = resolvePath(opfDir, href)
    }
  }

  // Priority 2: EPUB 2 <meta name="cover"> (by manifest id or href, images only)
  if (!coverManifestPath && epub2CoverId) {
    const byId = manifest.get(epub2CoverId)
    if (isImageItem(byId)) {
      coverManifestPath = resolvePath(opfDir, byId.href)
    } else {
      for (const item of manifest.values()) {
        if (
          isImageItem(item) &&
          (item.href === epub2CoverId || item.href.endsWith(`/${epub2CoverId}`))
        ) {
          coverManifestPath = resolvePath(opfDir, item.href)
          break
        }
      }
    }
  }

  // Priority 3: Any manifest image with "cover" in its id or filename
  if (!coverManifestPath) {
    for (const item of manifest.values()) {
      if (isImageItem(item) && /cover/i.test(`${item.id} ${item.href}`)) {
        coverManifestPath = resolvePath(opfDir, item.href)
        break
      }
    }
  }

  const imageCache = new Map()
  async function loadImage(fullPath, maxWidth = 960, quality = 0.82) {
    const cacheKey = `${fullPath}@${maxWidth}`
    if (imageCache.has(cacheKey)) return imageCache.get(cacheKey)
    const raw = await readBytes(fullPath)
    if (!raw) return null
    const mime = guessImageMime(fullPath)
    const imgObj = await bytesToOptimizedImage(raw, mime, maxWidth, quality)
    imageCache.set(cacheKey, imgObj)
    return imgObj
  }

  const coverObj = coverManifestPath ? await loadImage(coverManifestPath, 520, 0.85) : null
  let coverImage = coverObj?.src || ''

  // Parse EPUB Table of Contents (nav.xhtml / toc.ncx) so multi-chapter spine files split accurately
  const tocEntries = await parseEpubToc(opfDoc, opfDir, manifest, readText)
  const tocByFile = new Map()
  for (const entry of tocEntries) {
    const key = entry.fullPath.toLowerCase()
    if (!tocByFile.has(key)) tocByFile.set(key, [])
    tocByFile.get(key).push(entry)
  }

  const spineIds = [...opfDoc.getElementsByTagName('itemref')]
    .map((ref) => ref.getAttribute('idref'))
    .filter(Boolean)

  const spineDocs = []
  const referencedFragments = new Set()

  for (const idref of spineIds) {
    const entry = manifest.get(idref)
    if (!entry) continue
    if (
      entry.mediaType &&
      !entry.mediaType.includes('html') &&
      !entry.mediaType.includes('xml')
    ) {
      continue
    }
    const fullPath = resolvePath(opfDir, entry.href)
    const html = await readText(fullPath)
    if (!html) continue
    for (const m of html.matchAll(/\bhref=["'][^"']*#([^"'#]+)["']/gi)) {
      let frag = m[1] || ''
      try {
        frag = decodeURIComponent(frag)
      } catch {
        /* Keep raw fragment. */
      }
      if (frag.trim()) referencedFragments.add(frag.trim())
    }
    spineDocs.push({ fullPath, html })
  }

  const chapters = []
  let imageCount = 0

  for (const { fullPath, html } of spineDocs) {
    const fileTocEntries = tocByFile.get(fullPath.toLowerCase()) ?? []
    const extracted = await extractChaptersFromHtml(
      html,
      fullPath,
      `Chapter ${chapters.length + 1}`,
      fileTocEntries,
      loadImage,
      referencedFragments,
    )
    for (const ch of extracted) {
      if (ch.paragraphs.length > 0) {
        const chapterImgs = ch.paragraphs.flatMap((b) => {
          if (b && typeof b === 'object' && b.type === 'image') return [b]
          if (b && typeof b === 'object' && b.type === 'single-page') {
            return (b.items || []).filter((sub) => sub && typeof sub === 'object' && sub.type === 'image')
          }
          return []
        })
        imageCount += chapterImgs.length
        // Priority 4 cover fallback: first image inside the first chapter/cover page
        if (!coverImage && chapters.length === 0 && chapterImgs.length > 0) {
          coverImage = chapterImgs[0].src
        }
        chapters.push(ch)
      }
    }
  }

  if (chapters.length === 0) {
    throw new Error('No readable text or images were found in this EPUB.')
  }

  // Resolve internal link targets to exact chapter indices across all extracted chapters
  const firstIdxByPath = new Map()
  const idxByPathAndAnchor = new Map()
  const idxByAnchorOnly = new Map()
  chapters.forEach((ch, ci) => {
    const pLower = String(ch.sourcePath || '').toLowerCase()
    if (pLower && !firstIdxByPath.has(pLower)) firstIdxByPath.set(pLower, ci)
    const anchors = Array.isArray(ch._anchorIds) ? ch._anchorIds : []
    for (const aid of anchors) {
      if (pLower && !idxByPathAndAnchor.has(`${pLower}#${aid}`)) {
        idxByPathAndAnchor.set(`${pLower}#${aid}`, ci)
      }
      if (!idxByAnchorOnly.has(aid)) idxByAnchorOnly.set(aid, ci)
    }
  })

  const resolveSegments = (blocks) => {
    for (const blk of blocks || []) {
      if (!blk || typeof blk !== 'object') continue
      if (blk.type === 'single-page') {
        resolveSegments(blk.items)
      } else if (blk.type === 'rich-text' && Array.isArray(blk.segments)) {
        for (const seg of blk.segments) {
          if (!seg || typeof seg !== 'object' || seg.type !== 'link') continue
          const pLower = String(seg.targetPath || '').toLowerCase()
          let targetIdx = -1
          if (pLower && seg.fragment && idxByPathAndAnchor.has(`${pLower}#${seg.fragment}`)) {
            targetIdx = idxByPathAndAnchor.get(`${pLower}#${seg.fragment}`)
          } else if (pLower && firstIdxByPath.has(pLower)) {
            targetIdx = firstIdxByPath.get(pLower)
          } else if (seg.fragment && idxByAnchorOnly.has(seg.fragment)) {
            targetIdx = idxByAnchorOnly.get(seg.fragment)
          }
          seg.targetChapterIndex = targetIdx
        }
      }
    }
  }

  for (const ch of chapters) {
    resolveSegments(ch.paragraphs)
    delete ch._anchorIds
  }

  return { title, author, description, coverImage, imageCount, chapters }
}

export async function importBookFile(file) {
  const lower = file.name.toLowerCase()
  if (lower.endsWith('.epub')) {
    const buffer = await file.arrayBuffer()
    return parseEpubBook(buffer, file.name)
  }
  if (lower.endsWith('.txt') || lower.endsWith('.md') || file.type.startsWith('text/')) {
    const text = await file.text()
    return parsePlainTextBook(text, file.name)
  }
  throw new Error('Please choose a .epub, .txt, or .md book file.')
}
