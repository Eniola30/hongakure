/**
 * Client-side EPUB Editor engine powered by statically imported JSZip.
 *
 * - Unpacks uploaded .epub archives in memory while preserving stylesheets,
 *   images, fonts, and untouched XHTML files so complex commercial EPUB
 *   styling is never accidentally lost.
 * - Also opens existing Library books into the same editable EPUB project model.
 * - Rebuilds spec-compliant EPUB archives with an uncompressed `mimetype` entry
 *   first, valid OPF 3.0 manifest/spine, EPUB 2 `toc.ncx`, and EPUB 3 `nav.xhtml`.
 */

import JSZip from 'jszip'
import {
  bookUsesCustomChapterNumbering,
  formatChapterTocDisplay,
} from './chapterNumbering.js'

export const HONGAKURE_LAYOUT_CSS_NAME = 'hongakure-layout.css'

export const HONGAKURE_LAYOUT_CSS = `/* Hongakure EPUB Layout Helpers (Pages, Single-Page Lock, Page Breaks & Alignment) */
.hongakure-page {
  display: block;
  box-sizing: border-box;
  margin: 0;
  padding: 0;
}

.hongakure-page + .hongakure-page {
  page-break-before: always;
  break-before: page;
}

.hongakure-page-break {
  display: block;
  height: 0;
  margin: 0;
  padding: 0;
  border: 0;
  page-break-before: always;
  break-before: page;
}

.hongakure-single-page {
  page-break-before: always;
  break-before: page;
  page-break-after: always;
  break-after: page;
  page-break-inside: avoid;
  break-inside: avoid;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  align-items: center;
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  height: 98vh;
  max-height: 100vh;
  padding: 0.55em 0.45em;
  margin: 0 auto;
  overflow: hidden;
  gap: 0.4em;
}

.hongakure-single-page:first-child {
  page-break-before: auto;
  break-before: auto;
}

.hongakure-single-page > * {
  max-width: 100%;
  margin-top: 0;
  margin-bottom: 0;
  flex-shrink: 1;
  min-height: 0;
}

.hongakure-single-page p,
.hongakure-single-page h1,
.hongakure-single-page h2,
.hongakure-single-page h3,
.hongakure-single-page h4,
.hongakure-single-page blockquote,
.hongakure-single-page ul,
.hongakure-single-page ol {
  line-height: 1.38;
  margin: 0.16em 0;
  flex-shrink: 0;
}

.hongakure-single-page figure {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  margin: 0;
  min-height: 0;
  flex: 1 1 auto;
  max-width: 100%;
  overflow: hidden;
}

.hongakure-single-page img,
.hongakure-single-page svg {
  display: block;
  max-width: 100%;
  max-height: 44vh;
  width: auto;
  height: auto;
  object-fit: contain;
  margin: 0 auto;
}

.hongakure-align-left {
  text-align: left !important;
}

.hongakure-align-left img,
.hongakure-align-left svg,
img.hongakure-align-left,
svg.hongakure-align-left {
  margin-left: 0 !important;
  margin-right: auto !important;
}

.hongakure-align-center {
  text-align: center !important;
}

.hongakure-align-center img,
.hongakure-align-center svg,
img.hongakure-align-center,
svg.hongakure-align-center {
  margin-left: auto !important;
  margin-right: auto !important;
}

.hongakure-align-right {
  text-align: right !important;
}

.hongakure-align-right img,
.hongakure-align-right svg,
img.hongakure-align-right,
svg.hongakure-align-right {
  margin-left: auto !important;
  margin-right: 0 !important;
}

.hongakure-img-fullpage {
  max-height: 92vh;
  width: auto;
  max-width: 100%;
  object-fit: contain;
}

a.hongakure-link-subtle {
  color: inherit;
  text-decoration: underline;
  text-decoration-style: dotted;
  text-decoration-color: currentColor;
  text-underline-offset: 0.18em;
  text-decoration-thickness: 1px;
  cursor: pointer;
}

a.hongakure-link-subtle:hover {
  text-decoration-style: solid;
  opacity: 0.82;
}

a.hongakure-link-standard {
  color: #b03b6e;
  text-decoration: underline;
  text-underline-offset: 0.16em;
  cursor: pointer;
}

a.hongakure-link-standard:hover {
  opacity: 0.85;
}
`

function slugifyFileBase(name, fallback = 'book') {
  const clean = String(name || '')
    .trim()
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
  return clean || fallback
}

const MIME_BY_EXT = {
  xhtml: 'application/xhtml+xml',
  html: 'application/xhtml+xml',
  htm: 'application/xhtml+xml',
  css: 'text/css',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  ttf: 'font/ttf',
  otf: 'font/otf',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ncx: 'application/x-dtbncx+xml',
  xml: 'application/xml',
}

export const EPUB_LANGUAGE_OPTIONS = [
  { id: 'en', label: 'English (en)' },
  { id: 'ja', label: 'Japanese (ja)' },
  { id: 'ko', label: 'Korean (ko)' },
  { id: 'zh', label: 'Chinese (zh)' },
  { id: 'es', label: 'Spanish (es)' },
  { id: 'fr', label: 'French (fr)' },
  { id: 'de', label: 'German (de)' },
  { id: 'pt', label: 'Portuguese (pt)' },
  { id: 'it', label: 'Italian (it)' },
]

const uid = (prefix) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function stripExt(name, fallback = 'Untitled Book') {
  return (
    String(name || '')
      .replace(/\.[^.]+$/, '')
      .replace(/[_-]+/g, ' ')
      .trim() || fallback
  )
}

function guessMime(path) {
  const ext = String(path || '').split('.').pop()?.toLowerCase() || ''
  return MIME_BY_EXT[ext] || 'application/octet-stream'
}

function safeDecodeURIComponent(value) {
  const str = String(value || '')
  try {
    return decodeURIComponent(str)
  } catch {
    return str
  }
}

export function getDirPath(fullPath) {
  const str = String(fullPath || '')
  const idx = str.lastIndexOf('/')
  return idx >= 0 ? str.slice(0, idx) : ''
}

function resolvePath(baseDir, href) {
  const clean = safeDecodeURIComponent(String(href || '').split('#')[0].split('?')[0])
  const stack = (baseDir ? baseDir.split('/') : []).filter(Boolean)
  for (const part of clean.split('/')) {
    if (!part || part === '.') continue
    if (part === '..') stack.pop()
    else stack.push(part)
  }
  return stack.join('/')
}

function relativeHref(fromDir, targetFullPath) {
  const fromParts = (fromDir ? fromDir.split('/') : []).filter(Boolean)
  const toParts = String(targetFullPath || '').split('/').filter(Boolean)
  let shared = 0
  while (shared < fromParts.length && shared < toParts.length && fromParts[shared] === toParts[shared]) {
    shared += 1
  }
  const ups = Array(fromParts.length - shared).fill('..')
  return [...ups, ...toParts.slice(shared)].join('/')
}

function isExternalOrInlineUrl(url) {
  return /^(data:|blob:|https?:|mailto:|tel:|javascript:|#)/i.test(String(url || '').trim())
}

function isPreviewUrl(url) {
  return /^(data:|blob:)/i.test(String(url || '').trim())
}

function rebaseRelativeUrl(rawUrl, fromDir, toDir) {
  const str = String(rawUrl || '').trim()
  if (!str || isExternalOrInlineUrl(str) || fromDir === toDir) return str
  const suffixMatch = str.match(/([?#][\s\S]*)$/)
  const suffix = suffixMatch ? suffixMatch[1] : ''
  const fullPath = resolvePath(fromDir, str)
  if (!fullPath) return str
  return `${relativeHref(toDir, fullPath)}${suffix}`
}

function buildPreviewUrlReverseMap(assetDataUrlMap) {
  const reverse = new Map()
  if (!assetDataUrlMap || typeof assetDataUrlMap.entries !== 'function') return reverse
  for (const [assetPath, previewUrl] of assetDataUrlMap.entries()) {
    if (typeof previewUrl === 'string' && previewUrl && !reverse.has(previewUrl)) {
      reverse.set(previewUrl, assetPath)
    }
  }
  return reverse
}

const XLINK_NS = 'http://www.w3.org/1999/xlink'

function getSvgImageHrefInfo(el) {
  const xlinkVal =
    (typeof el.getAttributeNS === 'function' ? el.getAttributeNS(XLINK_NS, 'href') : '') ||
    el.getAttribute('xlink:href') ||
    ''
  if (xlinkVal) return { attr: 'xlink:href', value: xlinkVal }
  const hrefVal = el.getAttribute('href') || ''
  if (hrefVal) return { attr: 'href', value: hrefVal }
  return { attr: '', value: '' }
}

function setSvgImageHref(el, attr, value, removeExtraHref = false) {
  if (attr === 'xlink:href') {
    if (typeof el.setAttributeNS === 'function') {
      el.setAttributeNS(XLINK_NS, 'xlink:href', value)
    } else {
      el.setAttribute('xlink:href', value)
    }
    if (removeExtraHref) el.removeAttribute('href')
  } else {
    el.setAttribute('href', value)
  }
}

/**
 * Restores every `<img>` and SVG `<image>` preview URL (both data: and blob:)
 * back to its original relative path inside the EPUB zip, rebasing cleanly if
 * moved across subdirectories, and strips all temporary editor attributes.
 */
function restoreMediaElementAttributes(rootEl, { sourceDir = '', targetDir = sourceDir, reverseMap = null } = {}) {
  if (!rootEl || typeof rootEl.querySelectorAll !== 'function') return

  // Strip any visual-editor UI-only divider bars before saving
  rootEl.querySelectorAll('[data-epube-ui-only="true"]').forEach((el) => el.remove())

  rootEl.querySelectorAll('.epube-media-selected, .epube-drop-before, .epube-drop-after').forEach((el) => {
    el.classList.remove('epube-media-selected', 'epube-drop-before', 'epube-drop-after')
    if (el.getAttribute('class') === '') el.removeAttribute('class')
  })

  rootEl
    .querySelectorAll(
      '[data-epube-active-block], [data-epube-active-link], [data-epube-drop-pos], [data-epube-page-badge], [data-epube-page-idx]',
    )
    .forEach((el) => {
      el.removeAttribute('data-epube-active-block')
      el.removeAttribute('data-epube-active-link')
      el.removeAttribute('data-epube-drop-pos')
      el.removeAttribute('data-epube-page-badge')
      el.removeAttribute('data-epube-page-idx')
    })

  if (sourceDir !== targetDir) {
    rootEl.querySelectorAll('a[href]').forEach((a) => {
      const rawHref = (a.getAttribute('href') || '').trim()
      if (!rawHref || isExternalOrInlineUrl(rawHref)) return
      const rebased = rebaseRelativeUrl(rawHref, sourceDir, targetDir)
      if (rebased && rebased !== rawHref) {
        a.setAttribute('href', rebased)
      }
    })
  }

  rootEl.querySelectorAll('img').forEach((img) => {
    const origSrc = img.getAttribute('data-epub-src') || ''
    const origPath = img.getAttribute('data-epub-path') || ''
    const curSrc = img.getAttribute('src') || ''

    let canonicalPath = origPath
    if (!canonicalPath && origSrc && !isExternalOrInlineUrl(origSrc)) {
      canonicalPath = resolvePath(sourceDir, origSrc)
    }
    if (!canonicalPath && curSrc && isPreviewUrl(curSrc) && reverseMap) {
      canonicalPath = reverseMap.get(curSrc) || ''
    }
    if (!canonicalPath && curSrc && !isExternalOrInlineUrl(curSrc)) {
      canonicalPath = resolvePath(sourceDir, curSrc)
    }

    if (origSrc && !isPreviewUrl(origSrc) && targetDir === sourceDir) {
      img.setAttribute('src', origSrc)
    } else if (canonicalPath) {
      img.setAttribute('src', relativeHref(targetDir, canonicalPath))
    } else if (origSrc) {
      img.setAttribute('src', origSrc)
    }

    img.removeAttribute('data-epub-src')
    img.removeAttribute('data-epub-path')
    img.removeAttribute('data-epube-selected')
  })

  rootEl.querySelectorAll('image').forEach((imgEl) => {
    const origHref = imgEl.getAttribute('data-epub-href') || ''
    const origAttr = imgEl.getAttribute('data-epub-href-attr') || ''
    const origPath = imgEl.getAttribute('data-epub-path') || ''
    const curInfo = getSvgImageHrefInfo(imgEl)
    const curHref = curInfo.value
    const targetAttr = origAttr || curInfo.attr || 'xlink:href'

    let canonicalPath = origPath
    if (!canonicalPath && origHref && !isExternalOrInlineUrl(origHref)) {
      canonicalPath = resolvePath(sourceDir, origHref)
    }
    if (!canonicalPath && curHref && isPreviewUrl(curHref) && reverseMap) {
      canonicalPath = reverseMap.get(curHref) || ''
    }
    if (!canonicalPath && curHref && !isExternalOrInlineUrl(curHref)) {
      canonicalPath = resolvePath(sourceDir, curHref)
    }

    let restored = ''
    if (origHref && !isPreviewUrl(origHref) && targetDir === sourceDir) {
      restored = origHref
    } else if (canonicalPath) {
      restored = relativeHref(targetDir, canonicalPath)
    } else if (origHref) {
      restored = origHref
    }

    if (restored) {
      setSvgImageHref(imgEl, targetAttr, restored, origAttr === 'xlink:href')
    }

    imgEl.removeAttribute('data-epub-href')
    imgEl.removeAttribute('data-epub-href-attr')
    imgEl.removeAttribute('data-epub-path')
    imgEl.removeAttribute('data-epube-selected')
  })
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

function dataUrlToBytes(dataUrl) {
  if (typeof dataUrl !== 'string' || !dataUrl.includes(',')) return null
  const header = dataUrl.slice(0, dataUrl.indexOf(','))
  const mimeMatch = header.match(/^data:([^;]+)/i)
  const mime = mimeMatch ? mimeMatch[1].toLowerCase() : 'image/jpeg'
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1).replace(/\s+/g, '')
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return { bytes, mime }
}

function findZipEntry(zip, fullPath) {
  if (!fullPath) return null
  const direct = zip.file(fullPath)
  if (direct) return direct
  const lower = fullPath.toLowerCase()
  const key = Object.keys(zip.files).find((k) => k.toLowerCase() === lower)
  return key ? zip.file(key) : null
}

function yieldFrame() {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

function extractHeadAndBody(rawXhtml) {
  const str = String(rawXhtml || '')
  const headMatch = str.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)
  const bodyMatch = str.match(/<body\b([^>]*)>([\s\S]*?)<\/body>/i)
  const headInner = headMatch ? headMatch[1].trim() : ''
  const bodyAttrs = bodyMatch ? bodyMatch[1].trim() : ''
  const bodyHtml = bodyMatch ? bodyMatch[2].trim() : str.trim()
  return { headInner, bodyAttrs, bodyHtml }
}

/**
 * Converts HTML body markup into strictly well-formed XHTML fragment using
 * DOMParser + XMLSerializer so commercial and hand-edited chapters always
 * validate in strict EPUB readers.
 */
export function htmlBodyToWellFormedXhtml(bodyHtml, { chapterPath = '', assetDataUrlMap = null } = {}) {
  const raw = String(bodyHtml ?? '')
  if (typeof DOMParser === 'undefined' || typeof XMLSerializer === 'undefined') {
    return raw
  }
  try {
    const parser = new DOMParser()
    const htmlDoc = parser.parseFromString(
      `<!DOCTYPE html><html><body>${raw}</body></html>`,
      'text/html',
    )
    const body = htmlDoc.body
    if (!body) return raw
    const chapDir = getDirPath(chapterPath)
    const reverseMap = assetDataUrlMap ? buildPreviewUrlReverseMap(assetDataUrlMap) : null
    // Safety net: restore original relative EPUB image paths (from data-epub-* or preview blob/data URLs)
    restoreMediaElementAttributes(body, { sourceDir: chapDir, targetDir: chapDir, reverseMap })
    const serializer = new XMLSerializer()
    const out = []
    for (const child of body.childNodes) {
      let piece = serializer.serializeToString(child)
      // Remove redundant xmlns="http://www.w3.org/1999/xhtml" emitted on top-level children
      piece = piece.replace(/\s+xmlns="http:\/\/www\.w3\.org\/1999\/xhtml"/g, '')
      out.push(piece)
    }
    return out.join('\n').replace(/&nbsp;/g, '&#160;')
  } catch {
    return raw
  }
}

function buildChapterXhtmlDocument({
  title,
  headInner,
  bodyAttrs,
  bodyHtml,
  fallbackCssHref,
  chapterPath = '',
  assetDataUrlMap = null,
}) {
  const safeBody = htmlBodyToWellFormedXhtml(bodyHtml, { chapterPath, assetDataUrlMap })
  const safeHead = headInner
    ? headInner
        .replace(/<title\b[^>]*\/>/i, `<title>${escapeXml(title)}</title>`)
        .replace(/<title\b[^>]*>[\s\S]*?<\/title>/i, `<title>${escapeXml(title)}</title>`)
        .replace(/<meta\b([^>]*?)(?<!\/)>/gi, '<meta$1/>')
        .replace(/<link\b([^>]*?)(?<!\/)>/gi, '<link$1/>')
    : `<title>${escapeXml(title)}</title>${
        fallbackCssHref
          ? `\n  <link rel="stylesheet" type="text/css" href="${escapeXml(fallbackCssHref)}"/>`
          : ''
      }`
  const finalHead = /<title\b/i.test(safeHead)
    ? safeHead
    : `<title>${escapeXml(title)}</title>\n  ${safeHead}`
  const bodyOpen = bodyAttrs ? `<body ${bodyAttrs}>` : '<body>'
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" lang="en">
<head>
  ${finalHead}
</head>
${bodyOpen}
${safeBody}
</body>
</html>`
}

/**
 * Rewrites relative `<img src>` and SVG `<image href/xlink:href>` attributes
 * inside chapter HTML to in-memory preview URLs for live visual editing while
 * preserving exact original relative EPUB paths in `data-epub-src`/`data-epub-href`
 * and canonical zip paths in `data-epub-path`.
 */
export function hydrateChapterHtmlForVisualPreview(bodyHtml, chapterPath, assetDataUrlMap) {
  if (!bodyHtml || typeof DOMParser === 'undefined') {
    return bodyHtml || ''
  }
  try {
    const parser = new DOMParser()
    const doc = parser.parseFromString(`<!DOCTYPE html><html><body>${bodyHtml}</body></html>`, 'text/html')
    const chapDir = getDirPath(chapterPath)
    if (assetDataUrlMap && assetDataUrlMap.size > 0) {
      doc.body.querySelectorAll('img').forEach((img) => {
        const src = img.getAttribute('data-epub-src') || img.getAttribute('src') || ''
        if (!src || isExternalOrInlineUrl(src)) {
          return
        }
        const fullPath = resolvePath(chapDir, src)
        const dataUrl = assetDataUrlMap.get(fullPath) || assetDataUrlMap.get(fullPath.toLowerCase())
        if (dataUrl) {
          img.setAttribute('data-epub-src', src)
          img.setAttribute('data-epub-path', fullPath)
          img.setAttribute('src', dataUrl)
        }
      })
      doc.body.querySelectorAll('image').forEach((imgEl) => {
        const origAttr = imgEl.getAttribute('data-epub-href-attr') || ''
        const info = getSvgImageHrefInfo(imgEl)
        const href = imgEl.getAttribute('data-epub-href') || info.value || ''
        const attr = origAttr || info.attr || 'xlink:href'
        if (!href || isExternalOrInlineUrl(href)) {
          return
        }
        const fullPath = resolvePath(chapDir, href)
        const dataUrl = assetDataUrlMap.get(fullPath) || assetDataUrlMap.get(fullPath.toLowerCase())
        if (dataUrl) {
          imgEl.setAttribute('data-epub-href', href)
          imgEl.setAttribute('data-epub-href-attr', attr)
          imgEl.setAttribute('data-epub-path', fullPath)
          setSvgImageHref(imgEl, attr, dataUrl, false)
          // Also set standard `href` so modern Chromium/WebKit render SVG <image> reliably in HTML5 DOM
          if (attr === 'xlink:href') imgEl.setAttribute('href', dataUrl)
        }
      })
    }

    // Decorate semantic `.hongakure-page` wrappers with visual badges and
    // non-editable "— Page Break —" divider bars (stripped cleanly on save).
    const pageSections = [...doc.body.children].filter(
      (el) => el.nodeType === 1 && el.classList.contains('hongakure-page'),
    )
    if (pageSections.length > 0) {
      pageSections.forEach((sec, idx) => {
        const customTitle = (sec.getAttribute('data-page-title') || '').trim()
        const isSingle = sec.classList.contains('hongakure-single-page')
        const badgeParts = [`Page ${idx + 1}`]
        if (customTitle) badgeParts.push(customTitle)
        if (isSingle) badgeParts.push('1-Page Lock')
        sec.setAttribute('data-epube-page-idx', String(idx))
        sec.setAttribute('data-epube-page-badge', badgeParts.join(' · '))

        if (idx > 0) {
          const divider = doc.createElement('div')
          divider.className = 'epube-page-break-bar'
          divider.setAttribute('contenteditable', 'false')
          divider.setAttribute('data-epube-ui-only', 'true')
          divider.setAttribute('data-merge-page-idx', String(idx))
          divider.innerHTML = `<span class="epube-pb-label">— Page Break (Page ${idx + 1}${customTitle ? `: ${escapeXml(customTitle)}` : ''}) —</span><button type="button" class="pixel-btn mini-btn epube-pb-remove-btn" data-epube-remove-break="${idx}" title="Remove this page break and merge with previous page">× Remove Break (Merge with Previous Page)</button>`
          sec.parentNode.insertBefore(divider, sec)
        }
      })
    }

    return doc.body.innerHTML
  } catch {
    return bodyHtml || ''
  }
}

/**
 * Restores original relative `src` / `xlink:href` / `href` paths from
 * `data-epub-*` attributes OR preview Blob/Data URL reverse lookup when reading
 * edited/cut/split HTML back out of the Visual `contentEditable` editor.
 */
export function dehydrateVisualEditorHtml(
  editorEl,
  { chapterPath = '', targetChapterPath = '', assetDataUrlMap = null } = {},
) {
  if (!editorEl) return ''
  let wrapper
  if (typeof DocumentFragment !== 'undefined' && editorEl instanceof DocumentFragment) {
    wrapper = document.createElement('div')
    wrapper.appendChild(editorEl.cloneNode(true))
  } else {
    wrapper = editorEl.cloneNode(true)
  }
  const sourceDir = getDirPath(chapterPath)
  const targetDir = targetChapterPath ? getDirPath(targetChapterPath) : sourceDir
  const reverseMap = assetDataUrlMap ? buildPreviewUrlReverseMap(assetDataUrlMap) : null
  restoreMediaElementAttributes(wrapper, { sourceDir, targetDir, reverseMap })
  return wrapper.innerHTML
}

/**
 * Rebases relative `<img src>` and SVG `<image>` paths inside a raw HTML
 * fragment when moving content between chapters in different EPUB folders.
 */
export function rebaseChapterFragmentUrls(fragmentHtml, fromChapterPath, toChapterPath, assetDataUrlMap = null) {
  const raw = String(fragmentHtml || '')
  if (!raw || typeof DOMParser === 'undefined') return raw
  const sourceDir = getDirPath(fromChapterPath)
  const targetDir = getDirPath(toChapterPath)
  if (sourceDir === targetDir && !/(?:data-epub-|blob:|data:image\/)/i.test(raw)) {
    return raw
  }
  try {
    const parser = new DOMParser()
    const doc = parser.parseFromString(`<!DOCTYPE html><html><body>${raw}</body></html>`, 'text/html')
    const reverseMap = assetDataUrlMap ? buildPreviewUrlReverseMap(assetDataUrlMap) : null
    restoreMediaElementAttributes(doc.body, { sourceDir, targetDir, reverseMap })
    return doc.body.innerHTML
  } catch {
    return raw
  }
}

export async function readCoverImageUpload(file) {
  if (!file || !file.type.startsWith('image/')) {
    throw new Error('Please choose an image file (PNG, JPG, WebP, or GIF).')
  }
  const rawDataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Could not read that image file.'))
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '')
    reader.readAsDataURL(file)
  })
  if (!rawDataUrl) throw new Error('Image file was empty.')

  return new Promise((resolve) => {
    const img = new Image()
    img.onerror = () => resolve(rawDataUrl)
    img.onload = () => {
      const maxW = 900
      const maxH = 1350
      const scale = Math.min(1, maxW / Math.max(1, img.width), maxH / Math.max(1, img.height))
      if (scale >= 1 && (file.type === 'image/jpeg' || file.type === 'image/png')) {
        resolve(rawDataUrl)
        return
      }
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(img.width * scale))
      canvas.height = Math.max(1, Math.round(img.height * scale))
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        resolve(rawDataUrl)
        return
      }
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      resolve(canvas.toDataURL('image/jpeg', 0.88))
    }
    img.src = rawDataUrl
  })
}

/* ==========================================================================
 * 1. Unpack an uploaded .epub file into an editable project
 * ========================================================================== */

export async function unpackEpubForEditing(file, onProgress) {
  if (!file) throw new Error('Please choose an .epub file to edit.')
  const lower = (file.name || '').toLowerCase()
  if (!lower.endsWith('.epub') && file.type !== 'application/epub+zip') {
    throw new Error('Please choose a valid .epub file.')
  }

  onProgress?.({ percent: 8, label: `Unpacking "${file.name}"…` })
  let zip
  try {
    const buf = await file.arrayBuffer()
    if (!buf || buf.byteLength < 30) {
      throw new Error('This EPUB file is empty or incomplete.')
    }
    zip = await JSZip.loadAsync(buf)
  } catch (err) {
    throw new Error(
      err?.message?.includes('encrypted')
        ? 'This EPUB is encrypted or DRM-protected and cannot be edited.'
        : 'Could not unpack that EPUB — it may be corrupted or not a valid .epub archive.',
    )
  }

  const parser = new DOMParser()
  const containerEntry = findZipEntry(zip, 'META-INF/container.xml')
  let opfPath = ''
  if (containerEntry) {
    const xml = await containerEntry.async('text')
    const doc = parser.parseFromString(xml, 'application/xml')
    opfPath = doc.querySelector('rootfile')?.getAttribute('full-path') || ''
  }
  if (!opfPath) {
    opfPath = Object.keys(zip.files).find((k) => k.toLowerCase().endsWith('.opf')) || ''
  }
  if (!opfPath) {
    throw new Error('This EPUB is missing its package index (.opf) and appears corrupted.')
  }

  const opfEntry = findZipEntry(zip, opfPath)
  if (!opfEntry) {
    throw new Error('Could not read the EPUB package metadata (.opf).')
  }

  onProgress?.({ percent: 18, label: 'Reading metadata, spine, and table of contents…' })
  const opfXml = await opfEntry.async('text')
  const opfDoc = parser.parseFromString(opfXml, 'application/xml')
  const opfDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/')) : ''

  const findMeta = (tag) =>
    (
      opfDoc.getElementsByTagNameNS('*', tag)?.[0]?.textContent ||
      opfDoc.querySelector(tag)?.textContent ||
      ''
    )
      .replace(/\s+/g, ' ')
      .trim()

  const title = findMeta('title') || stripExt(file.name, 'Untitled EPUB')
  const author = findMeta('creator') || ''
  const language = findMeta('language') || 'en'
  const description = findMeta('description') || ''
  const identifier = findMeta('identifier') || `urn:uuid:${uid('epub')}`

  const manifest = new Map()
  let epub2CoverId = ''
  for (const meta of opfDoc.querySelectorAll('meta')) {
    if ((meta.getAttribute('name') || '').toLowerCase() === 'cover') {
      epub2CoverId = meta.getAttribute('content') || ''
      break
    }
  }

  let coverFullPath = ''
  let ncxFullPath = ''
  let navFullPath = ''
  let defaultCssPath = ''

  for (const item of opfDoc.querySelectorAll('manifest > item')) {
    const id = item.getAttribute('id') || ''
    const href = item.getAttribute('href') || ''
    const mediaType = (item.getAttribute('media-type') || '').toLowerCase()
    const properties = (item.getAttribute('properties') || '').toLowerCase()
    if (!id || !href) continue
    const fullPath = resolvePath(opfDir, href)
    manifest.set(id, { id, href, fullPath, mediaType, properties })

    const propList = properties.split(/\s+/).filter(Boolean)
    if (!coverFullPath && mediaType.startsWith('image/') && propList.includes('cover-image')) {
      coverFullPath = fullPath
    }
    if (!navFullPath && propList.includes('nav')) {
      navFullPath = fullPath
    }
    if (!ncxFullPath && mediaType === 'application/x-dtbncx+xml') {
      ncxFullPath = fullPath
    }
    if (!defaultCssPath && mediaType === 'text/css') {
      defaultCssPath = fullPath
    }
  }

  if (!coverFullPath && epub2CoverId) {
    const byId = manifest.get(epub2CoverId)
    if (byId?.mediaType.startsWith('image/')) {
      coverFullPath = byId.fullPath
    } else {
      for (const entry of manifest.values()) {
        if (
          entry.mediaType.startsWith('image/') &&
          (entry.href === epub2CoverId || entry.href.endsWith(`/${epub2CoverId}`))
        ) {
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

  // Extract TOC chapter labels from toc.ncx, nav.xhtml, and optional Hongakure metadata
  // so reopening an EPUB keeps separate editable Number/Label and Title fields.
  const tocTitlesByPath = new Map()
  const hongakureMetaByPath = new Map()
  let detectedCustomNumbering = false

  for (const meta of opfDoc.querySelectorAll('meta')) {
    const mName = (meta.getAttribute('name') || '').toLowerCase()
    const mContent = meta.getAttribute('content') || ''
    if (mName === 'hongakure:numbering' && mContent.toLowerCase() === 'custom') {
      detectedCustomNumbering = true
    } else if (mName === 'hongakure:chapter-labels' && mContent) {
      try {
        const parsedLabels = JSON.parse(mContent)
        if (Array.isArray(parsedLabels)) {
          detectedCustomNumbering = true
          for (const row of parsedLabels) {
            if (!row || typeof row !== 'object' || !row.href) continue
            const p = resolvePath(opfDir, row.href)
            const entry = {
              label: typeof row.label === 'string' ? row.label.trim() : '',
              title: typeof row.title === 'string' ? row.title.trim() : '',
            }
            hongakureMetaByPath.set(p, entry)
            hongakureMetaByPath.set(p.toLowerCase(), entry)
          }
        }
      } catch {
        /* Ignore malformed optional chapter-labels metadata. */
      }
    }
  }

  if (ncxFullPath) {
    const ncxEntry = findZipEntry(zip, ncxFullPath)
    if (ncxEntry) {
      try {
        const ncxDoc = parser.parseFromString(await ncxEntry.async('text'), 'application/xml')
        const ncxDir = ncxFullPath.includes('/')
          ? ncxFullPath.slice(0, ncxFullPath.lastIndexOf('/'))
          : ''
        ncxDoc.querySelectorAll('navPoint').forEach((pt) => {
          const label = pt.querySelector('navLabel > text')?.textContent?.replace(/\s+/g, ' ').trim()
          const src = pt.querySelector('content')?.getAttribute('src')
          if (label && src) {
            const p = resolvePath(ncxDir, src)
            if (!tocTitlesByPath.has(p)) tocTitlesByPath.set(p, label)
          }
        })
      } catch {
        /* Optional TOC labels. */
      }
    }
  }
  if (navFullPath) {
    const navEntry = findZipEntry(zip, navFullPath)
    if (navEntry) {
      try {
        const navDoc = parser.parseFromString(await navEntry.async('text'), 'text/html')
        const navDir = navFullPath.includes('/')
          ? navFullPath.slice(0, navFullPath.lastIndexOf('/'))
          : ''
        if (navDoc.querySelector('nav[data-hongakure-numbering="custom"]')) {
          detectedCustomNumbering = true
        }
        navDoc.querySelectorAll('nav a[href]').forEach((a) => {
          const label = (a.textContent || '').replace(/\s+/g, ' ').trim()
          const href = a.getAttribute('href')
          if (!href) return
          const p = resolvePath(navDir, href)
          if (label && !tocTitlesByPath.has(p)) tocTitlesByPath.set(p, label)
          if (a.hasAttribute('data-hongakure-label') || a.hasAttribute('data-hongakure-title')) {
            detectedCustomNumbering = true
            const entry = {
              label: (a.getAttribute('data-hongakure-label') || '').trim(),
              title: (a.getAttribute('data-hongakure-title') || '').trim(),
            }
            hongakureMetaByPath.set(p, entry)
            hongakureMetaByPath.set(p.toLowerCase(), entry)
          }
        })
      } catch {
        /* Optional nav labels. */
      }
    }
  }

  // Read spine chapters
  const spineIds = [...opfDoc.querySelectorAll('spine > itemref')]
    .map((ref) => ref.getAttribute('idref'))
    .filter(Boolean)

  const spinePaths = new Set()
  const chapters = []

  for (let i = 0; i < spineIds.length; i += 1) {
    const item = manifest.get(spineIds[i])
    if (!item || !/xhtml|html/i.test(item.mediaType || item.href)) continue
    // Skip pure nav document if it happens to sit in spine with properties="nav" and no real body content
    const chapEntry = findZipEntry(zip, item.fullPath)
    if (!chapEntry) continue

    const pct = 22 + Math.round(((i + 1) / Math.max(1, spineIds.length)) * 48)
    onProgress?.({ percent: pct, label: `Unpacking chapter ${i + 1} of ${spineIds.length}…` })
    await yieldFrame()

    spinePaths.add(item.fullPath.toLowerCase())
    const rawXhtml = await chapEntry.async('text')
    const { headInner, bodyAttrs, bodyHtml } = extractHeadAndBody(rawXhtml)
    const parsedHtml = parser.parseFromString(rawXhtml, 'text/html')
    const detectedTitle =
      tocTitlesByPath.get(item.fullPath) ||
      parsedHtml.querySelector('h1, h2, h3')?.textContent?.replace(/\s+/g, ' ').trim() ||
      parsedHtml.querySelector('title')?.textContent?.replace(/\s+/g, ' ').trim() ||
      `Chapter ${chapters.length + 1}`

    const hMeta =
      hongakureMetaByPath.get(item.fullPath) ||
      hongakureMetaByPath.get(item.fullPath.toLowerCase()) ||
      null

    chapters.push({
      id: uid('ech'),
      title: (hMeta?.title || '').trim() || detectedTitle,
      numberLabel: hMeta ? hMeta.label : '',
      fitSinglePage: chapterHasFullSinglePageWrapper(bodyHtml),
      originIndices: [chapters.length],
      fullPath: item.fullPath,
      headInner,
      bodyAttrs,
      bodyHtml,
      rawXhtml,
      dirty: false,
    })
  }

  if (chapters.length === 0) {
    throw new Error('No editable XHTML chapters were found inside this EPUB.')
  }

  // Preserve all non-spine resources (CSS, images, fonts, SVG, etc.) in memory
  onProgress?.({ percent: 76, label: 'Preserving stylesheets, fonts, and images…' })
  const extraFiles = new Map()
  const assetDataUrlMap = new Map()
  const skipPaths = new Set(
    [
      'mimetype',
      'meta-inf/container.xml',
      opfPath.toLowerCase(),
      ncxFullPath.toLowerCase(),
      navFullPath.toLowerCase(),
      ...spinePaths,
    ].filter(Boolean),
  )

  const allZipPaths = Object.keys(zip.files).filter((k) => !zip.files[k].dir)
  for (const p of allZipPaths) {
    if (skipPaths.has(p.toLowerCase())) continue
    const entry = zip.file(p)
    if (!entry) continue
    const bytes = await entry.async('uint8array')
    const mime = guessMime(p)
    extraFiles.set(p, { path: p, bytes, mime })
    if (mime.startsWith('image/')) {
      const url = bytesToDataUrl(bytes, mime)
      assetDataUrlMap.set(p, url)
      assetDataUrlMap.set(p.toLowerCase(), url)
    }
  }

  const coverImage = coverFullPath
    ? assetDataUrlMap.get(coverFullPath) || assetDataUrlMap.get(coverFullPath.toLowerCase()) || ''
    : ''

  onProgress?.({ percent: 100, label: 'EPUB unpacked and ready!' })

  return {
    opfDir,
    opfPath: opfPath || 'content.opf',
    defaultCssPath,
    identifier,
    title,
    author,
    language,
    description,
    coverFullPath,
    coverImage,
    coverChanged: false,
    customNumbering: detectedCustomNumbering,
    chapters,
    extraFiles,
    assetDataUrlMap,
    sourceFileName: file.name,
  }
}

/* ==========================================================================
 * 2. Open an existing Library book into the same editable EPUB project
 * ========================================================================== */

export function openLibraryBookForEditing(book, coverImage = '') {
  const opfDir = 'OEBPS'
  const extraFiles = new Map()
  const assetDataUrlMap = new Map()

  const defaultCss = `body { font-family: Georgia, "Times New Roman", serif; line-height: 1.65; margin: 1.2em; color: #2b1d24; }
h1, h2, h3 { color: #4a2436; line-height: 1.3; }
p { margin: 0 0 0.85em; }
blockquote { margin: 0.9em 0; padding: 0.4em 1em; border-left: 3px solid #d989aa; }
img { max-width: 100%; height: auto; display: block; margin: 0.8em auto; }
`
  const cssPath = `${opfDir}/styles.css`
  extraFiles.set(cssPath, {
    path: cssPath,
    bytes: new TextEncoder().encode(defaultCss),
    mime: 'text/css',
  })

  let imgCounter = 0
  const rawChapters =
    Array.isArray(book?.chapters) && book.chapters.length > 0
      ? book.chapters
      : [{ title: 'Chapter 1', paragraphs: ['Start editing this chapter…'] }]

  // Assign deterministic paths upfront so internal links between chapters resolve cleanly
  const chapterFullPaths = rawChapters.map((ch, idx) => {
    const rawSource = typeof ch?.sourcePath === 'string' ? ch.sourcePath.trim() : ''
    if (rawSource && /\.(?:xhtml|html|htm)$/i.test(rawSource) && !rawSource.startsWith('/')) {
      return rawSource
    }
    return `${opfDir}/chapter-${String(idx + 1).padStart(3, '0')}.xhtml`
  })

  const renderRichTextSegmentsToHtml = (segments, fromChapterPath) => {
    if (!Array.isArray(segments)) return ''
    return segments
      .map((seg) => {
        if (typeof seg === 'string') return escapeXml(seg)
        if (seg && typeof seg === 'object' && seg.type === 'link') {
          const text = escapeXml(seg.text || '')
          if (!text) return ''
          let href = String(seg.href || '').trim()
          const targetIdx = Number(seg.targetChapterIndex)
          if (Number.isInteger(targetIdx) && targetIdx >= 0 && targetIdx < chapterFullPaths.length) {
            href = buildInternalLinkHref(fromChapterPath, chapterFullPaths[targetIdx], seg.fragment || '')
          } else if (seg.targetPath) {
            href = buildInternalLinkHref(fromChapterPath, seg.targetPath, seg.fragment || '')
          }
          if (!href) return text
          const cls =
            seg.styleMode === 'standard' ? 'hongakure-link-standard' : 'hongakure-link-subtle'
          return `<a href="${escapeXml(href)}" class="${cls}">${text}</a>`
        }
        return ''
      })
      .join('')
  }

  const renderLibraryBlockToHtml = (para, chTitle, fromChapterPath) => {
    if (typeof para === 'string') {
      const clean = para.trim()
      return clean ? `<p>${escapeXml(clean)}</p>` : ''
    }
    if (!para || typeof para !== 'object') return ''
    if (para.type === 'anchor') {
      const aId = String(para.id || '').trim()
      return aId ? `<span id="${escapeXml(aId)}"></span>` : ''
    }
    if (para.type === 'page-break') {
      return '<div class="hongakure-page-break" aria-hidden="true"></div>'
    }
    if (para.type === 'rich-text') {
      const inner = renderRichTextSegmentsToHtml(para.segments, fromChapterPath)
      if (!inner) {
        const fallback = String(para.text || '').trim()
        return fallback ? `<p>${escapeXml(fallback)}</p>` : ''
      }
      const allowedTags = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'blockquote', 'li', 'div'])
      const tag = allowedTags.has(String(para.tag || '').toLowerCase())
        ? String(para.tag).toLowerCase()
        : 'p'
      const firstId = Array.isArray(para.anchorIds) && para.anchorIds[0] ? para.anchorIds[0] : ''
      const idAttr = firstId ? ` id="${escapeXml(firstId)}"` : ''
      const alignCls =
        para.align === 'left'
          ? ' class="hongakure-align-left"'
          : para.align === 'right'
            ? ' class="hongakure-align-right"'
            : para.align === 'center'
              ? ' class="hongakure-align-center"'
              : ''
      if (tag === 'li') {
        return `<p${idAttr}${alignCls}>${inner}</p>`
      }
      return `<${tag}${idAttr}${alignCls}>${inner}</${tag}>`
    }
    if (para.type === 'heading') {
      const lvl = Math.min(4, Math.max(1, Number(para.level) || 2))
      const clean = String(para.text || '').trim()
      return clean ? `<h${lvl}>${escapeXml(clean)}</h${lvl}>` : ''
    }
    if (para.type === 'single-page') {
      const inner = (para.items || [])
        .map((sub) => renderLibraryBlockToHtml(sub, chTitle, fromChapterPath))
        .filter(Boolean)
        .join('\n')
      if (!inner) return ''
      if (para.pageId || para.pageTitle) {
        const pid = para.pageId || uid('page')
        const titleAttr = para.pageTitle ? ` data-page-title="${escapeXml(para.pageTitle)}"` : ''
        return `<section class="hongakure-page hongakure-single-page" id="${escapeXml(pid)}"${titleAttr} data-hongakure-single-page="${para.scope === 'chapter' ? 'chapter' : 'page'}">\n${inner}\n</section>`
      }
      return `<div class="hongakure-single-page" data-hongakure-single-page="${para.scope === 'chapter' ? 'chapter' : 'section'}">\n${inner}\n</div>`
    }
    if (para.type === 'image' && para.src) {
      const parsed = dataUrlToBytes(para.src)
      if (!parsed) return ''
      imgCounter += 1
      const ext = parsed.mime.includes('png')
        ? 'png'
        : parsed.mime.includes('webp')
          ? 'webp'
          : 'jpg'
      const imgPath = `${opfDir}/images/img-${String(imgCounter).padStart(3, '0')}.${ext}`
      extraFiles.set(imgPath, { path: imgPath, bytes: parsed.bytes, mime: parsed.mime })
      assetDataUrlMap.set(imgPath, para.src)
      assetDataUrlMap.set(imgPath.toLowerCase(), para.src)
      const relImgHref = relativeHref(getDirPath(fromChapterPath), imgPath)
      const alignCls =
        para.align === 'left'
          ? ' class="hongakure-align-left"'
          : para.align === 'right'
            ? ' class="hongakure-align-right"'
            : para.align === 'center'
              ? ' class="hongakure-align-center"'
              : ''
      const maxH = Number(para.maxHeightPct)
      const maxHAttrs =
        Number.isFinite(maxH) && maxH >= 15 && maxH <= 100
          ? ` data-hongakure-max-h="${Math.round(maxH)}" style="max-height:${Math.round(maxH)}vh;width:auto;max-width:100%;object-fit:contain;"`
          : ''
      const fullCls = para.isFullPage && !maxHAttrs ? ' class="hongakure-img-fullpage"' : ''
      return `<p${alignCls}><img src="${escapeXml(relImgHref)}" alt="${escapeXml(para.alt || chTitle)}"${fullCls}${maxHAttrs}/></p>`
    }
    return ''
  }

  const chapters = rawChapters.map((ch, idx) => {
    const chLabel = typeof ch.numberLabel === 'string' ? ch.numberLabel.trim() : ''
    const chTitle = (ch.baseTitle || ch.title || `Chapter ${idx + 1}`).trim()
    const displayTitle = formatChapterTocDisplay(chLabel, chTitle, `Chapter ${idx + 1}`)
    const fullPath = chapterFullPaths[idx]
    const relCssHref = relativeHref(getDirPath(fullPath), cssPath)
    const isSinglePageChapter =
      Boolean(ch.fitSinglePage) ||
      (Array.isArray(ch.paragraphs) &&
        ch.paragraphs.length === 1 &&
        ch.paragraphs[0]?.type === 'single-page')

    const hasExplicitPageMeta =
      Boolean(ch.firstPageTitle) ||
      Boolean(ch.firstPageId) ||
      (ch.paragraphs || []).some(
        (b) =>
          b &&
          typeof b === 'object' &&
          ((b.type === 'page-break' && (b.pageId || b.pageTitle)) ||
            (b.type === 'single-page' && (b.pageId || b.pageTitle))),
      )

    let bodyHtml = ''
    if (hasExplicitPageMeta) {
      const builtPages = []
      let curPage = {
        id: ch.firstPageId || 'page-1',
        title: ch.firstPageTitle || '',
        fitSinglePage: false,
        chunks: [],
      }
      const flushCur = () => {
        if (curPage.chunks.length > 0 || curPage.title) {
          builtPages.push({
            id: curPage.id,
            title: curPage.title,
            fitSinglePage: curPage.fitSinglePage,
            bodyHtml: curPage.chunks.join('\n'),
          })
        }
      }
      for (const para of ch.paragraphs || []) {
        if (para && typeof para === 'object' && para.type === 'page-break') {
          flushCur()
          curPage = {
            id: para.pageId || `page-${builtPages.length + 1}`,
            title: para.pageTitle || '',
            fitSinglePage: false,
            chunks: [],
          }
          continue
        }
        if (para && typeof para === 'object' && para.type === 'single-page') {
          if (curPage.chunks.length > 0) flushCur()
          const inner = (para.items || [])
            .map((sub) => renderLibraryBlockToHtml(sub, chTitle, fullPath))
            .filter(Boolean)
            .join('\n')
          builtPages.push({
            id: para.pageId || `page-${builtPages.length + 1}`,
            title: para.pageTitle || curPage.title || '',
            fitSinglePage: true,
            bodyHtml: inner,
          })
          curPage = {
            id: `page-${builtPages.length + 1}`,
            title: '',
            fitSinglePage: false,
            chunks: [],
          }
          continue
        }
        const piece = renderLibraryBlockToHtml(para, chTitle, fullPath)
        if (piece) curPage.chunks.push(piece)
      }
      flushCur()
      bodyHtml = serializePagesToChapterHtml(builtPages)
    } else {
      const parts = []
      if (!isSinglePageChapter) {
        parts.push(`<h2>${escapeXml(chTitle)}</h2>`)
      }
      for (const para of ch.paragraphs || []) {
        const piece = renderLibraryBlockToHtml(para, chTitle, fullPath)
        if (piece) parts.push(piece)
      }
      bodyHtml = parts.join('\n')
      if (isSinglePageChapter && !chapterHasFullSinglePageWrapper(bodyHtml)) {
        bodyHtml = `<div class="hongakure-single-page" data-hongakure-single-page="chapter">\n${bodyHtml}\n</div>`
      }
    }

    return {
      id: uid('ech'),
      title: chTitle,
      numberLabel: chLabel,
      fitSinglePage: isSinglePageChapter,
      originIndices: [idx],
      fullPath,
      headInner: `<title>${escapeXml(displayTitle)}</title>\n  <link rel="stylesheet" type="text/css" href="${escapeXml(relCssHref)}"/>`,
      bodyAttrs: '',
      bodyHtml,
      rawXhtml: '',
      dirty: true,
    }
  })

  return {
    opfDir,
    opfPath: `${opfDir}/content.opf`,
    defaultCssPath: cssPath,
    identifier: `urn:uuid:hbv-${book?.id || uid('book')}`,
    title: (book?.title || 'Untitled Book').trim(),
    author: (book?.author || '').trim(),
    language: 'en',
    description: (book?.description || '').trim(),
    coverFullPath: '',
    coverImage: coverImage || '',
    coverChanged: Boolean(coverImage),
    customNumbering: bookUsesCustomChapterNumbering(rawChapters),
    chapters,
    extraFiles,
    assetDataUrlMap,
    sourceFileName: `${slugifyFileBase(book?.title, 'book')}.epub`,
  }
}

export function formatChapterTitle(title, label = '', fallback = 'New Chapter') {
  return formatChapterTocDisplay(label, title, fallback)
}

function getDefaultChapterFolder(project, referenceChapter = null) {
  if (referenceChapter && typeof referenceChapter.fullPath === 'string' && referenceChapter.fullPath) {
    return getDirPath(referenceChapter.fullPath)
  }
  const firstCh = project?.chapters?.[0]
  if (firstCh && typeof firstCh.fullPath === 'string' && firstCh.fullPath) {
    return getDirPath(firstCh.fullPath)
  }
  return typeof project?.opfDir === 'string' ? project.opfDir : 'OEBPS'
}

function generateUniqueChapterPath(project, chapDir, title, indexHint = 1) {
  const taken = new Set()
  for (const ch of project?.chapters || []) {
    if (ch?.fullPath) taken.add(ch.fullPath.toLowerCase())
  }
  for (const key of (project?.extraFiles || new Map()).keys()) {
    taken.add(String(key).toLowerCase())
  }
  const opfDir = typeof project?.opfDir === 'string' ? project.opfDir : 'OEBPS'
  const joinOpf = (rel) => (opfDir ? `${opfDir}/${rel}` : rel)
  taken.add(joinOpf('content.opf').toLowerCase())
  taken.add(joinOpf('nav.xhtml').toLowerCase())
  taken.add(joinOpf('toc.ncx').toLowerCase())
  taken.add('mimetype')
  taken.add('meta-inf/container.xml')

  const slug = slugifyFileBase(title, 'chapter').slice(0, 28)
  const numPart = String(Math.max(1, indexHint)).padStart(3, '0')
  for (let attempt = 0; attempt < 25; attempt += 1) {
    const suffix = `${Date.now().toString(36).slice(-4)}${Math.random().toString(36).slice(2, 5)}`
    const fileName = `chapter-${numPart}-${slug}-${suffix}.xhtml`
    const candidate = chapDir ? `${chapDir}/${fileName}` : fileName
    if (!taken.has(candidate.toLowerCase())) {
      return candidate
    }
  }
  const fallbackName = `chapter-${uid('ch')}.xhtml`
  return chapDir ? `${chapDir}/${fallbackName}` : fallbackName
}

function collectFallbackStylesheetLinks(project, targetDir) {
  const cssPaths = []
  for (const [fullPath, info] of (project?.extraFiles || new Map()).entries()) {
    if ((info?.mime || guessMime(fullPath)) === 'text/css') {
      cssPaths.push(fullPath)
    }
  }
  if (cssPaths.length === 0 && project?.defaultCssPath) {
    cssPaths.push(project.defaultCssPath)
  }
  return cssPaths.map(
    (p) => `<link rel="stylesheet" type="text/css" href="${escapeXml(relativeHref(targetDir, p))}"/>`,
  )
}

function copyChapterHeadWithTitle(sourceHeadInner, title, { sourceDir = '', targetDir = sourceDir, project = null } = {}) {
  const rawHead = String(sourceHeadInner || '').trim()
  if (rawHead) {
    let head = rawHead
      .replace(/<title\b[^>]*\/>/i, `<title>${escapeXml(title)}</title>`)
      .replace(/<title\b[^>]*>[\s\S]*?<\/title>/i, `<title>${escapeXml(title)}</title>`)
    if (!/<title\b/i.test(head)) {
      head = `<title>${escapeXml(title)}</title>\n  ${head}`
    }
    if (sourceDir !== targetDir) {
      head = head.replace(
        /(<link\b[^>]*?\bhref=["'])([^"']+)(["'][^>]*>)/gi,
        (_m, pre, href, post) => `${pre}${escapeXml(rebaseRelativeUrl(href, sourceDir, targetDir))}${post}`,
      )
    }
    if (!/<link\b[^>]*rel=["'][^"']*stylesheet/i.test(head) && project) {
      const extraLinks = collectFallbackStylesheetLinks(project, targetDir)
      if (extraLinks.length > 0) {
        head = `${head}\n  ${extraLinks.join('\n  ')}`
      }
    }
    return head
  }

  const fallbackLinks = project ? collectFallbackStylesheetLinks(project, targetDir) : []
  return `<title>${escapeXml(title)}</title>${
    fallbackLinks.length > 0 ? `\n  ${fallbackLinks.join('\n  ')}` : ''
  }`
}

export function mergeOriginIndicesList(chapters) {
  const seen = new Set()
  const out = []
  for (const ch of chapters || []) {
    if (!Array.isArray(ch?.originIndices)) continue
    for (const rawIdx of ch.originIndices) {
      const n = Number(rawIdx)
      if (Number.isInteger(n) && n >= 0 && !seen.has(n)) {
        seen.add(n)
        out.push(n)
      }
    }
  }
  return out
}

/**
 * Builds a serializable `oldChapterIndex -> [newChapterIndex, ...]` map from
 * the edited chapters' `originIndices` so bookmarks and chapter-based notes
 * survive splits, merges, moves, and reorders cleanly.
 */
export function buildChapterOriginMap(chapters) {
  const map = {}
  ;(chapters || []).forEach((ch, newIdx) => {
    if (!Array.isArray(ch?.originIndices)) return
    for (const rawOldIdx of ch.originIndices) {
      const oldIdx = Number(rawOldIdx)
      if (!Number.isInteger(oldIdx) || oldIdx < 0) continue
      if (!map[oldIdx]) map[oldIdx] = []
      if (!map[oldIdx].includes(newIdx)) map[oldIdx].push(newIdx)
    }
  })
  return map
}

export function resetChapterOriginIndices(chapters) {
  return (chapters || []).map((ch, idx) => ({
    ...ch,
    originIndices: [idx],
  }))
}

export function createBlankEpubChapter(project, index, referenceChapter = null) {
  const ref = referenceChapter || project?.chapters?.[0] || null
  const chapDir = getDefaultChapterFolder(project, ref)
  const sourceDir = ref?.fullPath ? getDirPath(ref.fullPath) : chapDir
  const chTitle = `Chapter ${index}`
  const fullPath = generateUniqueChapterPath(project, chapDir, chTitle, index)
  const headInner = copyChapterHeadWithTitle(ref?.headInner || '', chTitle, {
    sourceDir,
    targetDir: chapDir,
    project,
  })
  return {
    id: uid('ech'),
    title: chTitle,
    numberLabel: '',
    fitSinglePage: false,
    originIndices: [],
    fullPath,
    headInner,
    bodyAttrs: ref?.bodyAttrs || '',
    bodyHtml: `<h2>${escapeXml(chTitle)}</h2>\n<p>Write your chapter text here…</p>`,
    rawXhtml: '',
    dirty: true,
  }
}

/**
 * Creates a new chapter cloned from a source chapter's internal folder,
 * `<head>` stylesheets (e.g. stylesheet.css, page_styles.css), and `<body>`
 * attributes so styling and relative image links stay 100% consistent.
 */
export function createChapterFromSource(
  project,
  sourceChapter,
  { title = '', label = '', bodyHtml = '', insertIndex = 1, includeHeading = false } = {},
) {
  const cleanLabel = String(label || '').replace(/\s+/g, ' ').trim()
  const cleanTitle = String(title || '').replace(/\s+/g, ' ').trim() || `Chapter ${insertIndex + 1}`
  const displayTitle = formatChapterTocDisplay(cleanLabel, cleanTitle, `Chapter ${insertIndex + 1}`)
  const chapDir = getDefaultChapterFolder(project, sourceChapter)
  const sourceDir = sourceChapter?.fullPath ? getDirPath(sourceChapter.fullPath) : chapDir
  const fullPath = generateUniqueChapterPath(project, chapDir, displayTitle, insertIndex + 1)
  const headInner = copyChapterHeadWithTitle(sourceChapter?.headInner || '', displayTitle, {
    sourceDir,
    targetDir: chapDir,
    project,
  })

  let finalBody = rebaseChapterFragmentUrls(bodyHtml, sourceChapter?.fullPath || '', fullPath, project?.assetDataUrlMap)
  if (includeHeading) {
    finalBody = `<h2>${escapeXml(displayTitle)}</h2>\n${finalBody}`
  }

  return {
    id: uid('ech'),
    title: cleanTitle,
    numberLabel: cleanLabel,
    fitSinglePage: chapterHasFullSinglePageWrapper(finalBody),
    originIndices: Array.isArray(sourceChapter?.originIndices)
      ? [...sourceChapter.originIndices]
      : [],
    fullPath,
    headInner,
    bodyAttrs: sourceChapter?.bodyAttrs || '',
    bodyHtml: finalBody,
    rawXhtml: '',
    dirty: true,
  }
}

/* ==========================================================================
 * 2b. Safe Visual Editor DOM Selection, Split & Chapter-Move Helpers
 * ========================================================================== */

const MEDIA_SELECTOR = 'img, svg, figure, image, hr, video, audio, canvas, iframe, object, table'
const VOID_OR_KEEP_TAGS = new Set([
  'img',
  'svg',
  'figure',
  'image',
  'hr',
  'br',
  'video',
  'audio',
  'canvas',
  'iframe',
  'object',
  'input',
  'table',
])

export function serializeDomNodePath(root, targetNode) {
  if (!root || !targetNode) return null
  const path = []
  let cur = targetNode
  while (cur && cur !== root) {
    const parent = cur.parentNode
    if (!parent) return null
    const idx = Array.prototype.indexOf.call(parent.childNodes, cur)
    if (idx < 0) return null
    path.push(idx)
    cur = parent
  }
  if (cur !== root) return null
  return path.reverse()
}

export function resolveDomNodePath(root, path) {
  if (!root || !Array.isArray(path)) return null
  let cur = root
  for (const idx of path) {
    if (!cur || !cur.childNodes || idx < 0 || idx >= cur.childNodes.length) {
      return null
    }
    cur = cur.childNodes[idx]
  }
  return cur
}

export function getSelectionRangeSnapshot(root, selection) {
  if (!root || !selection || selection.rangeCount === 0) return null
  const range = selection.getRangeAt(0)
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) {
    return null
  }
  const startPath = serializeDomNodePath(root, range.startContainer)
  const endPath = serializeDomNodePath(root, range.endContainer)
  if (!startPath || !endPath) return null
  return {
    startPath,
    startOffset: range.startOffset,
    endPath,
    endOffset: range.endOffset,
    collapsed: range.collapsed,
  }
}

function clampOffsetForNode(node, offset) {
  if (!node) return 0
  if (node.nodeType === 3) {
    return Math.max(0, Math.min(offset, node.nodeValue ? node.nodeValue.length : 0))
  }
  const max = node.childNodes ? node.childNodes.length : 0
  return Math.max(0, Math.min(offset, max))
}

function isMeaningfulNode(node) {
  if (!node) return false
  if (node.nodeType === 3) {
    return (node.nodeValue || '').replace(/\u00a0/g, ' ').trim().length > 0
  }
  if (node.nodeType === 1) {
    const tag = node.tagName.toLowerCase()
    if (VOID_OR_KEEP_TAGS.has(tag)) return true
    if (node.querySelector(MEDIA_SELECTOR)) return true
    return (node.textContent || '').replace(/\u00a0/g, ' ').trim().length > 0
  }
  return false
}

function hasPrecedingMeaningfulSibling(node) {
  let prev = node?.previousSibling
  while (prev) {
    if (isMeaningfulNode(prev)) return true
    prev = prev.previousSibling
  }
  return false
}

function hasFollowingMeaningfulSibling(node) {
  let next = node?.nextSibling
  while (next) {
    if (isMeaningfulNode(next)) return true
    next = next.nextSibling
  }
  return false
}

function cleanEmptyShells(container) {
  if (!container) return
  const walk = (parent) => {
    const children = [...(parent.childNodes || [])]
    for (const child of children) {
      if (child.nodeType !== 1) continue
      const tag = child.tagName.toLowerCase()
      if (VOID_OR_KEEP_TAGS.has(tag)) continue
      walk(child)
      const hasText = (child.textContent || '').replace(/\u00a0/g, ' ').trim().length > 0
      const hasMedia = Boolean(child.querySelector(MEDIA_SELECTOR))
      if (!hasText && !hasMedia) {
        child.remove()
      }
    }
  }
  walk(container)
}

function findAncestorTag(node, root, tagName) {
  const wanted = tagName.toLowerCase()
  let cur = node?.nodeType === 1 ? node : node?.parentElement
  while (cur && cur !== root) {
    if (cur.tagName && cur.tagName.toLowerCase() === wanted) return cur
    cur = cur.parentElement
  }
  return null
}

function normalizeRangeForExtraction(root, range) {
  // Never tear an <svg> in half
  const startSvg = findAncestorTag(range.startContainer, root, 'svg')
  if (startSvg) range.setStartBefore(startSvg)
  const endSvg = findAncestorTag(range.endContainer, root, 'svg')
  if (endSvg) range.setEndAfter(endSvg)

  // If a selection crosses into a <figure> from outside (or leaves it), keep the whole <figure> intact
  const startFig = findAncestorTag(range.startContainer, root, 'figure')
  const endFig = findAncestorTag(range.endContainer, root, 'figure')
  if (startFig && startFig !== endFig) {
    range.setStartBefore(startFig)
  }
  if (endFig && endFig !== startFig) {
    range.setEndAfter(endFig)
  }

  // If the selection starts at the very beginning of a block/inline element and ends outside it,
  // snap before that element so we don't leave empty shells behind
  if (range.startContainer.nodeType === 3 && range.startOffset === 0) {
    let cur = range.startContainer
    while (cur.parentNode && cur.parentNode !== root && !hasPrecedingMeaningfulSibling(cur)) {
      if (cur.parentNode.contains(range.endContainer)) break
      cur = cur.parentNode
    }
    if (cur !== range.startContainer && cur.parentNode) {
      range.setStartBefore(cur)
    }
  }

  if (
    range.endContainer.nodeType === 3 &&
    range.endOffset >= (range.endContainer.nodeValue || '').length
  ) {
    let cur = range.endContainer
    while (cur.parentNode && cur.parentNode !== root && !hasFollowingMeaningfulSibling(cur)) {
      if (cur.parentNode.contains(range.startContainer)) break
      cur = cur.parentNode
    }
    if (cur !== range.endContainer && cur.parentNode) {
      range.setEndAfter(cur)
    }
  }
}

function normalizeSplitStartPoint(root, startNode, startOffset) {
  // Never split inside an <svg> or <figure>
  const inSvg = findAncestorTag(startNode, root, 'svg')
  if (inSvg && inSvg.parentNode) {
    const idx = Array.prototype.indexOf.call(inSvg.parentNode.childNodes, inSvg)
    return { node: inSvg.parentNode, offset: Math.max(0, idx) }
  }
  const inFig = findAncestorTag(startNode, root, 'figure')
  if (inFig && inFig.parentNode) {
    const idx = Array.prototype.indexOf.call(inFig.parentNode.childNodes, inFig)
    return { node: inFig.parentNode, offset: Math.max(0, idx) }
  }

  // If caret is at offset 0 of a text node with no preceding siblings, snap right before its topmost clean block
  if (startNode.nodeType === 3 && startOffset <= 0) {
    let cur = startNode
    while (cur.parentNode && cur.parentNode !== root && !hasPrecedingMeaningfulSibling(cur)) {
      cur = cur.parentNode
    }
    if (cur.parentNode) {
      const idx = Array.prototype.indexOf.call(cur.parentNode.childNodes, cur)
      return { node: cur.parentNode, offset: Math.max(0, idx) }
    }
  }

  // If caret is at the very end of a text node with no following siblings, snap right after its topmost clean block
  if (startNode.nodeType === 3 && startOffset >= (startNode.nodeValue || '').length) {
    let cur = startNode
    while (cur.parentNode && cur.parentNode !== root && !hasFollowingMeaningfulSibling(cur)) {
      cur = cur.parentNode
    }
    if (cur.parentNode) {
      const idx = Array.prototype.indexOf.call(cur.parentNode.childNodes, cur)
      return { node: cur.parentNode, offset: idx + 1 }
    }
  }

  // If caret is at offset 0 of an element node, snap upward while at start of parent
  if (startNode.nodeType === 1 && startNode !== root && startOffset === 0) {
    let cur = startNode
    while (cur.parentNode && cur.parentNode !== root && !hasPrecedingMeaningfulSibling(cur)) {
      cur = cur.parentNode
    }
    if (cur.parentNode) {
      const idx = Array.prototype.indexOf.call(cur.parentNode.childNodes, cur)
      return { node: cur.parentNode, offset: Math.max(0, idx) }
    }
  }

  return { node: startNode, offset: clampOffsetForNode(startNode, startOffset) }
}

export function describeDomContent(containerOrFrag) {
  if (!containerOrFrag) {
    return {
      text: '',
      wordCount: 0,
      mediaCount: 0,
      imageCount: 0,
      figureCount: 0,
      svgCount: 0,
      hasContent: false,
      firstHeadingOrLine: '',
      startsWithHeading: false,
      startSnippet: '',
      endSnippet: '',
    }
  }

  const el =
    typeof DocumentFragment !== 'undefined' && containerOrFrag instanceof DocumentFragment
      ? (() => {
          const d = document.createElement('div')
          d.appendChild(containerOrFrag.cloneNode(true))
          return d
        })()
      : containerOrFrag

  const rawText = (el.textContent || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim()
  const words = rawText ? rawText.split(/\s+/).filter(Boolean) : []

  const figures = [...el.querySelectorAll('figure')]
  const imgs = [...el.querySelectorAll('img')]
  const svgs = [...el.querySelectorAll('svg')]
  const standaloneImgs = imgs.filter((im) => !im.closest('figure'))
  const standaloneSvgs = svgs.filter((s) => !s.closest('figure'))
  const mediaCount = figures.length + standaloneImgs.length + standaloneSvgs.length

  // Detect whether fragment begins with a heading element (h1-h3)
  let firstElement = null
  const findFirstLeafBlock = (node) => {
    for (const child of node.childNodes || []) {
      if (child.nodeType === 3 && (child.nodeValue || '').trim()) return null
      if (child.nodeType === 1) {
        const tag = child.tagName.toLowerCase()
        if (/^h[1-4]$/.test(tag)) return child
        if (['div', 'section', 'article', 'header', 'main'].includes(tag)) {
          const nested = findFirstLeafBlock(child)
          if (nested) return nested
          if (isMeaningfulNode(child)) return child
        }
        if (isMeaningfulNode(child)) return child
      }
    }
    return null
  }
  firstElement = findFirstLeafBlock(el)
  const startsWithHeading = Boolean(firstElement && /^h[1-4]$/i.test(firstElement.tagName || ''))

  let firstHeadingOrLine = ''
  const firstHeading = el.querySelector('h1, h2, h3, h4')
  if (firstHeading) {
    const hText = (firstHeading.textContent || '').replace(/\s+/g, ' ').trim()
    if (hText && hText.length <= 90) firstHeadingOrLine = hText
  }
  if (!firstHeadingOrLine && firstElement) {
    const t = (firstElement.textContent || '').replace(/\s+/g, ' ').trim()
    if (
      t &&
      t.length <= 75 &&
      /^(chapter|ch\.|prologue|epilogue|interlude|part|act|volume|vol\.|section|afterword|preface|introduction|\d+[.)\s])/i.test(
        t,
      )
    ) {
      firstHeadingOrLine = t
    }
  }

  const startSnippet = rawText.length > 130 ? `${rawText.slice(0, 128).trim()}…` : rawText
  const endSnippet = rawText.length > 130 ? `…${rawText.slice(-128).trim()}` : rawText

  return {
    text: rawText,
    wordCount: words.length,
    mediaCount,
    imageCount: imgs.length,
    figureCount: figures.length,
    svgCount: svgs.length,
    hasContent: rawText.length > 0 || mediaCount > 0,
    firstHeadingOrLine,
    startsWithHeading,
    startSnippet,
    endSnippet,
  }
}

const BLOCK_LEVEL_TAGS = new Set([
  'p',
  'div',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'ul',
  'ol',
  'dl',
  'blockquote',
  'figure',
  'section',
  'article',
  'aside',
  'header',
  'footer',
  'nav',
  'main',
  'table',
  'pre',
  'hr',
  'svg',
])

function ensureBlockWrapperIfInlineOnly(fragment) {
  if (!fragment || !fragment.childNodes || fragment.childNodes.length === 0) return
  let hasBlock = false
  let hasMeaningful = false
  for (const child of fragment.childNodes) {
    if (child.nodeType === 1 && BLOCK_LEVEL_TAGS.has(child.tagName.toLowerCase())) {
      hasBlock = true
      break
    }
    if (isMeaningfulNode(child)) hasMeaningful = true
  }
  if (!hasBlock && hasMeaningful) {
    const p = document.createElement('p')
    while (fragment.firstChild) {
      p.appendChild(fragment.firstChild)
    }
    fragment.appendChild(p)
  }
}

/**
 * Simulates cutting the selected range out of `rootEl` on an offscreen clone
 * so the user can preview & confirm before modifying the live chapter.
 */
export function extractSelectionPreview(
  rootEl,
  rangeSnapshot,
  { chapterPath = '', assetDataUrlMap = null } = {},
) {
  if (!rootEl || !rangeSnapshot || rangeSnapshot.collapsed) {
    return { ok: false, error: 'Highlight some text or click an image/figure first.' }
  }
  const clone = rootEl.cloneNode(true)
  const startNode = resolveDomNodePath(clone, rangeSnapshot.startPath)
  const endNode = resolveDomNodePath(clone, rangeSnapshot.endPath)
  if (!startNode || !endNode) {
    return { ok: false, error: 'Could not locate that selection in the chapter. Please highlight it again.' }
  }

  const range = document.createRange()
  try {
    range.setStart(startNode, clampOffsetForNode(startNode, rangeSnapshot.startOffset))
    range.setEnd(endNode, clampOffsetForNode(endNode, rangeSnapshot.endOffset))
  } catch {
    return { ok: false, error: 'Could not read that selection range. Please highlight it again.' }
  }

  if (range.collapsed) {
    return { ok: false, error: 'Highlight some text or click an image/figure first.' }
  }

  normalizeRangeForExtraction(clone, range)
  const extractedFrag = range.extractContents()
  cleanEmptyShells(extractedFrag)
  cleanEmptyShells(clone)
  ensureBlockWrapperIfInlineOnly(extractedFrag)

  const extractedStats = describeDomContent(extractedFrag)
  if (!extractedStats.hasContent) {
    return { ok: false, error: 'The current selection is empty. Highlight text or images to continue.' }
  }

  const remainingStats = describeDomContent(clone)
  const extractedHtml = dehydrateVisualEditorHtml(extractedFrag, {
    chapterPath,
    assetDataUrlMap,
  })
  const remainingHtml = dehydrateVisualEditorHtml(clone, {
    chapterPath,
    assetDataUrlMap,
  })

  return {
    ok: true,
    extractedHtml,
    remainingHtml,
    extractedStats,
    remainingStats,
    suggestedTitle: extractedStats.firstHeadingOrLine || '',
    startsWithHeading: extractedStats.startsWithHeading,
  }
}

/**
 * Simulates splitting a chapter from cursor position to the end of the chapter
 * on an offscreen clone so the user gets a clear split preview before confirming.
 */
export function splitChapterPreview(
  rootEl,
  cursorSnapshot,
  { chapterPath = '', assetDataUrlMap = null } = {},
) {
  if (!rootEl || !cursorSnapshot) {
    return { ok: false, error: 'Click inside the chapter where you want the new chapter to begin.' }
  }
  const clone = rootEl.cloneNode(true)
  const rawStartNode = resolveDomNodePath(clone, cursorSnapshot.startPath)
  if (!rawStartNode) {
    return { ok: false, error: 'Could not find your cursor position. Click inside the chapter and try again.' }
  }

  const normalized = normalizeSplitStartPoint(clone, rawStartNode, cursorSnapshot.startOffset)
  const tailRange = document.createRange()
  try {
    tailRange.setStart(normalized.node, normalized.offset)
    tailRange.setEnd(clone, clone.childNodes.length)
  } catch {
    return { ok: false, error: 'Could not split at that cursor position. Try clicking on a nearby line.' }
  }

  const afterFrag = tailRange.extractContents()
  cleanEmptyShells(clone)
  cleanEmptyShells(afterFrag)
  ensureBlockWrapperIfInlineOnly(afterFrag)

  const beforeStats = describeDomContent(clone)
  const afterStats = describeDomContent(afterFrag)

  if (!afterStats.hasContent) {
    return {
      ok: false,
      error: 'There is no content after your cursor to move into a new chapter. Place your cursor earlier in the chapter.',
    }
  }
  if (!beforeStats.hasContent) {
    return {
      ok: false,
      error: 'Your cursor is at the very start of the chapter. Place it after the first chapter ends to split here.',
    }
  }

  const beforeHtml = dehydrateVisualEditorHtml(clone, { chapterPath, assetDataUrlMap })
  const afterHtml = dehydrateVisualEditorHtml(afterFrag, { chapterPath, assetDataUrlMap })

  return {
    ok: true,
    beforeHtml,
    afterHtml,
    beforeStats,
    afterStats,
    suggestedTitle: afterStats.firstHeadingOrLine || '',
    startsWithHeading: afterStats.startsWithHeading,
  }
}

/**
 * Safely appends or prepends moved chapter HTML into an existing chapter while
 * deduplicating any colliding `id` attributes (and optionally recording
 * `oldId -> newId` mappings in `idRenameMap` so internal `#fragment` links
 * can be updated automatically).
 */
export function mergeChapterBodyHtml(
  existingBodyHtml,
  incomingBodyHtml,
  placement = 'end',
  idRenameMap = null,
) {
  const existing = String(existingBodyHtml || '').trim()
  const incoming = String(incomingBodyHtml || '').trim()
  if (!incoming) return existing
  if (!existing) return incoming

  let safeIncoming = incoming
  if (typeof DOMParser !== 'undefined') {
    try {
      const parser = new DOMParser()
      const existingDoc = parser.parseFromString(`<!DOCTYPE html><html><body>${existing}</body></html>`, 'text/html')
      const incomingDoc = parser.parseFromString(`<!DOCTYPE html><html><body>${incoming}</body></html>`, 'text/html')
      const usedIds = new Set()
      existingDoc.body.querySelectorAll('[id]').forEach((el) => {
        const val = el.getAttribute('id')
        if (val) usedIds.add(val)
      })
      if (usedIds.size > 0) {
        let renamed = false
        incomingDoc.body.querySelectorAll('[id]').forEach((el) => {
          const val = el.getAttribute('id')
          if (val && usedIds.has(val)) {
            let nextId = `${val}-moved`
            let counter = 2
            while (usedIds.has(nextId)) {
              nextId = `${val}-moved-${counter}`
              counter += 1
            }
            el.setAttribute('id', nextId)
            usedIds.add(nextId)
            if (idRenameMap && typeof idRenameMap.set === 'function') {
              idRenameMap.set(val, nextId)
            }
            renamed = true
          }
        })
        if (renamed) safeIncoming = incomingDoc.body.innerHTML
      }
    } catch {
      /* Fall back to simple string join if DOMParser fails. */
    }
  } else {
    // Node / SSR fallback for colliding id deduplication
    const usedIds = new Set()
    for (const m of existing.matchAll(/\bid=["']([^"']+)["']/gi)) {
      if (m[1]) usedIds.add(m[1])
    }
    if (usedIds.size > 0) {
      safeIncoming = incoming.replace(/(\bid=)(["'])([^"']+)\2/gi, (full, attr, quote, val) => {
        if (!val || !usedIds.has(val)) {
          if (val) usedIds.add(val)
          return full
        }
        let nextId = `${val}-moved`
        let counter = 2
        while (usedIds.has(nextId)) {
          nextId = `${val}-moved-${counter}`
          counter += 1
        }
        usedIds.add(nextId)
        if (idRenameMap && typeof idRenameMap.set === 'function') {
          idRenameMap.set(val, nextId)
        }
        return `${attr}${quote}${nextId}${quote}`
      })
    }
  }

  return placement === 'start' ? `${safeIncoming}\n${existing}` : `${existing}\n${safeIncoming}`
}

const PAGE_BREAK_HTML = '<div class="hongakure-page-break" aria-hidden="true"></div>'

function extractStylesheetHrefsFromHead(headInner) {
  const hrefs = []
  const str = String(headInner || '')
  const linkRe = /<link\b([^>]*)>/gi
  let match = linkRe.exec(str)
  while (match) {
    const attrs = match[1] || ''
    if (/\brel=["'][^"']*stylesheet/i.test(attrs) || /\btype=["']text\/css["']/i.test(attrs)) {
      const hrefMatch = attrs.match(/\bhref=["']([^"']+)["']/i)
      if (hrefMatch?.[1]) hrefs.push(hrefMatch[1])
    }
    match = linkRe.exec(str)
  }
  return hrefs
}

/**
 * Merges `<link rel="stylesheet">` entries from multiple source chapters into
 * a target chapter's `<head>`, rebasing relative hrefs cleanly so no styles
 * are lost when combining chapters.
 */
function mergeChapterHeads(targetChapter, otherChapters, targetDisplayTitle, project) {
  const targetDir = getDirPath(targetChapter?.fullPath || '')
  let head = copyChapterHeadWithTitle(targetChapter?.headInner || '', targetDisplayTitle, {
    sourceDir: targetDir,
    targetDir,
    project,
  })
  const existingPaths = new Set(
    extractStylesheetHrefsFromHead(head).map((href) => resolvePath(targetDir, href).toLowerCase()),
  )

  for (const ch of otherChapters || []) {
    if (!ch || !ch.headInner) continue
    const srcDir = getDirPath(ch.fullPath || '')
    for (const rawHref of extractStylesheetHrefsFromHead(ch.headInner)) {
      if (isExternalOrInlineUrl(rawHref)) continue
      const resolved = resolvePath(srcDir, rawHref)
      const lower = resolved.toLowerCase()
      if (!resolved || existingPaths.has(lower)) continue
      existingPaths.add(lower)
      const rebasedHref = rebaseRelativeUrl(rawHref, srcDir, targetDir)
      head = `${head}\n  <link rel="stylesheet" type="text/css" href="${escapeXml(rebasedHref)}"/>`
    }
  }
  return head
}

function prepareChapterHtmlForCombining(ch, targetFullPath, assetDataUrlMap) {
  let html = String(ch?.bodyHtml || '').trim()
  if (ch?.fitSinglePage && !chapterHasFullSinglePageWrapper(html)) {
    html = toggleChapterSinglePageHtml(html, true)
  }
  html = rebaseChapterFragmentUrls(html, ch?.fullPath || '', targetFullPath, assetDataUrlMap)
  // When multiple chapters are combined into one file, convert chapter-scoped single-page wrappers
  // to section-scoped wrappers so each locked page still renders as 1 exact viewport page in the Reader
  html = html.replace(/data-hongakure-single-page="chapter"/gi, 'data-hongakure-single-page="section"')
  return html.trim()
}

function combineOrderedHtmlChunks(chunks, insertPageBreaks = false, onChunkIdRename = null) {
  const normalized = chunks.map((item) =>
    typeof item === 'string'
      ? { html: item.trim(), sourcePath: '' }
      : { html: String(item?.html || '').trim(), sourcePath: item?.sourcePath || '' },
  )
  const nonEmpty = normalized.filter((c) => Boolean(c.html))
  if (nonEmpty.length === 0) return ''
  let combined = nonEmpty[0].html
  for (let i = 1; i < nonEmpty.length; i += 1) {
    const incoming = insertPageBreaks ? `${PAGE_BREAK_HTML}\n${nonEmpty[i].html}` : nonEmpty[i].html
    const renameMap = onChunkIdRename ? new Map() : null
    combined = mergeChapterBodyHtml(combined, incoming, 'end', renameMap)
    if (renameMap && renameMap.size > 0 && nonEmpty[i].sourcePath) {
      onChunkIdRename(nonEmpty[i].sourcePath, renameMap)
    }
  }
  return combined
}

/**
 * Merges 2 or more selected chapters (in their current spine order) into 1
 * single chapter kept at the position of the first selected chapter, preserving
 * all `<img>` / `<svg><image>` relative paths, CSS stylesheet links, and
 * `.hongakure-single-page` classes while removing redundant chapter entries
 * and updating any internal `<a href>` links pointing to removed chapter files.
 */
export function mergeChaptersIntoOne(
  project,
  selectedIds,
  { title = '', numberLabel = '', insertPageBreaks = false } = {},
) {
  if (!project || !Array.isArray(project.chapters)) {
    throw new Error('No EPUB project is currently open.')
  }
  const idSet = selectedIds instanceof Set ? selectedIds : new Set(selectedIds || [])
  const selected = project.chapters.filter((ch) => idSet.has(ch.id))
  if (selected.length < 2) {
    throw new Error('Select at least 2 chapters to merge into 1 chapter.')
  }

  const anchor = selected[0]
  const cleanTitle = String(title || '').replace(/\s+/g, ' ').trim() || anchor.title || 'Merged Chapter'
  const cleanLabel = String(numberLabel ?? '').replace(/\s+/g, ' ').trim()
  const displayTitle = formatChapterTocDisplay(cleanLabel, cleanTitle, cleanTitle)

  const idRenamesByOldPath = new Map()
  const recordRenames = (srcPath, renameMap) => {
    const key = String(srcPath || '').toLowerCase()
    if (!key || !renameMap || renameMap.size === 0) return
    const existing = idRenamesByOldPath.get(key) || new Map()
    for (const [oldId, newId] of renameMap.entries()) {
      existing.set(oldId, newId)
    }
    idRenamesByOldPath.set(key, existing)
  }

  const chunks = selected.map((ch) => ({
    sourcePath: ch.fullPath || '',
    html: prepareChapterHtmlForCombining(ch, anchor.fullPath, project.assetDataUrlMap),
  }))
  const combinedBody = combineOrderedHtmlChunks(chunks, Boolean(insertPageBreaks), recordRenames)
  const mergedHead = mergeChapterHeads(anchor, selected.slice(1), displayTitle, project)

  const mergedChapter = {
    ...anchor,
    title: cleanTitle,
    numberLabel: cleanLabel,
    headInner: mergedHead,
    bodyHtml: combinedBody,
    fitSinglePage: chapterHasFullSinglePageWrapper(combinedBody),
    originIndices: mergeOriginIndicesList(selected),
    rawXhtml: '',
    dirty: true,
  }

  const removedIds = new Set(selected.slice(1).map((c) => c.id))
  const removedPaths = new Set(selected.slice(1).map((c) => (c.fullPath || '').toLowerCase()).filter(Boolean))

  // Clean up any stale entry in extraFiles just in case a removed chapter path existed there
  let nextExtraFiles = project.extraFiles
  if (project.extraFiles && removedPaths.size > 0) {
    let needsClone = false
    for (const k of project.extraFiles.keys()) {
      if (removedPaths.has(String(k).toLowerCase())) {
        needsClone = true
        break
      }
    }
    if (needsClone) {
      nextExtraFiles = new Map()
      for (const [k, v] of project.extraFiles.entries()) {
        if (!removedPaths.has(String(k).toLowerCase())) nextExtraFiles.set(k, v)
      }
    }
  }

  const rawNextChapters = []
  for (const ch of project.chapters) {
    if (ch.id === anchor.id) rawNextChapters.push(mergedChapter)
    else if (!removedIds.has(ch.id)) rawNextChapters.push(ch)
  }

  const redirectsByOldPath = new Map()
  for (const oldCh of selected.slice(1)) {
    if (oldCh.fullPath && anchor.fullPath) {
      redirectsByOldPath.set(oldCh.fullPath.toLowerCase(), anchor.fullPath)
    }
  }
  const { chapters: nextChapters, rewrittenLinksCount } = rewriteInternalLinksForRedirects(
    rawNextChapters,
    redirectsByOldPath,
    idRenamesByOldPath,
  )
  const finalMergedChapter = nextChapters.find((c) => c.id === anchor.id) || mergedChapter

  return {
    chapters: nextChapters,
    extraFiles: nextExtraFiles,
    mergedChapter: finalMergedChapter,
    customNumbering: Boolean(project.customNumbering || cleanLabel),
    removedCount: removedIds.size,
    mergedCount: selected.length,
    rewrittenLinksCount,
  }
}

/**
 * Moves the HTML body contents of 1 or more selected source chapters (in their
 * current spine order) into an existing non-selected destination chapter (at
 * either start or end, with optional page breaks), rebasing all image & CSS
 * links, removing emptied source chapters, and rewriting internal `<a href>`
 * links across all chapters so links never break.
 */
export function moveChaptersIntoExisting(
  project,
  selectedIds,
  targetChapterId,
  { placement = 'end', insertPageBreaks = false } = {},
) {
  if (!project || !Array.isArray(project.chapters)) {
    throw new Error('No EPUB project is currently open.')
  }
  const idSet = selectedIds instanceof Set ? selectedIds : new Set(selectedIds || [])
  const target = project.chapters.find((ch) => ch.id === targetChapterId)
  if (!target) {
    throw new Error('Please pick an existing destination chapter.')
  }
  if (idSet.has(target.id)) {
    throw new Error('The destination chapter must not be one of the selected source chapters.')
  }

  const sources = project.chapters.filter((ch) => idSet.has(ch.id) && ch.id !== target.id)
  if (sources.length === 0) {
    throw new Error('Select at least 1 chapter to move.')
  }

  const idRenamesByOldPath = new Map()
  const recordRenames = (srcPath, renameMap) => {
    const key = String(srcPath || '').toLowerCase()
    if (!key || !renameMap || renameMap.size === 0) return
    const existing = idRenamesByOldPath.get(key) || new Map()
    for (const [oldId, newId] of renameMap.entries()) {
      existing.set(oldId, newId)
    }
    idRenamesByOldPath.set(key, existing)
  }

  const sourceChunks = sources.map((ch) => ({
    sourcePath: ch.fullPath || '',
    html: prepareChapterHtmlForCombining(ch, target.fullPath, project.assetDataUrlMap),
  }))
  const targetChunk = prepareChapterHtmlForCombining(target, target.fullPath, project.assetDataUrlMap)

  // Always preserve destination chapter's existing IDs while tracking any deduplicated source IDs
  let combinedBody = targetChunk
  if (placement === 'start') {
    let incomingCombined = combineOrderedHtmlChunks(
      sourceChunks,
      Boolean(insertPageBreaks),
      recordRenames,
    )
    if (incomingCombined) {
      if (insertPageBreaks && combinedBody) {
        incomingCombined = `${incomingCombined}\n${PAGE_BREAK_HTML}`
      }
      const prependRenameMap = new Map()
      combinedBody = mergeChapterBodyHtml(combinedBody, incomingCombined, 'start', prependRenameMap)
      if (prependRenameMap.size > 0) {
        for (const src of sources) {
          const srcKey = (src.fullPath || '').toLowerCase()
          if (!srcKey) continue
          const existingMap = idRenamesByOldPath.get(srcKey) || new Map()
          // Chain any earlier rename (a -> b) with prepend rename (b -> c)
          for (const [origId, midId] of [...existingMap.entries()]) {
            if (prependRenameMap.has(midId)) {
              existingMap.set(origId, prependRenameMap.get(midId))
            }
          }
          for (const [oldId, newId] of prependRenameMap.entries()) {
            if (!existingMap.has(oldId)) existingMap.set(oldId, newId)
          }
          idRenamesByOldPath.set(srcKey, existingMap)
        }
      }
    }
  } else {
    combinedBody = combineOrderedHtmlChunks(
      [{ sourcePath: target.fullPath || '', html: targetChunk }, ...sourceChunks],
      Boolean(insertPageBreaks),
      recordRenames,
    )
  }

  const targetDisplayTitle = formatChapterTocDisplay(
    target.numberLabel || '',
    target.title || 'Chapter',
    'Chapter',
  )
  const mergedHead = mergeChapterHeads(target, sources, targetDisplayTitle, project)

  const updatedTarget = {
    ...target,
    headInner: mergedHead,
    bodyHtml: combinedBody,
    fitSinglePage: chapterHasFullSinglePageWrapper(combinedBody),
    originIndices: mergeOriginIndicesList([target, ...sources]),
    rawXhtml: '',
    dirty: true,
  }

  const removedIds = new Set(sources.map((c) => c.id))
  const removedPaths = new Set(sources.map((c) => (c.fullPath || '').toLowerCase()).filter(Boolean))

  let nextExtraFiles = project.extraFiles
  if (project.extraFiles && removedPaths.size > 0) {
    let needsClone = false
    for (const k of project.extraFiles.keys()) {
      if (removedPaths.has(String(k).toLowerCase())) {
        needsClone = true
        break
      }
    }
    if (needsClone) {
      nextExtraFiles = new Map()
      for (const [k, v] of project.extraFiles.entries()) {
        if (!removedPaths.has(String(k).toLowerCase())) nextExtraFiles.set(k, v)
      }
    }
  }

  const rawNextChapters = []
  for (const ch of project.chapters) {
    if (ch.id === target.id) rawNextChapters.push(updatedTarget)
    else if (!removedIds.has(ch.id)) rawNextChapters.push(ch)
  }

  const redirectsByOldPath = new Map()
  for (const src of sources) {
    if (src.fullPath && target.fullPath) {
      redirectsByOldPath.set(src.fullPath.toLowerCase(), target.fullPath)
    }
  }
  const { chapters: nextChapters, rewrittenLinksCount } = rewriteInternalLinksForRedirects(
    rawNextChapters,
    redirectsByOldPath,
    idRenamesByOldPath,
  )
  const finalTarget = nextChapters.find((c) => c.id === target.id) || updatedTarget

  return {
    chapters: nextChapters,
    extraFiles: nextExtraFiles,
    targetChapter: finalTarget,
    movedCount: sources.length,
    rewrittenLinksCount,
  }
}

/* ==========================================================================
 * 2d. Semantic Page Management inside Chapters (`<section class="hongakure-page">`)
 * ========================================================================== */

const PAGE_BREAK_BEFORE_STYLE_RE = /(?:page-)?break-before\s*:\s*(?:always|page|left|right)/i
const PAGE_BREAK_AFTER_STYLE_RE = /(?:page-)?break-after\s*:\s*(?:always|page|left|right)/i
const PAGE_BREAK_CLASS_RE = /\b(?:hongakure-page-break|mbp_pagebreak|page-?break|calibre_pb)\b/i

function isStandalonePageBreakElement(el) {
  if (!el || el.nodeType !== 1) return false
  const tag = el.tagName.toLowerCase()
  if (tag === 'hr') return true
  if (el.classList?.contains('hongakure-page-break')) return true
  const cls = el.getAttribute('class') || ''
  const style = el.getAttribute('style') || ''
  const hasContent =
    (el.textContent || '').replace(/\u00a0/g, ' ').trim().length > 0 ||
    Boolean(el.querySelector('img, svg, figure, image, video, audio, table'))
  if (!hasContent && (PAGE_BREAK_CLASS_RE.test(cls) || PAGE_BREAK_BEFORE_STYLE_RE.test(style) || PAGE_BREAK_AFTER_STYLE_RE.test(style))) {
    return true
  }
  return false
}

function hasCssPageBreakBefore(el) {
  if (!el || el.nodeType !== 1) return false
  const style = el.getAttribute('style') || ''
  return PAGE_BREAK_BEFORE_STYLE_RE.test(style)
}

function hasCssPageBreakAfter(el) {
  if (!el || el.nodeType !== 1) return false
  const style = el.getAttribute('style') || ''
  return PAGE_BREAK_AFTER_STYLE_RE.test(style)
}

function makePageId(index, usedIds = new Set()) {
  let base = `page-${index + 1}`
  if (!usedIds.has(base)) {
    usedIds.add(base)
    return base
  }
  let suffix = 2
  while (usedIds.has(`${base}-${suffix}`)) suffix += 1
  const id = `${base}-${suffix}`
  usedIds.add(id)
  return id
}

function ensureUniquePageIds(pages) {
  const used = new Set()
  return pages.map((p, idx) => {
    let id = String(p.id || '').trim()
    if (!id || used.has(id)) {
      id = makePageId(idx, used)
    } else {
      used.add(id)
    }
    const title = String(p.title || '').replace(/\s+/g, ' ').trim()
    return {
      index: idx,
      id,
      title,
      displayTitle: title || `Page ${idx + 1}`,
      fitSinglePage: Boolean(p.fitSinglePage),
      bodyHtml: String(p.bodyHtml || '').trim(),
    }
  })
}

/**
 * Parses a chapter's HTML body into ordered semantic pages, automatically
 * recognizing `<section class="hongakure-page">`, `.hongakure-page-break`,
 * `<hr>`, CSS `page-break-before/after`, and `.hongakure-single-page` blocks.
 */
export function parseChapterPages(bodyHtml) {
  const raw = String(bodyHtml || '').trim()
  if (!raw) {
    return ensureUniquePageIds([{ id: 'page-1', title: '', fitSinglePage: false, bodyHtml: '' }])
  }

  // Node / SSR fallback when DOMParser is unavailable
  if (typeof DOMParser === 'undefined') {
    const sectionRe = /<section\b([^>]*\bclass=["'][^"']*\bhongakure-page\b[^"']*["'][^>]*)>([\s\S]*?)<\/section>/gi
    const matchedSections = [...raw.matchAll(sectionRe)]
    if (matchedSections.length > 0) {
      const parsed = matchedSections.map((m, idx) => {
        const attrs = m[1] || ''
        const idMatch = attrs.match(/\bid=["']([^"']+)["']/i)
        const titleMatch = attrs.match(/\bdata-page-title=["']([^"']*)["']/i)
        const isSingle = /\bhongakure-single-page\b/i.test(attrs)
        return {
          id: idMatch?.[1] || `page-${idx + 1}`,
          title: titleMatch?.[1] || '',
          fitSinglePage: isSingle,
          bodyHtml: (m[2] || '').trim(),
        }
      })
      return ensureUniquePageIds(parsed)
    }
    const parts = raw
      .split(/<div\b[^>]*\bhongakure-page-break\b[^>]*>[\s\S]*?<\/div>|<hr\b[^>]*\/?>/gi)
      .map((s) => s.trim())
      .filter(Boolean)
    if (parts.length > 1) {
      return ensureUniquePageIds(
        parts.map((part, idx) => ({
          id: `page-${idx + 1}`,
          title: '',
          fitSinglePage: chapterHasFullSinglePageWrapper(part),
          bodyHtml: part,
        })),
      )
    }
    return ensureUniquePageIds([
      {
        id: 'page-1',
        title: '',
        fitSinglePage: chapterHasFullSinglePageWrapper(raw),
        bodyHtml: raw,
      },
    ])
  }

  try {
    const parser = new DOMParser()
    const doc = parser.parseFromString(`<!DOCTYPE html><html><body>${raw}</body></html>`, 'text/html')
    // Strip any editor UI dividers if present
    doc.body.querySelectorAll('[data-epube-ui-only="true"]').forEach((el) => el.remove())

    // Unwrap a single outer Calibre/commercial wrapper <div> (not .hongakure-page/.hongakure-single-page)
    // if page breaks exist directly inside it
    let container = doc.body
    const meaningfulTop = [...container.childNodes].filter((n) =>
      n.nodeType === 3 ? (n.nodeValue || '').trim().length > 0 : n.nodeType === 1,
    )
    if (
      meaningfulTop.length === 1 &&
      meaningfulTop[0].nodeType === 1 &&
      ['div', 'section', 'article', 'main'].includes(meaningfulTop[0].tagName.toLowerCase()) &&
      !meaningfulTop[0].classList.contains('hongakure-page') &&
      !meaningfulTop[0].classList.contains('hongakure-single-page')
    ) {
      const inner = meaningfulTop[0]
      const hasInnerBreaks = [...inner.children].some(
        (el) =>
          el.classList.contains('hongakure-page') ||
          el.classList.contains('hongakure-single-page') ||
          isStandalonePageBreakElement(el) ||
          hasCssPageBreakBefore(el) ||
          hasCssPageBreakAfter(el),
      )
      if (hasInnerBreaks) container = inner
    }

    const pages = []
    let bufferNodes = []

    const flushBuffer = () => {
      const hasMeaningful = bufferNodes.some((n) => isMeaningfulNode(n))
      if (!hasMeaningful) {
        bufferNodes = []
        return
      }
      const holder = doc.createElement('div')
      bufferNodes.forEach((n) => holder.appendChild(n.cloneNode(true)))
      pages.push({
        id: `page-${pages.length + 1}`,
        title: '',
        fitSinglePage: false,
        bodyHtml: holder.innerHTML.trim(),
      })
      bufferNodes = []
    }

    for (const child of [...container.childNodes]) {
      if (child.nodeType === 1) {
        if (child.classList.contains('hongakure-page')) {
          flushBuffer()
          pages.push({
            id: child.getAttribute('id') || `page-${pages.length + 1}`,
            title: (child.getAttribute('data-page-title') || '').trim(),
            fitSinglePage: child.classList.contains('hongakure-single-page'),
            bodyHtml: child.innerHTML.trim(),
          })
          continue
        }

        if (child.classList.contains('hongakure-single-page')) {
          flushBuffer()
          pages.push({
            id: child.getAttribute('id') || `page-${pages.length + 1}`,
            title: (child.getAttribute('data-page-title') || '').trim(),
            fitSinglePage: true,
            bodyHtml: child.innerHTML.trim(),
          })
          continue
        }

        if (isStandalonePageBreakElement(child)) {
          flushBuffer()
          continue
        }

        if (hasCssPageBreakBefore(child)) {
          flushBuffer()
          const cloned = child.cloneNode(true)
          cloned.style?.removeProperty?.('page-break-before')
          cloned.style?.removeProperty?.('break-before')
          if (cloned.getAttribute('style') === '') cloned.removeAttribute('style')
          bufferNodes.push(cloned)
          if (hasCssPageBreakAfter(child)) {
            cloned.style?.removeProperty?.('page-break-after')
            cloned.style?.removeProperty?.('break-after')
            if (cloned.getAttribute('style') === '') cloned.removeAttribute('style')
            flushBuffer()
          }
          continue
        }

        if (hasCssPageBreakAfter(child)) {
          const cloned = child.cloneNode(true)
          cloned.style?.removeProperty?.('page-break-after')
          cloned.style?.removeProperty?.('break-after')
          if (cloned.getAttribute('style') === '') cloned.removeAttribute('style')
          bufferNodes.push(cloned)
          flushBuffer()
          continue
        }
      }

      bufferNodes.push(child)
    }

    flushBuffer()
    if (pages.length === 0) {
      return ensureUniquePageIds([{ id: 'page-1', title: '', fitSinglePage: false, bodyHtml: raw }])
    }
    return ensureUniquePageIds(pages)
  } catch {
    return ensureUniquePageIds([{ id: 'page-1', title: '', fitSinglePage: false, bodyHtml: raw }])
  }
}

/**
 * Serializes an ordered array of page objects into clean semantic
 * `<section class="hongakure-page" id="page-..." data-page-title="...">` HTML.
 */
export function serializePagesToChapterHtml(pages) {
  const normalized = ensureUniquePageIds(pages || [])
  if (normalized.length === 0) return ''
  return normalized
    .map((p) => {
      const classes = p.fitSinglePage ? 'hongakure-page hongakure-single-page' : 'hongakure-page'
      const titleAttr = p.title ? ` data-page-title="${escapeXml(p.title)}"` : ''
      const singleAttr = p.fitSinglePage ? ' data-hongakure-single-page="page"' : ''
      const body = p.bodyHtml || '<p>&#160;</p>'
      return `<section class="${classes}" id="${escapeXml(p.id)}"${titleAttr}${singleAttr}>\n${body}\n</section>`
    })
    .join('\n')
}

export function updateChapterPageTitle(bodyHtml, pageIndex, nextTitle) {
  const pages = parseChapterPages(bodyHtml)
  if (pageIndex < 0 || pageIndex >= pages.length) return bodyHtml
  pages[pageIndex] = {
    ...pages[pageIndex],
    title: String(nextTitle ?? '').replace(/\s+/g, ' ').trim(),
  }
  return serializePagesToChapterHtml(pages)
}

export function toggleChapterPageFitSinglePage(bodyHtml, pageIndex) {
  const pages = parseChapterPages(bodyHtml)
  if (pageIndex < 0 || pageIndex >= pages.length) {
    return { bodyHtml, fitSinglePage: false, chapterFitSinglePage: false }
  }
  const nextVal = !pages[pageIndex].fitSinglePage
  pages[pageIndex] = {
    ...pages[pageIndex],
    fitSinglePage: nextVal,
  }
  const updatedHtml = serializePagesToChapterHtml(pages)
  return {
    bodyHtml: updatedHtml,
    fitSinglePage: nextVal,
    chapterFitSinglePage: pages.length === 1 && nextVal,
  }
}

export function mergePageWithPrevious(bodyHtml, pageIndex) {
  const pages = parseChapterPages(bodyHtml)
  if (pageIndex <= 0 || pageIndex >= pages.length) {
    return { ok: false, bodyHtml, pages }
  }
  const prev = pages[pageIndex - 1]
  const cur = pages[pageIndex]
  const combinedBody = mergeChapterBodyHtml(prev.bodyHtml, cur.bodyHtml, 'end')
  const nextPages = [
    ...pages.slice(0, pageIndex - 1),
    {
      ...prev,
      bodyHtml: combinedBody,
      fitSinglePage: prev.fitSinglePage && cur.fitSinglePage,
    },
    ...pages.slice(pageIndex + 1),
  ]
  const updatedHtml = serializePagesToChapterHtml(nextPages)
  return {
    ok: true,
    bodyHtml: updatedHtml,
    pages: ensureUniquePageIds(nextPages),
    mergedIntoTitle: prev.displayTitle,
    removedTitle: cur.displayTitle,
  }
}

/**
 * Splits the current page at the user's cursor inside the Visual Editor into
 * two clean `<section class="hongakure-page">` sections, preserving all images
 * and sibling pages.
 */
export function splitPageAtCursorPreview(
  rootEl,
  cursorSnapshot,
  { chapterPath = '', assetDataUrlMap = null } = {},
) {
  if (!rootEl || !cursorSnapshot) {
    return { ok: false, error: 'Click inside the chapter text where you want to insert a page break.' }
  }

  const clone = rootEl.cloneNode(true)
  const rawStartNode = resolveDomNodePath(clone, cursorSnapshot.startPath)
  if (!rawStartNode) {
    return { ok: false, error: 'Could not locate your cursor position. Click inside the chapter and try again.' }
  }

  // Strip UI-only divider elements ONLY AFTER resolving the node path!
  clone.querySelectorAll('[data-epube-ui-only="true"]').forEach((el) => el.remove())

  const pageSection =
    (rawStartNode.nodeType === 1 ? rawStartNode : rawStartNode.parentElement)?.closest?.('.hongakure-page') ||
    null

  if (pageSection && clone.contains(pageSection)) {
    const normalized = normalizeSplitStartPoint(pageSection, rawStartNode, cursorSnapshot.startOffset)
    const tailRange = document.createRange()
    try {
      tailRange.setStart(normalized.node, normalized.offset)
      tailRange.setEnd(pageSection, pageSection.childNodes.length)
    } catch {
      return { ok: false, error: 'Could not insert a page break at that exact cursor spot.' }
    }
    const afterFrag = tailRange.extractContents()
    cleanEmptyShells(pageSection)
    cleanEmptyShells(afterFrag)
    ensureBlockWrapperIfInlineOnly(afterFrag)

    const beforeStats = describeDomContent(pageSection)
    const afterStats = describeDomContent(afterFrag)
    if (!beforeStats.hasContent || !afterStats.hasContent) {
      return {
        ok: false,
        error: 'Place your cursor between two pieces of content (not at the very start or end of a page) to split it.',
      }
    }

    const newSec = document.createElement('section')
    newSec.className = 'hongakure-page'
    newSec.id = uid('page')
    newSec.appendChild(afterFrag)
    pageSection.parentNode.insertBefore(newSec, pageSection.nextSibling)

    const allSections = [...clone.children].filter(
      (el) => el.nodeType === 1 && el.classList.contains('hongakure-page'),
    )
    const newPageIndex = Math.max(0, allSections.indexOf(newSec))
    const dehydrated = dehydrateVisualEditorHtml(clone, { chapterPath, assetDataUrlMap })
    const pages = parseChapterPages(dehydrated)
    return {
      ok: true,
      updatedHtml: serializePagesToChapterHtml(pages),
      pages,
      newPageIndex,
    }
  }

  // Chapter is not yet wrapped in `.hongakure-page` sections — split at cursor and materialize pages
  const normalized = normalizeSplitStartPoint(clone, rawStartNode, cursorSnapshot.startOffset)
  const tailRange = document.createRange()
  try {
    tailRange.setStart(normalized.node, normalized.offset)
    tailRange.setEnd(clone, clone.childNodes.length)
  } catch {
    return { ok: false, error: 'Could not insert a page break at that exact cursor spot.' }
  }
  const afterFrag = tailRange.extractContents()
  cleanEmptyShells(clone)
  cleanEmptyShells(afterFrag)
  ensureBlockWrapperIfInlineOnly(afterFrag)

  const beforeStats = describeDomContent(clone)
  const afterStats = describeDomContent(afterFrag)
  if (!beforeStats.hasContent || !afterStats.hasContent) {
    return {
      ok: false,
      error: 'Place your cursor between two pieces of content (not at the very start or end) to split into pages.',
    }
  }

  const beforeHtml = dehydrateVisualEditorHtml(clone, { chapterPath, assetDataUrlMap })
  const afterHtml = dehydrateVisualEditorHtml(afterFrag, { chapterPath, assetDataUrlMap })
  const beforePages = parseChapterPages(beforeHtml)
  const afterPages = parseChapterPages(afterHtml)
  const mergedPages = ensureUniquePageIds([...beforePages, ...afterPages])
  return {
    ok: true,
    updatedHtml: serializePagesToChapterHtml(mergedPages),
    pages: mergedPages,
    newPageIndex: beforePages.length,
  }
}

/**
 * Extracts selected text and/or images on an offscreen clone while identifying
 * which page the selection belonged to, for "Create New Page from Selection"
 * and "Move Selection to Existing Page...".
 */
export function extractSelectionForPagePreview(
  rootEl,
  rangeSnapshot,
  { chapterPath = '', assetDataUrlMap = null } = {},
) {
  if (!rootEl || !rangeSnapshot || rangeSnapshot.collapsed) {
    return { ok: false, error: 'Highlight some text or click an image/figure first.' }
  }
  const clone = rootEl.cloneNode(true)
  const startNode = resolveDomNodePath(clone, rangeSnapshot.startPath)
  const endNode = resolveDomNodePath(clone, rangeSnapshot.endPath)
  if (!startNode || !endNode) {
    return { ok: false, error: 'Could not locate that selection. Please highlight it again.' }
  }

  // Strip UI-only dividers AFTER resolving range paths
  clone.querySelectorAll('[data-epube-ui-only="true"]').forEach((el) => el.remove())

  const pageSectionsBefore = [...clone.children].filter(
    (el) => el.nodeType === 1 && el.classList.contains('hongakure-page'),
  )
  const startEl = startNode.nodeType === 1 ? startNode : startNode.parentElement
  const startSection = startEl?.closest?.('.hongakure-page') || null
  let sourcePageIndex = 0
  if (startSection && pageSectionsBefore.length > 0) {
    const idx = pageSectionsBefore.indexOf(startSection)
    if (idx >= 0) sourcePageIndex = idx
  }

  const range = document.createRange()
  try {
    range.setStart(startNode, clampOffsetForNode(startNode, rangeSnapshot.startOffset))
    range.setEnd(endNode, clampOffsetForNode(endNode, rangeSnapshot.endOffset))
  } catch {
    return { ok: false, error: 'Could not read that selection range. Please highlight it again.' }
  }
  if (range.collapsed) {
    return { ok: false, error: 'Highlight some text or click an image/figure first.' }
  }

  normalizeRangeForExtraction(clone, range)
  const extractedFrag = range.extractContents()
  cleanEmptyShells(extractedFrag)
  cleanEmptyShells(clone)
  ensureBlockWrapperIfInlineOnly(extractedFrag)

  // Unwrap any partial `.hongakure-page` wrapper accidentally cloned inside extractedFrag
  extractedFrag.querySelectorAll('.hongakure-page').forEach((sec) => {
    while (sec.firstChild) sec.parentNode.insertBefore(sec.firstChild, sec)
    sec.remove()
  })

  const extractedStats = describeDomContent(extractedFrag)
  if (!extractedStats.hasContent) {
    return { ok: false, error: 'The current selection is empty. Highlight text or images first.' }
  }

  const extractedHtml = dehydrateVisualEditorHtml(extractedFrag, { chapterPath, assetDataUrlMap })
  const remainingRaw = dehydrateVisualEditorHtml(clone, { chapterPath, assetDataUrlMap })
  const remainingPages = parseChapterPages(remainingRaw)
  const remainingHasContent = describeDomContent(clone).hasContent

  return {
    ok: true,
    extractedHtml,
    remainingHtml: remainingHasContent ? serializePagesToChapterHtml(remainingPages) : '',
    remainingPages,
    remainingHasContent,
    sourcePageIndex: Math.min(sourcePageIndex, Math.max(0, remainingPages.length - 1)),
    extractedStats,
    suggestedTitle: extractedStats.firstHeadingOrLine || '',
  }
}

export function createNewPageFromSelectionInChapter(
  remainingHtml,
  extractedHtml,
  { title = '', position = 'after', currentPageIndex = 0, fitSinglePage = false } = {},
) {
  const existingPages = String(remainingHtml || '').trim() ? parseChapterPages(remainingHtml) : []
  const newPage = {
    id: uid('page'),
    title: String(title || '').replace(/\s+/g, ' ').trim(),
    fitSinglePage: Boolean(fitSinglePage),
    bodyHtml: String(extractedHtml || '').trim(),
  }

  let insertIdx = existingPages.length
  if (position === 'before') {
    insertIdx = Math.max(0, Math.min(currentPageIndex, existingPages.length))
  } else if (position === 'after') {
    insertIdx = Math.max(0, Math.min(currentPageIndex + 1, existingPages.length))
  } else {
    insertIdx = existingPages.length
  }

  const nextPages = [...existingPages]
  nextPages.splice(insertIdx, 0, newPage)
  const normalized = ensureUniquePageIds(nextPages)
  return {
    updatedHtml: serializePagesToChapterHtml(normalized),
    pages: normalized,
    insertedPageIndex: insertIdx,
  }
}

export function moveSelectionToExistingPage(
  project,
  sourceChapterId,
  remainingSourceHtml,
  extractedHtml,
  destChapterId,
  destPageIndex,
  { placement = 'end' } = {},
) {
  if (!project || !Array.isArray(project.chapters)) {
    throw new Error('No EPUB project is currently open.')
  }
  const sourceChapter = project.chapters.find((c) => c.id === sourceChapterId)
  const destChapter = project.chapters.find((c) => c.id === destChapterId)
  if (!sourceChapter || !destChapter) {
    throw new Error('Could not find the selected source or destination chapter.')
  }

  const rebasedIncoming = rebaseChapterFragmentUrls(
    extractedHtml,
    sourceChapter.fullPath,
    destChapter.fullPath,
    project.assetDataUrlMap,
  )

  if (sourceChapter.id === destChapter.id) {
    const pages = parseChapterPages(remainingSourceHtml)
    const safeIdx = Math.max(0, Math.min(destPageIndex, pages.length - 1))
    pages[safeIdx] = {
      ...pages[safeIdx],
      bodyHtml: mergeChapterBodyHtml(pages[safeIdx].bodyHtml, rebasedIncoming, placement),
    }
    const updatedHtml = serializePagesToChapterHtml(pages)
    const nextChapters = project.chapters.map((ch) =>
      ch.id === destChapter.id
        ? {
            ...ch,
            bodyHtml: updatedHtml,
            fitSinglePage: chapterHasFullSinglePageWrapper(updatedHtml),
            dirty: true,
          }
        : ch,
    )
    return {
      chapters: nextChapters,
      destChapter: nextChapters.find((c) => c.id === destChapter.id),
      destPageIndex: safeIdx,
      destPageTitle: pages[safeIdx].displayTitle,
    }
  }

  const destPages = parseChapterPages(destChapter.bodyHtml)
  const safeIdx = Math.max(0, Math.min(destPageIndex, destPages.length - 1))
  destPages[safeIdx] = {
    ...destPages[safeIdx],
    bodyHtml: mergeChapterBodyHtml(destPages[safeIdx].bodyHtml, rebasedIncoming, placement),
  }
  const updatedDestHtml = serializePagesToChapterHtml(destPages)
  const nextChapters = project.chapters.map((ch) => {
    if (ch.id === sourceChapter.id) {
      return {
        ...ch,
        bodyHtml: remainingSourceHtml,
        fitSinglePage: chapterHasFullSinglePageWrapper(remainingSourceHtml),
        dirty: true,
      }
    }
    if (ch.id === destChapter.id) {
      return {
        ...ch,
        bodyHtml: updatedDestHtml,
        fitSinglePage: chapterHasFullSinglePageWrapper(updatedDestHtml),
        dirty: true,
      }
    }
    return ch
  })
  return {
    chapters: nextChapters,
    destChapter: nextChapters.find((c) => c.id === destChapter.id),
    destPageIndex: safeIdx,
    destPageTitle: destPages[safeIdx].displayTitle,
  }
}

/* ==========================================================================
 * 2e. Internal Chapter & Page Linking (`<a href="relative.xhtml#page-id">`)
 * ========================================================================== */

export function isExternalLinkHref(href) {
  return /^(?:https?:|mailto:|tel:|javascript:|data:|blob:|ftp:)/i.test(String(href || '').trim())
}

/**
 * Builds a clean standard EPUB relative internal link href from one chapter
 * to another chapter (and optional `#page-id` fragment).
 */
export function buildInternalLinkHref(fromChapterPath, targetChapterPath, pageId = '') {
  const fromDir = getDirPath(fromChapterPath || '')
  const target = String(targetChapterPath || '').trim()
  const cleanFrag = String(pageId || '').trim().replace(/^#/, '')
  if (!target) {
    return cleanFrag ? `#${cleanFrag}` : ''
  }
  const rel = relativeHref(fromDir, target)
  return cleanFrag ? `${rel}#${cleanFrag}` : rel
}

export function parseInternalHrefParts(rawHref, currentChapterPath = '') {
  const trimmed = String(rawHref || '').trim()
  if (!trimmed || isExternalLinkHref(trimmed)) {
    return { isInternal: false, rawHref: trimmed, targetPath: '', fragment: '' }
  }
  const hashIdx = trimmed.indexOf('#')
  const pathPart = hashIdx >= 0 ? trimmed.slice(0, hashIdx) : trimmed
  const fragRaw = hashIdx >= 0 ? trimmed.slice(hashIdx + 1) : ''
  const fragment = safeDecodeURIComponent(fragRaw).trim()
  const targetPath = pathPart
    ? resolvePath(getDirPath(currentChapterPath || ''), pathPart)
    : String(currentChapterPath || '').trim()
  return {
    isInternal: true,
    rawHref: trimmed,
    targetPath,
    fragment,
  }
}

export function getLinkStyleModeFromElement(anchorEl) {
  if (!anchorEl || anchorEl.nodeType !== 1) return 'subtle'
  if (anchorEl.classList?.contains('hongakure-link-standard')) return 'standard'
  if (anchorEl.classList?.contains('hongakure-link-subtle')) return 'subtle'
  return 'subtle'
}

function htmlContainsElementId(html, targetId) {
  if (!html || !targetId) return false
  const escaped = targetId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`\\b(?:id|name)=["']${escaped}["']`, 'i').test(String(html))
}

/**
 * Ensures a target chapter's HTML actually contains the chosen `#page-id`
 * anchor (materializing `<section class="hongakure-page" id="...">` wrappers
 * when linking to a detected page inside an unwrapped chapter).
 */
export function ensureChapterHasPageAnchorHtml(bodyHtml, pageId) {
  const cleanId = String(pageId || '').trim().replace(/^#/, '')
  const raw = String(bodyHtml || '')
  if (!cleanId || htmlContainsElementId(raw, cleanId)) {
    return { bodyHtml: raw, changed: false }
  }
  const pages = parseChapterPages(raw)
  const hasTarget = pages.some((p) => p.id === cleanId)
  if (!hasTarget) {
    return { bodyHtml: raw, changed: false }
  }
  return { bodyHtml: serializePagesToChapterHtml(pages), changed: true }
}

/**
 * Resolves an `<a href="...">` inside `currentChapterPath` against all chapters
 * and pages in `project` for popover display, editing, and Jump-to-Target.
 */
export function resolveInternalLinkTarget(rawHref, currentChapterPath, project, anchorEl = null) {
  const styleMode = getLinkStyleModeFromElement(anchorEl)
  const parsed = parseInternalHrefParts(rawHref, currentChapterPath)
  if (!parsed.isInternal) {
    return {
      isInternal: false,
      rawHref: parsed.rawHref,
      targetPath: '',
      fragment: '',
      targetChapter: null,
      targetChapterIndex: -1,
      targetPage: null,
      targetPageIndex: -1,
      broken: false,
      styleMode,
    }
  }

  const chapters = Array.isArray(project?.chapters) ? project.chapters : []
  const wantedLower = parsed.targetPath.toLowerCase()
  let targetChapterIndex = chapters.findIndex(
    (ch) => String(ch?.fullPath || '').toLowerCase() === wantedLower,
  )
  if (targetChapterIndex < 0 && wantedLower) {
    const baseName = wantedLower.split('/').pop()
    const matches = chapters
      .map((ch, idx) => ({ ch, idx }))
      .filter(({ ch }) => String(ch?.fullPath || '').toLowerCase().split('/').pop() === baseName)
    if (matches.length === 1) targetChapterIndex = matches[0].idx
  }

  if (targetChapterIndex < 0) {
    return {
      isInternal: true,
      rawHref: parsed.rawHref,
      targetPath: parsed.targetPath,
      fragment: parsed.fragment,
      targetChapter: null,
      targetChapterIndex: -1,
      targetPage: null,
      targetPageIndex: -1,
      broken: true,
      styleMode,
    }
  }

  const targetChapter = chapters[targetChapterIndex]
  let targetPage = null
  let targetPageIndex = -1
  if (parsed.fragment) {
    const pages = parseChapterPages(targetChapter.bodyHtml)
    const directIdx = pages.findIndex((p) => p.id === parsed.fragment)
    if (directIdx >= 0) {
      targetPageIndex = directIdx
      targetPage = pages[directIdx]
    } else {
      const containedIdx = pages.findIndex((p) => htmlContainsElementId(p.bodyHtml, parsed.fragment))
      if (containedIdx >= 0) {
        targetPageIndex = containedIdx
        targetPage = pages[containedIdx]
      }
    }
  }

  return {
    isInternal: true,
    rawHref: parsed.rawHref,
    targetPath: parsed.targetPath,
    fragment: parsed.fragment,
    targetChapter,
    targetChapterIndex,
    targetPage,
    targetPageIndex,
    broken: false,
    styleMode,
  }
}

export function updateInternalLinkInDom(anchorEl, { href, styleMode = 'subtle' } = {}) {
  if (!anchorEl || anchorEl.nodeType !== 1 || !href) return false
  anchorEl.setAttribute('href', href)
  anchorEl.classList.remove('hongakure-link-subtle', 'hongakure-link-standard')
  anchorEl.classList.add(styleMode === 'standard' ? 'hongakure-link-standard' : 'hongakure-link-subtle')
  anchorEl.removeAttribute('data-epube-active-link')
  return true
}

export function unwrapInternalLinkInDom(anchorEl) {
  if (!anchorEl || anchorEl.nodeType !== 1 || !anchorEl.parentNode) return false
  const parent = anchorEl.parentNode
  while (anchorEl.firstChild) {
    parent.insertBefore(anchorEl.firstChild, anchorEl)
  }
  anchorEl.remove()
  return true
}

/**
 * Wraps the highlighted selection in `rootEl` inside a standard EPUB internal
 * `<a href="..." class="hongakure-link-subtle|hongakure-link-standard">` link
 * on an offscreen clone, ensuring valid XHTML (never nesting `<a>` inside `<a>`
 * or wrapping block elements inside `<a>`) and preserving all image paths.
 */
export function wrapSelectionInInternalLinkPreview(
  rootEl,
  rangeSnapshot,
  { href = '', styleMode = 'subtle', chapterPath = '', assetDataUrlMap = null } = {},
) {
  if (!href) {
    return { ok: false, error: 'Please pick a destination chapter or page first.' }
  }
  if (!rootEl || !rangeSnapshot || rangeSnapshot.collapsed) {
    return { ok: false, error: 'Highlight some text in the chapter first.' }
  }

  const clone = rootEl.cloneNode(true)
  const startNode = resolveDomNodePath(clone, rangeSnapshot.startPath)
  const endNode = resolveDomNodePath(clone, rangeSnapshot.endPath)
  if (!startNode || !endNode) {
    return { ok: false, error: 'Could not locate that text selection. Please highlight it again.' }
  }

  // Strip UI-only dividers AFTER resolving range paths
  clone.querySelectorAll('[data-epube-ui-only="true"]').forEach((el) => el.remove())

  const range = document.createRange()
  try {
    range.setStart(startNode, clampOffsetForNode(startNode, rangeSnapshot.startOffset))
    range.setEnd(endNode, clampOffsetForNode(endNode, rangeSnapshot.endOffset))
  } catch {
    return { ok: false, error: 'Could not read that text selection. Please highlight it again.' }
  }
  if (range.collapsed) {
    return { ok: false, error: 'Highlight some text in the chapter first.' }
  }

  const linkClass =
    styleMode === 'standard' ? 'hongakure-link-standard' : 'hongakure-link-subtle'

  const startEl = range.startContainer.nodeType === 1
    ? range.startContainer
    : range.startContainer.parentElement
  const endEl = range.endContainer.nodeType === 1
    ? range.endContainer
    : range.endContainer.parentElement
  const startAnchor = startEl?.closest?.('a')
  const endAnchor = endEl?.closest?.('a')

  const makeAnchor = () => {
    const a = document.createElement('a')
    a.setAttribute('href', href)
    a.className = linkClass
    return a
  }

  // If the selection is inside a single existing <a> and covers it, update that <a> directly
  if (startAnchor && startAnchor === endAnchor && clone.contains(startAnchor)) {
    const selectedClean = range.toString().replace(/\s+/g, ' ').trim()
    const anchorClean = (startAnchor.textContent || '').replace(/\s+/g, ' ').trim()
    if (!selectedClean) {
      return { ok: false, error: 'Highlight some text in the chapter first.' }
    }
    if (selectedClean === anchorClean) {
      updateInternalLinkInDom(startAnchor, { href, styleMode })
      const updatedHtml = dehydrateVisualEditorHtml(clone, { chapterPath, assetDataUrlMap })
      return { ok: true, updatedHtml, linkText: anchorClean }
    }
    // Partial highlight inside an existing <a>: replace the whole existing anchor's target cleanly
    updateInternalLinkInDom(startAnchor, { href, styleMode })
    const updatedHtml = dehydrateVisualEditorHtml(clone, { chapterPath, assetDataUrlMap })
    return { ok: true, updatedHtml, linkText: anchorClean }
  }

  const previewFrag = range.cloneContents()
  const previewText = (previewFrag.textContent || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim()
  const hasMedia = Boolean(previewFrag.querySelector('img, svg, figure'))
  if (!previewText && !hasMedia) {
    return { ok: false, error: 'Highlight some text (or an image) to turn into a link.' }
  }

  const hasBlockElements = Boolean(
    previewFrag.querySelector(
      'p, div, h1, h2, h3, h4, h5, h6, li, blockquote, section, article, figure, ul, ol, table, hr',
    ),
  )

  if (!hasBlockElements) {
    // Unwrap any outer <a> that partially overlaps either boundary so we never produce nested <a>
    if (startAnchor && clone.contains(startAnchor)) {
      range.setStartBefore(startAnchor)
    }
    if (endAnchor && clone.contains(endAnchor)) {
      range.setEndAfter(endAnchor)
    }
    const extracted = range.extractContents()
    extracted.querySelectorAll('a').forEach((nested) => unwrapInternalLinkInDom(nested))
    const a = makeAnchor()
    a.appendChild(extracted)
    range.insertNode(a)
  } else {
    // Multi-block selection: wrap leaf blocks' inner content individually for valid XHTML
    const extracted = range.extractContents()
    extracted.querySelectorAll('a').forEach((nested) => unwrapInternalLinkInDom(nested))
    const wrapBlockNode = (el) => {
      const childBlocks = [...el.children].filter((ch) =>
        BLOCK_LEVEL_TAGS.has(ch.tagName.toLowerCase()),
      )
      if (childBlocks.length > 0) {
        childBlocks.forEach(wrapBlockNode)
        return
      }
      const txt = (el.textContent || '').replace(/\u00a0/g, ' ').trim()
      if (!txt && !el.querySelector('img, svg')) return
      const a = makeAnchor()
      while (el.firstChild) a.appendChild(el.firstChild)
      el.appendChild(a)
    }
    for (const child of [...extracted.childNodes]) {
      if (child.nodeType === 1 && BLOCK_LEVEL_TAGS.has(child.tagName.toLowerCase())) {
        wrapBlockNode(child)
      } else if (isMeaningfulNode(child)) {
        const a = makeAnchor()
        child.parentNode.insertBefore(a, child)
        a.appendChild(child)
      }
    }
    range.insertNode(extracted)
  }

  const updatedHtml = dehydrateVisualEditorHtml(clone, { chapterPath, assetDataUrlMap })
  return {
    ok: true,
    updatedHtml,
    linkText: previewText || 'Link',
  }
}

function rewriteInternalLinksInSingleHtml(bodyHtml, currentChapterPath, redirectsByOldPath, idRenamesByOldPath) {
  const raw = String(bodyHtml || '')
  if (!raw || !/<a\b[^>]*\bhref=/i.test(raw)) {
    return { bodyHtml: raw, count: 0 }
  }
  let count = 0

  const computeNextHref = (rawHref) => {
    const parsed = parseInternalHrefParts(rawHref, currentChapterPath)
    if (!parsed.isInternal || !parsed.targetPath) return null
    const lowerTarget = parsed.targetPath.toLowerCase()
    const redirectedPath = redirectsByOldPath?.get(lowerTarget) || ''
    const renames = idRenamesByOldPath?.get(lowerTarget) || null
    const nextFragment =
      parsed.fragment && renames?.has(parsed.fragment) ? renames.get(parsed.fragment) : parsed.fragment
    const fragmentChanged = nextFragment !== parsed.fragment
    if (!redirectedPath && !fragmentChanged) return null

    const finalTargetPath = redirectedPath || parsed.targetPath
    const nextHref = buildInternalLinkHref(currentChapterPath, finalTargetPath, nextFragment)
    return nextHref && nextHref !== parsed.rawHref ? nextHref : null
  }

  if (typeof DOMParser !== 'undefined') {
    try {
      const parser = new DOMParser()
      const doc = parser.parseFromString(`<!DOCTYPE html><html><body>${raw}</body></html>`, 'text/html')
      doc.body.querySelectorAll('a[href]').forEach((a) => {
        const curHref = a.getAttribute('href') || ''
        const nextHref = computeNextHref(curHref)
        if (nextHref) {
          a.setAttribute('href', nextHref)
          count += 1
        }
      })
      return { bodyHtml: count > 0 ? doc.body.innerHTML : raw, count }
    } catch {
      /* Fall back to regex replacement below. */
    }
  }

  const replaced = raw.replace(
    /(<a\b[^>]*?\bhref=)(["'])([^"']+)\2/gi,
    (full, pre, quote, curHref) => {
      const nextHref = computeNextHref(curHref)
      if (!nextHref) return full
      count += 1
      return `${pre}${quote}${escapeXml(nextHref)}${quote}`
    },
  )
  return { bodyHtml: count > 0 ? replaced : raw, count }
}

/**
 * Rewrites internal `<a href="...">` links across ALL chapters whenever
 * chapters are merged or moved, updating old chapter filenames and any
 * deduplicated `#id` fragments so links never break.
 */
export function rewriteInternalLinksForRedirects(
  chapters,
  redirectsByOldPath,
  idRenamesByOldPath = null,
) {
  if (!Array.isArray(chapters) || (!redirectsByOldPath?.size && !idRenamesByOldPath?.size)) {
    return { chapters: chapters || [], rewrittenLinksCount: 0 }
  }
  let rewrittenLinksCount = 0
  const nextChapters = chapters.map((ch) => {
    const res = rewriteInternalLinksInSingleHtml(
      ch?.bodyHtml || '',
      ch?.fullPath || '',
      redirectsByOldPath,
      idRenamesByOldPath,
    )
    if (res.count === 0) return ch
    rewrittenLinksCount += res.count
    return {
      ...ch,
      bodyHtml: res.bodyHtml,
      rawXhtml: '',
      dirty: true,
    }
  })
  return { chapters: nextChapters, rewrittenLinksCount }
}

/* ==========================================================================
 * 2c. Visual Block Reordering, Image Layout & Single-Page Lock Helpers
 * ========================================================================== */

export function chapterHasFullSinglePageWrapper(bodyHtml) {
  const raw = String(bodyHtml || '').trim()
  if (!raw || !raw.includes('hongakure-single-page')) return false
  if (typeof DOMParser === 'undefined') {
    return /^<div\b[^>]*\bclass=["'][^"']*\bhongakure-single-page\b[^"']*["'][^>]*>[\s\S]*<\/div>$/i.test(
      raw,
    )
  }
  try {
    const parser = new DOMParser()
    const doc = parser.parseFromString(`<!DOCTYPE html><html><body>${raw}</body></html>`, 'text/html')
    const meaningful = [...doc.body.childNodes].filter((n) => {
      if (n.nodeType === 3) return (n.nodeValue || '').trim().length > 0
      return n.nodeType === 1
    })
    return (
      meaningful.length === 1 &&
      meaningful[0].nodeType === 1 &&
      meaningful[0].classList.contains('hongakure-single-page')
    )
  } catch {
    return false
  }
}

/**
 * Wraps or unwraps an entire chapter's body inside `.hongakure-single-page`
 * for Chapter-Level "Fit to 1 Page" mode.
 */
export function toggleChapterSinglePageHtml(bodyHtml, enable) {
  const raw = String(bodyHtml || '').trim()
  if (typeof DOMParser === 'undefined') {
    if (enable) {
      if (chapterHasFullSinglePageWrapper(raw)) return raw
      return `<div class="hongakure-single-page" data-hongakure-single-page="chapter">\n${raw}\n</div>`
    }
    return raw.replace(
      /^<div\b[^>]*\bclass=["'][^"']*\bhongakure-single-page\b[^"']*["'][^>]*>([\s\S]*)<\/div>$/i,
      '$1',
    ).trim()
  }
  try {
    const parser = new DOMParser()
    const doc = parser.parseFromString(`<!DOCTYPE html><html><body>${raw}</body></html>`, 'text/html')
    const meaningful = [...doc.body.childNodes].filter((n) => {
      if (n.nodeType === 3) return (n.nodeValue || '').trim().length > 0
      return n.nodeType === 1
    })

    if (enable) {
      if (
        meaningful.length === 1 &&
        meaningful[0].nodeType === 1 &&
        meaningful[0].classList.contains('hongakure-single-page')
      ) {
        meaningful[0].setAttribute('data-hongakure-single-page', 'chapter')
        return doc.body.innerHTML
      }
      const wrapper = doc.createElement('div')
      wrapper.className = 'hongakure-single-page'
      wrapper.setAttribute('data-hongakure-single-page', 'chapter')
      while (doc.body.firstChild) {
        wrapper.appendChild(doc.body.firstChild)
      }
      doc.body.appendChild(wrapper)
      return doc.body.innerHTML
    }

    // Disable: unwrap top-level .hongakure-single-page container(s)
    let changed = false
    for (const node of meaningful) {
      if (node.nodeType === 1 && node.classList.contains('hongakure-single-page')) {
        while (node.firstChild) {
          doc.body.insertBefore(node.firstChild, node)
        }
        node.remove()
        changed = true
      }
    }
    return changed ? doc.body.innerHTML : raw
  } catch {
    return raw
  }
}

/**
 * Wraps the user's selected images + text inside `<div class="hongakure-single-page">`
 * with forced page breaks before and after it (Selection-Level "Lock Selection to 1 Page").
 */
export function wrapSelectionInSinglePagePreview(
  rootEl,
  rangeSnapshot,
  { chapterPath = '', assetDataUrlMap = null } = {},
) {
  if (!rootEl || !rangeSnapshot || rangeSnapshot.collapsed) {
    return { ok: false, error: 'Highlight text and/or images first to lock them to 1 page.' }
  }
  const clone = rootEl.cloneNode(true)
  const startNode = resolveDomNodePath(clone, rangeSnapshot.startPath)
  const endNode = resolveDomNodePath(clone, rangeSnapshot.endPath)
  if (!startNode || !endNode) {
    return { ok: false, error: 'Could not locate that selection. Please highlight it again.' }
  }

  const startEl = startNode.nodeType === 1 ? startNode : startNode.parentElement
  const endEl = endNode.nodeType === 1 ? endNode : endNode.parentElement
  const existingStartBox = startEl?.closest?.('.hongakure-single-page')
  const existingEndBox = endEl?.closest?.('.hongakure-single-page')
  if (
    (existingStartBox && clone.contains(existingStartBox)) ||
    (existingEndBox && clone.contains(existingEndBox))
  ) {
    return {
      ok: false,
      error: 'This selection is already inside a 1-Page Lock box. Click inside it to reorder or unlock.',
    }
  }

  const range = document.createRange()
  try {
    range.setStart(startNode, clampOffsetForNode(startNode, rangeSnapshot.startOffset))
    range.setEnd(endNode, clampOffsetForNode(endNode, rangeSnapshot.endOffset))
  } catch {
    return { ok: false, error: 'Could not read that selection range. Please highlight it again.' }
  }
  if (range.collapsed) {
    return { ok: false, error: 'Highlight text and/or images first to lock them to 1 page.' }
  }

  normalizeRangeForExtraction(clone, range)
  const extractedFrag = range.extractContents()
  cleanEmptyShells(extractedFrag)
  ensureBlockWrapperIfInlineOnly(extractedFrag)

  const stats = describeDomContent(extractedFrag)
  if (!stats.hasContent) {
    return { ok: false, error: 'The selection is empty. Highlight text or images first.' }
  }

  const box = document.createElement('div')
  box.className = 'hongakure-single-page'
  box.setAttribute('data-hongakure-single-page', 'section')
  box.appendChild(extractedFrag)

  // Avoid nesting a <div> inside a <p>/<h1>-<h6>/<blockquote> by inserting cleanly at block level
  const inlineParent = range.startContainer.nodeType === 1
    ? range.startContainer
    : range.startContainer.parentElement
  const blockingAncestor = inlineParent?.closest?.('p, h1, h2, h3, h4, h5, h6, blockquote, li')

  if (blockingAncestor && clone.contains(blockingAncestor) && blockingAncestor !== clone) {
    // Split the blocking ancestor at range.startContainer/startOffset so the single-page box sits cleanly between
    const afterRange = document.createRange()
    afterRange.setStart(range.startContainer, range.startOffset)
    afterRange.setEndAfter(blockingAncestor)
    const trailingFrag = afterRange.extractContents()
    cleanEmptyShells(trailingFrag)
    blockingAncestor.parentNode.insertBefore(box, blockingAncestor.nextSibling)
    if (trailingFrag.childNodes.length > 0) {
      box.parentNode.insertBefore(trailingFrag, box.nextSibling)
    }
  } else {
    range.insertNode(box)
  }

  cleanEmptyShells(clone)
  const updatedHtml = dehydrateVisualEditorHtml(clone, { chapterPath, assetDataUrlMap })
  return { ok: true, updatedHtml, stats }
}

const MOVABLE_BLOCK_TAGS = new Set([
  'p',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'figure',
  'blockquote',
  'ul',
  'ol',
  'table',
  'pre',
  'hr',
])

function isLeafOrMediaContainerDiv(el) {
  if (!el || el.nodeType !== 1) return false
  const tag = el.tagName.toLowerCase()
  if (tag !== 'div' && tag !== 'section' && tag !== 'article') return false
  if (el.getAttribute('data-epube-ui-only') === 'true') return false
  if (el.classList.contains('hongakure-page-break')) return true
  if (el.classList.contains('hongakure-page') || el.classList.contains('hongakure-single-page')) return false
  // Treat a div as a single movable block if it has no nested block elements, or is an image-only wrapper
  const childBlocks = el.querySelectorAll('p, h1, h2, h3, h4, h5, h6, figure, blockquote, ul, ol, table, pre, div, section, article')
  if (childBlocks.length === 0) return true
  const hasText = (el.textContent || '').replace(/\u00a0/g, ' ').trim().length > 0
  const mediaCount = el.querySelectorAll('img, svg').length
  return !hasText && mediaCount === 1
}

export function findActiveEditableBlock(target, rootEl) {
  if (!target || !rootEl) return null
  let cur = target.nodeType === 1 ? target : target.parentElement
  if (!cur || !rootEl.contains(cur) || cur === rootEl) return null
  if (cur.closest('[data-epube-ui-only="true"]')) return null

  // Direct page-break bar
  const pb = cur.closest('.hongakure-page-break')
  if (pb && rootEl.contains(pb)) return pb

  // Figure always acts as a single cohesive block (image + caption)
  const fig = cur.closest('figure')
  if (fig && rootEl.contains(fig)) return fig

  // If clicking directly on an image or SVG, prefer an image-only <p>/<div> wrapper so no empty <p> is left behind
  const directMedia = cur.closest('svg, img')
  if (directMedia && rootEl.contains(directMedia)) {
    const parentBlock = directMedia.parentElement
    if (
      parentBlock &&
      parentBlock !== rootEl &&
      !parentBlock.classList.contains('hongakure-page') &&
      !parentBlock.classList.contains('hongakure-single-page')
    ) {
      const pTag = parentBlock.tagName.toLowerCase()
      const parentText = (parentBlock.textContent || '').replace(/\u00a0/g, ' ').trim()
      const siblingMedia = parentBlock.querySelectorAll('img, svg').length
      if ((pTag === 'p' || pTag === 'div' || pTag === 'span') && !parentText && siblingMedia === 1) {
        if (pTag === 'span' && parentBlock.parentElement && parentBlock.parentElement !== rootEl) {
          const gp = parentBlock.parentElement
          if (
            (gp.tagName.toLowerCase() === 'p' || gp.tagName.toLowerCase() === 'div') &&
            !(gp.textContent || '').trim() &&
            gp.querySelectorAll('img, svg').length === 1
          ) {
            return gp
          }
        }
        return parentBlock
      }
    }
    return directMedia
  }

  // Walk upward to the nearest clean movable block
  while (cur && cur !== rootEl) {
    const tag = cur.tagName?.toLowerCase() || ''
    if (MOVABLE_BLOCK_TAGS.has(tag)) return cur
    if (isLeafOrMediaContainerDiv(cur)) return cur
    if (cur.classList?.contains('hongakure-single-page')) return cur
    cur = cur.parentElement
  }
  return null
}

export function getBlockMediaElement(blockEl) {
  if (!blockEl || blockEl.nodeType !== 1) return null
  const tag = blockEl.tagName.toLowerCase()
  if (tag === 'img' || tag === 'svg') return blockEl
  if (blockEl.classList.contains('hongakure-single-page')) return null
  return blockEl.querySelector('img, svg')
}

export function getBlockLayoutMeta(blockEl, rootEl) {
  if (!blockEl || !rootEl || !rootEl.contains(blockEl)) return null
  const tag = blockEl.tagName.toLowerCase()
  const isPageBreak = blockEl.classList.contains('hongakure-page-break')
  const isSinglePageBox = blockEl.classList.contains('hongakure-single-page')
  const parentSinglePage = !isSinglePageBox ? blockEl.closest('.hongakure-single-page') : blockEl
  const singlePageEl = parentSinglePage && rootEl.contains(parentSinglePage) ? parentSinglePage : null
  const mediaEl = !isPageBreak && !isSinglePageBox ? getBlockMediaElement(blockEl) : null
  const isImageBlock = Boolean(mediaEl)

  let label = 'Block'
  if (isPageBreak) label = 'Page Break'
  else if (isSinglePageBox) label = '1-Page Box'
  else if (isImageBlock) label = tag === 'figure' ? 'Figure' : mediaEl.tagName.toLowerCase() === 'svg' ? 'SVG Image' : 'Image'
  else if (/^h[1-6]$/.test(tag)) label = tag.toUpperCase()
  else if (tag === 'p') label = 'Paragraph'
  else if (tag === 'blockquote') label = 'Quote'
  else if (tag === 'ul' || tag === 'ol') label = 'List'

  // Detect current alignment
  let align = 'center'
  if (
    blockEl.classList.contains('hongakure-align-left') ||
    mediaEl?.classList?.contains('hongakure-align-left') ||
    blockEl.style?.textAlign === 'left'
  ) {
    align = 'left'
  } else if (
    blockEl.classList.contains('hongakure-align-right') ||
    mediaEl?.classList?.contains('hongakure-align-right') ||
    blockEl.style?.textAlign === 'right'
  ) {
    align = 'right'
  } else if (
    blockEl.classList.contains('hongakure-align-center') ||
    mediaEl?.classList?.contains('hongakure-align-center') ||
    blockEl.style?.textAlign === 'center'
  ) {
    align = 'center'
  } else if (!isImageBlock) {
    align = 'left'
  }

  // Detect current max-height %
  let maxHeightPct = 55
  if (mediaEl) {
    const attrH = Number(mediaEl.getAttribute('data-hongakure-max-h'))
    if (Number.isFinite(attrH) && attrH >= 15 && attrH <= 100) {
      maxHeightPct = Math.round(attrH)
    } else if (mediaEl.classList.contains('hongakure-img-fullpage')) {
      maxHeightPct = 92
    } else {
      const mhMatch = String(mediaEl.style?.maxHeight || '').match(/^(\d+(?:\.\d+)?)\s*(?:vh|%)$/i)
      if (mhMatch) {
        maxHeightPct = Math.min(100, Math.max(15, Math.round(Number(mhMatch[1]))))
      }
    }
  }

  const parent = blockEl.parentElement
  const parentIsLockedContainer =
    parent?.classList?.contains('hongakure-page') ||
    parent?.classList?.contains('hongakure-single-page')
  const prevReal = (() => {
    let p = blockEl.previousElementSibling
    while (p && p.getAttribute('data-epube-ui-only') === 'true') p = p.previousElementSibling
    return p
  })()
  const nextReal = (() => {
    let n = blockEl.nextElementSibling
    while (n && n.getAttribute('data-epube-ui-only') === 'true') n = n.nextElementSibling
    return n
  })()
  const canStepOutUp =
    parent && parent !== rootEl && !parentIsLockedContainer && Boolean(parent.parentElement)
  const canStepOutDown =
    parent && parent !== rootEl && !parentIsLockedContainer && Boolean(parent.nextElementSibling)

  const canMoveUp = Boolean(prevReal || canStepOutUp)
  const canMoveDown = Boolean(nextReal || canStepOutDown)

  return {
    label,
    isImageBlock,
    isPageBreak,
    isSinglePageBox,
    insideSinglePage: Boolean(singlePageEl),
    singlePageEl,
    canMoveUp,
    canMoveDown,
    align,
    maxHeightPct,
  }
}

export function moveBlockInDom(blockEl, rootEl, direction) {
  if (!blockEl || !rootEl || !rootEl.contains(blockEl) || blockEl === rootEl) return false
  const parent = blockEl.parentElement
  if (!parent) return false
  const parentIsLocked =
    parent.classList.contains('hongakure-page') || parent.classList.contains('hongakure-single-page')

  if (direction === 'up') {
    let prev = blockEl.previousElementSibling
    while (prev && prev.getAttribute('data-epube-ui-only') === 'true') {
      prev = prev.previousElementSibling
    }
    if (prev) {
      parent.insertBefore(blockEl, prev)
      return true
    }
    if (parent !== rootEl && !parentIsLocked && parent.parentElement) {
      parent.parentElement.insertBefore(blockEl, parent)
      return true
    }
    return false
  }

  if (direction === 'down') {
    let next = blockEl.nextElementSibling
    while (next && next.getAttribute('data-epube-ui-only') === 'true') {
      next = next.nextElementSibling
    }
    if (next) {
      parent.insertBefore(next, blockEl)
      return true
    }
    if (parent !== rootEl && !parentIsLocked && parent.parentElement && parent.nextElementSibling) {
      parent.parentElement.insertBefore(blockEl, parent.nextElementSibling)
      return true
    }
    return false
  }

  return false
}

export function moveBlockRelativeToTarget(sourceEl, targetEl, rootEl, position = 'before') {
  if (
    !sourceEl ||
    !targetEl ||
    !rootEl ||
    sourceEl === targetEl ||
    !rootEl.contains(sourceEl) ||
    !rootEl.contains(targetEl) ||
    sourceEl.contains(targetEl)
  ) {
    return false
  }
  const targetParent = targetEl.parentElement
  if (!targetParent) return false
  if (position === 'after') {
    targetParent.insertBefore(sourceEl, targetEl.nextSibling)
  } else {
    targetParent.insertBefore(sourceEl, targetEl)
  }
  return true
}

export function applyBlockAlignment(blockEl, align) {
  if (!blockEl || blockEl.nodeType !== 1) return
  const classes = ['hongakure-align-left', 'hongakure-align-center', 'hongakure-align-right']
  blockEl.classList.remove(...classes)
  const cls =
    align === 'left'
      ? 'hongakure-align-left'
      : align === 'right'
        ? 'hongakure-align-right'
        : 'hongakure-align-center'
  blockEl.classList.add(cls)

  const mediaEl = getBlockMediaElement(blockEl)
  if (mediaEl && mediaEl !== blockEl) {
    mediaEl.classList.remove(...classes)
    mediaEl.classList.add(cls)
  }
}

export function applyBlockImageMaxHeight(blockEl, pct, isFullPagePreset = false) {
  const mediaEl = getBlockMediaElement(blockEl)
  if (!mediaEl) return
  const clamped = Math.min(100, Math.max(15, Math.round(Number(pct) || 55)))
  mediaEl.setAttribute('data-hongakure-max-h', String(clamped))
  mediaEl.style.maxHeight = `${clamped}vh`
  mediaEl.style.maxWidth = '100%'
  mediaEl.style.width = 'auto'
  mediaEl.style.height = 'auto'
  mediaEl.style.objectFit = 'contain'
  if (isFullPagePreset || clamped >= 90) {
    mediaEl.classList.add('hongakure-img-fullpage')
  } else {
    mediaEl.classList.remove('hongakure-img-fullpage')
  }
}

export function insertPageBreakAroundBlock(blockEl, where = 'after') {
  if (!blockEl || !blockEl.parentElement) return null
  const div = blockEl.ownerDocument.createElement('div')
  div.className = 'hongakure-page-break'
  div.setAttribute('aria-hidden', 'true')
  if (where === 'before') {
    blockEl.parentElement.insertBefore(div, blockEl)
  } else {
    blockEl.parentElement.insertBefore(div, blockEl.nextSibling)
  }
  return div
}

export function unwrapSinglePageElement(singlePageEl) {
  if (!singlePageEl || !singlePageEl.parentElement) return false
  const parent = singlePageEl.parentElement
  while (singlePageEl.firstChild) {
    parent.insertBefore(singlePageEl.firstChild, singlePageEl)
  }
  singlePageEl.remove()
  return true
}

/* ==========================================================================
 * 3. Rebuild valid EPUB archive (uncompressed mimetype first + OPF + TOC)
 * ========================================================================== */

function detectElementAlignment(el) {
  if (!el || el.nodeType !== 1) return ''
  const check = (node) => {
    if (!node || node.nodeType !== 1) return ''
    if (node.classList?.contains('hongakure-align-left')) return 'left'
    if (node.classList?.contains('hongakure-align-right')) return 'right'
    if (node.classList?.contains('hongakure-align-center')) return 'center'
    const ta = (node.style?.textAlign || '').toLowerCase()
    if (ta === 'left' || ta === 'right' || ta === 'center') return ta
    return ''
  }
  return check(el) || check(el.parentElement)
}

function detectImageMaxHeightPct(imgEl) {
  if (!imgEl || imgEl.nodeType !== 1) return 0
  const attr = Number(imgEl.getAttribute('data-hongakure-max-h'))
  if (Number.isFinite(attr) && attr >= 15 && attr <= 100) return Math.round(attr)
  const mhMatch = String(imgEl.style?.maxHeight || '').match(/^(\d+(?:\.\d+)?)\s*(?:vh|%)$/i)
  if (mhMatch) return Math.min(100, Math.max(15, Math.round(Number(mhMatch[1]))))
  return 0
}

function collectReferencedFragmentsInChapters(chapters) {
  const refs = new Set()
  for (const ch of chapters || []) {
    const html = String(ch?.bodyHtml || '')
    for (const m of html.matchAll(/\bhref=["'][^"']*#([^"'#]+)["']/gi)) {
      const frag = safeDecodeURIComponent(m[1]).trim()
      if (frag) refs.add(frag)
    }
  }
  return refs
}

function buildRichTextBlockFromElement(node, tag, chapterPath, chapterIndexByPath, referencedFragments) {
  const anchorIds = []
  const seenIds = new Set()
  const addId = (idVal) => {
    const clean = String(idVal || '').trim()
    if (!clean || seenIds.has(clean)) return
    if (!referencedFragments || referencedFragments.has(clean)) {
      seenIds.add(clean)
      anchorIds.push(clean)
    }
  }
  addId(node.getAttribute?.('id'))
  node.querySelectorAll?.('[id], a[name]').forEach((el) => {
    addId(el.getAttribute('id') || el.getAttribute('name'))
  })

  const rawSegments = []
  let hasInternalLink = false

  const pushText = (str) => {
    const normalized = String(str || '').replace(/\s+/g, ' ')
    if (!normalized) return
    if (rawSegments.length > 0 && typeof rawSegments[rawSegments.length - 1] === 'string') {
      rawSegments[rawSegments.length - 1] += normalized
    } else {
      rawSegments.push(normalized)
    }
  }

  const walkInline = (el) => {
    if (!el) return
    if (el.nodeType === 3) {
      pushText(el.nodeValue)
      return
    }
    if (el.nodeType !== 1) return
    const t = el.tagName.toLowerCase()
    if (t === 'img' || t === 'image' || t === 'svg' || t === 'script' || t === 'style') return
    if (t === 'br') {
      pushText(' ')
      return
    }
    if (t === 'a' && el.hasAttribute('href')) {
      const rawHref = (el.getAttribute('href') || '').trim()
      const linkText = (el.textContent || '').replace(/\s+/g, ' ').trim()
      if (!linkText) return
      const parsed = parseInternalHrefParts(rawHref, chapterPath)
      if (parsed.isInternal && (parsed.targetPath || parsed.fragment)) {
        hasInternalLink = true
        const lowerPath = parsed.targetPath.toLowerCase()
        const resolvedIdx =
          chapterIndexByPath && lowerPath && chapterIndexByPath.has(lowerPath)
            ? chapterIndexByPath.get(lowerPath)
            : -1
        const styleMode = getLinkStyleModeFromElement(el)
        rawSegments.push({
          type: 'link',
          text: linkText,
          href: rawHref,
          targetPath: parsed.targetPath,
          targetChapterIndex: resolvedIdx,
          fragment: parsed.fragment,
          styleMode,
        })
        return
      }
      pushText(linkText)
      return
    }
    for (const child of el.childNodes || []) walkInline(child)
  }

  for (const child of node.childNodes || []) walkInline(child)

  // Trim outer whitespace on leading/trailing string segments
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

  if (!fullText) return { text: '', richBlock: null, anchorIds }
  if (!hasInternalLink) return { text: fullText, richBlock: null, anchorIds }

  const align = detectElementAlignment(node)
  const richBlock = {
    type: 'rich-text',
    tag,
    text: fullText,
    segments: rawSegments,
  }
  if (anchorIds.length > 0) richBlock.anchorIds = anchorIds
  if (align) richBlock.align = align
  return { text: fullText, richBlock, anchorIds }
}

function chapterHtmlToLibraryParagraphs(
  bodyHtml,
  chapterPath,
  assetDataUrlMap,
  chapterIndexByPath = null,
  referencedFragments = null,
) {
  if (typeof DOMParser === 'undefined') {
    const raw = String(bodyHtml || '')
    const linkRe = /<a\b([^>]*)\bhref=["']([^"']+)["']([^>]*)>([\s\S]*?)<\/a>/gi
    const segments = []
    let lastIdx = 0
    let hasInternal = false
    for (const m of raw.matchAll(linkRe)) {
      const preText = raw.slice(lastIdx, m.index).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
      if (preText.trim()) segments.push(preText)
      const attrs = `${m[1] || ''} ${m[3] || ''}`
      const rawHref = (m[2] || '').trim()
      const linkText = (m[4] || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
      const parsed = parseInternalHrefParts(rawHref, chapterPath)
      if (linkText && parsed.isInternal) {
        hasInternal = true
        const lowerPath = parsed.targetPath.toLowerCase()
        segments.push({
          type: 'link',
          text: linkText,
          href: rawHref,
          targetPath: parsed.targetPath,
          targetChapterIndex: chapterIndexByPath?.has(lowerPath)
            ? chapterIndexByPath.get(lowerPath)
            : -1,
          fragment: parsed.fragment,
          styleMode: /\bhongakure-link-standard\b/i.test(attrs) ? 'standard' : 'subtle',
        })
      } else if (linkText) {
        segments.push(linkText)
      }
      lastIdx = m.index + m[0].length
    }
    const tailText = raw.slice(lastIdx).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
    if (tailText.trim()) segments.push(tailText)
    if (hasInternal && segments.length > 0) {
      const fullText = segments
        .map((s) => (typeof s === 'string' ? s : s.text))
        .join('')
        .replace(/\s+/g, ' ')
        .trim()
      return [{ type: 'rich-text', tag: 'p', text: fullText, segments }]
    }
    const plain = raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
    return plain ? [plain] : []
  }
  const parser = new DOMParser()
  const doc = parser.parseFromString(`<!DOCTYPE html><html><body>${bodyHtml || ''}</body></html>`, 'text/html')
  const chapDir = chapterPath && chapterPath.includes('/')
    ? chapterPath.slice(0, chapterPath.lastIndexOf('/'))
    : ''

  let pageSectionCount = 0

  const collectInto = (rootNode, outList, insideSinglePage = false) => {
    const walk = (node) => {
      if (!node) return
      if (node.nodeType === 1) {
        const tag = node.tagName.toLowerCase()

        if (!insideSinglePage && node.classList?.contains('hongakure-page')) {
          const pId = node.getAttribute('id') || ''
          const pTitle = (node.getAttribute('data-page-title') || '').trim()
          const isSinglePage = node.classList.contains('hongakure-single-page')

          if (isSinglePage) {
            const items = []
            for (const child of node.childNodes || []) {
              collectInto(child, items, true)
            }
            if (items.length > 0) {
              const block = {
                type: 'single-page',
                scope:
                  node.getAttribute('data-hongakure-single-page') === 'chapter'
                    ? 'chapter'
                    : 'page',
                items,
              }
              if (pId) block.pageId = pId
              if (pTitle) block.pageTitle = pTitle
              outList.push(block)
            }
            pageSectionCount += 1
            return
          }

          if (pageSectionCount > 0) {
            const pb = { type: 'page-break' }
            if (pId) pb.pageId = pId
            if (pTitle) pb.pageTitle = pTitle
            outList.push(pb)
          }
          pageSectionCount += 1
          for (const child of node.childNodes || []) walk(child)
          return
        }

        if (node.classList?.contains('hongakure-page-break') || tag === 'hr') {
          if (!insideSinglePage) outList.push({ type: 'page-break' })
          return
        }

        if (!insideSinglePage && node.classList?.contains('hongakure-single-page')) {
          const items = []
          for (const child of node.childNodes || []) {
            collectInto(child, items, true)
          }
          if (items.length > 0) {
            const pId = node.getAttribute('id') || ''
            const spBlock = {
              type: 'single-page',
              scope:
                node.getAttribute('data-hongakure-single-page') === 'chapter'
                  ? 'chapter'
                  : 'section',
              items,
            }
            if (pId) spBlock.pageId = pId
            outList.push(spBlock)
          }
          return
        }

        if (tag === 'img' || tag === 'image') {
          const src =
            tag === 'img'
              ? node.getAttribute('data-epub-src') || node.getAttribute('src') || ''
              : node.getAttribute('data-epub-href') || getSvgImageHrefInfo(node).value || ''
          if (src) {
            const resolved = src.startsWith('data:image/')
              ? src
              : assetDataUrlMap.get(resolvePath(chapDir, src)) ||
                assetDataUrlMap.get(resolvePath(chapDir, src).toLowerCase()) ||
                ''
            if (resolved) {
              const align = detectElementAlignment(node)
              const maxHeightPct = detectImageMaxHeightPct(node)
              const isFullPage =
                node.classList?.contains('hongakure-img-fullpage') || maxHeightPct >= 90
              const imgBlock = {
                type: 'image',
                src: resolved,
                alt: node.getAttribute('alt') || '',
              }
              if (align) imgBlock.align = align
              if (maxHeightPct) imgBlock.maxHeightPct = maxHeightPct
              if (isFullPage) imgBlock.isFullPage = true
              outList.push(imgBlock)
            }
          }
          return
        }

        if (['h1', 'h2', 'h3', 'h4'].includes(tag)) {
          node.querySelectorAll('img, image').forEach((im) => walk(im))
          const { text: txt, richBlock, anchorIds } = buildRichTextBlockFromElement(
            node,
            tag,
            chapterPath,
            chapterIndexByPath,
            referencedFragments,
          )
          if (richBlock) {
            outList.push(richBlock)
          } else if (txt) {
            for (const aid of anchorIds) outList.push({ type: 'anchor', id: aid })
            if (insideSinglePage) {
              outList.push({ type: 'heading', level: Number(tag[1]) || 2, text: txt })
            } else {
              outList.push(txt)
            }
          }
          return
        }

        if (['p', 'blockquote', 'li', 'pre'].includes(tag)) {
          node.querySelectorAll('img, image').forEach((im) => walk(im))
          const { text: txt, richBlock, anchorIds } = buildRichTextBlockFromElement(
            node,
            tag,
            chapterPath,
            chapterIndexByPath,
            referencedFragments,
          )
          if (richBlock) {
            outList.push(richBlock)
          } else if (txt) {
            for (const aid of anchorIds) outList.push({ type: 'anchor', id: aid })
            outList.push(txt)
          }
          return
        }

        if (tag === 'div' || tag === 'section' || tag === 'article' || tag === 'figure') {
          const hasBlock = Boolean(
            node.querySelector('p, h1, h2, h3, h4, blockquote, li, pre, div, section, article, figure, img, image, svg'),
          )
          if (!hasBlock) {
            const { text: txt, richBlock, anchorIds } = buildRichTextBlockFromElement(
              node,
              'p',
              chapterPath,
              chapterIndexByPath,
              referencedFragments,
            )
            if (richBlock) {
              outList.push(richBlock)
            } else if (txt) {
              for (const aid of anchorIds) outList.push({ type: 'anchor', id: aid })
              outList.push(txt)
            }
            return
          }
          const containerId = (node.getAttribute('id') || '').trim()
          if (containerId && referencedFragments?.has(containerId)) {
            outList.push({ type: 'anchor', id: containerId })
          }
        }
      }
      for (const child of node.childNodes || []) walk(child)
    }

    walk(rootNode)
  }

  const paragraphs = []
  collectInto(doc.body, paragraphs, false)
  return paragraphs.length > 0 ? paragraphs : ['(Empty chapter)']
}

export async function rebuildEditedEpub(project, onProgress) {
  if (!project || !Array.isArray(project.chapters) || project.chapters.length === 0) {
    throw new Error('Add at least one chapter before saving the EPUB.')
  }

  const opfDir = typeof project.opfDir === 'string' ? project.opfDir : 'OEBPS'
  const joinOpf = (rel) => (opfDir ? `${opfDir}/${rel}` : rel)
  const opfPath = joinOpf('content.opf')
  const navPath = joinOpf('nav.xhtml')
  const ncxPath = joinOpf('toc.ncx')

  const finalTitle = (project.title || '').trim() || 'Untitled EPUB'
  const finalAuthor = (project.author || '').trim() || 'Unknown Author'
  const finalLang = (project.language || '').trim() || 'en'
  const finalDesc = (project.description || '').trim()
  const finalId = project.identifier || `urn:uuid:${uid('epub')}`

  onProgress?.({ percent: 12, label: 'Initializing EPUB archive (uncompressed mimetype first)…' })
  await yieldFrame()

  const zip = new JSZip()
  // 1. Strictly uncompressed mimetype as the VERY FIRST entry in the archive
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' })

  // 2. META-INF/container.xml
  zip.file(
    'META-INF/container.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="${escapeXml(opfPath)}" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`,
  )

  const manifestItems = [
    `<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>`,
    `<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>`,
  ]
  const usedPaths = new Set(['mimetype', 'meta-inf/container.xml', opfPath.toLowerCase(), navPath.toLowerCase(), ncxPath.toLowerCase()])

  // 3. Handle cover image (preserve original or embed newly uploaded cover)
  let coverManifestId = ''
  let activeCoverPath = project.coverFullPath || ''

  if (project.coverChanged && project.coverImage) {
    const parsedCover = dataUrlToBytes(project.coverImage)
    if (parsedCover) {
      const ext = parsedCover.mime.includes('png')
        ? 'png'
        : parsedCover.mime.includes('webp')
          ? 'webp'
          : 'jpg'
      activeCoverPath = joinOpf(`images/cover-edited.${ext}`)
      zip.file(activeCoverPath, parsedCover.bytes)
      usedPaths.add(activeCoverPath.toLowerCase())
      coverManifestId = 'cover-image'
      const href = relativeHref(opfDir, activeCoverPath)
      manifestItems.push(
        `<item id="${coverManifestId}" href="${escapeXml(href)}" media-type="${escapeXml(parsedCover.mime)}" properties="cover-image"/>`,
      )
    }
  } else if (project.coverImage && activeCoverPath && project.extraFiles?.has(activeCoverPath)) {
    const entry = project.extraFiles.get(activeCoverPath)
    zip.file(activeCoverPath, entry.bytes)
    usedPaths.add(activeCoverPath.toLowerCase())
    coverManifestId = 'cover-image'
    const href = relativeHref(opfDir, activeCoverPath)
    manifestItems.push(
      `<item id="${coverManifestId}" href="${escapeXml(href)}" media-type="${escapeXml(entry.mime)}" properties="cover-image"/>`,
    )
  }

  // 4. Copy all preserved extra resources (stylesheets, images, fonts)
  onProgress?.({ percent: 28, label: 'Packing preserved stylesheets, images, and fonts…' })
  await yieldFrame()

  const needsLayoutCss = project.chapters.some(
    (ch) =>
      Boolean(ch?.fitSinglePage) ||
      /hongakure-(?:page|single-page|page-break|align-|img-fullpage|link-)/i.test(String(ch?.bodyHtml || '')),
  )
  const layoutCssPath = joinOpf(HONGAKURE_LAYOUT_CSS_NAME)

  let assetIdx = 0
  for (const [fullPath, info] of (project.extraFiles || new Map()).entries()) {
    const lower = fullPath.toLowerCase()
    if (usedPaths.has(lower)) continue
    // Replace any older injected Hongakure layout stylesheet with the latest version below
    if (needsLayoutCss && lower === layoutCssPath.toLowerCase()) continue
    // If cover was replaced, skip old unreferenced cover file if we wrote a replacement
    if (project.coverChanged && project.coverFullPath && lower === project.coverFullPath.toLowerCase()) {
      continue
    }
    usedPaths.add(lower)
    zip.file(fullPath, info.bytes)
    if (!lower.startsWith('meta-inf/')) {
      assetIdx += 1
      const href = relativeHref(opfDir, fullPath)
      manifestItems.push(
        `<item id="asset-${assetIdx}" href="${escapeXml(href)}" media-type="${escapeXml(info.mime || guessMime(fullPath))}"/>`,
      )
    }
  }

  if (needsLayoutCss && !usedPaths.has(layoutCssPath.toLowerCase())) {
    usedPaths.add(layoutCssPath.toLowerCase())
    zip.file(layoutCssPath, HONGAKURE_LAYOUT_CSS)
    const layoutHref = relativeHref(opfDir, layoutCssPath)
    manifestItems.push(
      `<item id="hongakure-layout-css" href="${escapeXml(layoutHref)}" media-type="text/css"/>`,
    )
  }

  // 5. Write every chapter in current spine order
  const spineItems = []
  const navLinks = []
  const ncxPoints = []
  const libraryChapters = []
  const chapterLabelsMeta = []
  const hasCustomNumbering =
    Boolean(project.customNumbering) ||
    project.chapters.some((c) => typeof c?.numberLabel === 'string' && c.numberLabel.trim() !== '')

  const totalCh = project.chapters.length

  // Pre-compute final chapter paths so internal links resolve cleanly to targetChapterIndex
  const plannedChapPaths = []
  const plannedUsed = new Set(usedPaths)
  for (let i = 0; i < totalCh; i += 1) {
    const ch = project.chapters[i]
    let chapPath = ch.fullPath || joinOpf(`chapter-${String(i + 1).padStart(3, '0')}.xhtml`)
    if (plannedUsed.has(chapPath.toLowerCase())) {
      const existingDir = getDirPath(chapPath)
      const disambig = `chapter-${String(i + 1).padStart(3, '0')}-${i}.xhtml`
      chapPath = existingDir ? `${existingDir}/${disambig}` : disambig
    }
    plannedUsed.add(chapPath.toLowerCase())
    plannedChapPaths.push(chapPath)
  }
  const chapterIndexByPath = new Map()
  plannedChapPaths.forEach((p, idx) => {
    chapterIndexByPath.set(p.toLowerCase(), idx)
  })
  const referencedFragments = collectReferencedFragmentsInChapters(project.chapters)

  for (let i = 0; i < totalCh; i += 1) {
    const ch = project.chapters[i]
    const pct = 32 + Math.round(((i + 1) / totalCh) * 48)
    onProgress?.({ percent: pct, label: `Writing chapter ${i + 1} of ${totalCh}…` })
    await yieldFrame()

    const chapPath = plannedChapPaths[i]
    usedPaths.add(chapPath.toLowerCase())

    const chapId = `chap-${String(i + 1).padStart(3, '0')}`
    const chapHref = relativeHref(opfDir, chapPath)
    const chapDir = getDirPath(chapPath)
    const fallbackCssHref = project.defaultCssPath ? relativeHref(chapDir, project.defaultCssPath) : ''
    const baseTitle = (ch.title || '').trim() || `Chapter ${i + 1}`
    const chLabel = typeof ch.numberLabel === 'string' ? ch.numberLabel.trim() : ''
    const tocDisplay = formatChapterTocDisplay(chLabel, baseTitle, `Chapter ${i + 1}`)

    const chapterUsesLayoutCss =
      Boolean(ch.fitSinglePage) ||
      /hongakure-(?:page|single-page|page-break|align-|img-fullpage|link-)/i.test(String(ch.bodyHtml || ''))

    let effectiveHead = ch.headInner || ''
    if (needsLayoutCss && chapterUsesLayoutCss) {
      const relLayoutHref = relativeHref(chapDir, layoutCssPath)
      if (!effectiveHead.toLowerCase().includes(HONGAKURE_LAYOUT_CSS_NAME)) {
        const linkTag = `<link rel="stylesheet" type="text/css" href="${escapeXml(relLayoutHref)}"/>`
        effectiveHead = effectiveHead ? `${effectiveHead}\n  ${linkTag}` : linkTag
      }
    }

    const effectiveBodyHtml =
      ch.fitSinglePage && !chapterHasFullSinglePageWrapper(ch.bodyHtml)
        ? toggleChapterSinglePageHtml(ch.bodyHtml, true)
        : ch.bodyHtml

    const xhtmlOut =
      !ch.dirty && ch.rawXhtml && !chapterUsesLayoutCss
        ? ch.rawXhtml
        : buildChapterXhtmlDocument({
            title: tocDisplay,
            headInner: effectiveHead,
            bodyAttrs: ch.bodyAttrs,
            bodyHtml: effectiveBodyHtml,
            fallbackCssHref,
            chapterPath: chapPath,
            assetDataUrlMap: project.assetDataUrlMap,
          })

    zip.file(chapPath, xhtmlOut)
    manifestItems.push(
      `<item id="${chapId}" href="${escapeXml(chapHref)}" media-type="application/xhtml+xml"/>`,
    )
    spineItems.push(`<itemref idref="${chapId}"/>`)

    const navDataAttrs = hasCustomNumbering
      ? ` data-hongakure-label="${escapeXml(chLabel)}" data-hongakure-title="${escapeXml(baseTitle)}"`
      : ''
    navLinks.push(`<li><a href="${escapeXml(chapHref)}"${navDataAttrs}>${escapeXml(tocDisplay)}</a></li>`)
    ncxPoints.push(
      `<navPoint id="navPoint-${i + 1}" playOrder="${i + 1}"><navLabel><text>${escapeXml(tocDisplay)}</text></navLabel><content src="${escapeXml(chapHref)}"/></navPoint>`,
    )
    chapterLabelsMeta.push({ href: chapHref, label: chLabel, title: baseTitle })

    const parsedChapterPages = parseChapterPages(effectiveBodyHtml)
    const firstPageId = parsedChapterPages[0]?.id || ''
    const firstPageTitle = parsedChapterPages[0]?.title || ''

    libraryChapters.push({
      title: tocDisplay,
      baseTitle,
      numberLabel: chLabel,
      customNumbered: hasCustomNumbering,
      sourcePath: chapPath,
      fitSinglePage: Boolean(ch.fitSinglePage || chapterHasFullSinglePageWrapper(effectiveBodyHtml)),
      ...(firstPageId ? { firstPageId } : {}),
      ...(firstPageTitle ? { firstPageTitle } : {}),
      paragraphs: chapterHtmlToLibraryParagraphs(
        effectiveBodyHtml,
        chapPath,
        project.assetDataUrlMap,
        chapterIndexByPath,
        referencedFragments,
      ),
    })
  }

  onProgress?.({ percent: 86, label: 'Rebuilding OPF manifest, spine, and TOC…' })
  await yieldFrame()

  const modifiedIso = `${new Date().toISOString().slice(0, 19)}Z`

  // 6. OEBPS/nav.xhtml (EPUB 3 Navigation Document)
  zip.file(
    navPath,
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${escapeXml(finalLang)}">
<head>
  <title>Table of Contents</title>
</head>
<body>
  <nav epub:type="toc" id="toc"${hasCustomNumbering ? ' data-hongakure-numbering="custom"' : ''}>
    <h1>Table of Contents</h1>
    <ol>
      ${navLinks.join('\n      ')}
    </ol>
  </nav>
</body>
</html>`,
  )

  // 7. OEBPS/toc.ncx (EPUB 2 backwards-compatible TOC)
  zip.file(
    ncxPath,
    `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head>
    <meta name="dtb:uid" content="${escapeXml(finalId)}"/>
    <meta name="dtb:depth" content="1"/>
    <meta name="dtb:totalPageCount" content="0"/>
    <meta name="dtb:maxPageNumber" content="0"/>
  </head>
  <docTitle><text>${escapeXml(finalTitle)}</text></docTitle>
  <navMap>
    ${ncxPoints.join('\n    ')}
  </navMap>
</ncx>`,
  )

  // 8. OEBPS/content.opf
  zip.file(
    opfPath,
    `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/opf" version="3.0" unique-identifier="BookId">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>${escapeXml(finalTitle)}</dc:title>
    <dc:creator>${escapeXml(finalAuthor)}</dc:creator>
    <dc:language>${escapeXml(finalLang)}</dc:language>
    <dc:identifier id="BookId">${escapeXml(finalId)}</dc:identifier>
    ${finalDesc ? `<dc:description>${escapeXml(finalDesc)}</dc:description>` : ''}
    <meta property="dcterms:modified">${modifiedIso}</meta>
    ${coverManifestId ? `<meta name="cover" content="${coverManifestId}"/>` : ''}
    ${hasCustomNumbering ? `<meta name="hongakure:numbering" content="custom"/>` : ''}
    ${hasCustomNumbering ? `<meta name="hongakure:chapter-labels" content="${escapeXml(JSON.stringify(chapterLabelsMeta))}"/>` : ''}
  </metadata>
  <manifest>
    ${manifestItems.join('\n    ')}
  </manifest>
  <spine toc="ncx">
    ${spineItems.join('\n    ')}
  </spine>
</package>`,
  )

  onProgress?.({ percent: 94, label: 'Generating .epub archive…' })
  await yieldFrame()

  const blob = await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/epub+zip',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  })

  onProgress?.({ percent: 100, label: 'EPUB ready!' })

  return {
    blob,
    fileName: `${slugifyFileBase(finalTitle, 'edited-book')}.epub`,
    title: finalTitle,
    author: finalAuthor,
    language: finalLang,
    description: finalDesc,
    coverImage: project.coverImage || '',
    chapterCount: totalCh,
    fileSize: blob.size,
    libraryBookDraft: {
      title: finalTitle,
      author: finalAuthor,
      genre: 'Edited',
      description: finalDesc || `Edited in Hongakure EPUB Editor (${totalCh} chapters).`,
      coverImage: project.coverImage || '',
      chapters: libraryChapters,
    },
  }
}
