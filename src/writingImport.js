/**
 * Zero-dependency client-side document importer for the Writing Studio.
 * Supports .txt, .md/.markdown, .html/.htm, and .docx files.
 * Returns { title, richHtml, content } ready to insert as a notebook page.
 */

import { unzipEntries } from './bookImport.js'
import { buildChecklistItemHtml } from './checkboxHelpers.js'

const MAX_INDENT = 8
const INDENT_STEP_EM = 2

const DOCX_HIGHLIGHT_MAP = {
  yellow: 'rgba(255, 235, 130, 0.65)',
  green: 'rgba(160, 220, 150, 0.55)',
  cyan: 'rgba(150, 200, 255, 0.55)',
  magenta: 'rgba(232, 172, 196, 0.55)',
  red: 'rgba(255, 165, 180, 0.55)',
  blue: 'rgba(150, 200, 255, 0.55)',
  darkMagenta: 'rgba(200, 170, 240, 0.55)',
  lightGray: 'rgba(210, 210, 220, 0.55)',
}

function stripExt(filename) {
  return (filename || '').replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'Imported Page'
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function indentAttrs(level) {
  const clamped = Math.max(0, Math.min(MAX_INDENT, Math.round(Number(level) || 0)))
  if (clamped <= 0) return ''
  return ` data-indent="${clamped}" style="margin-left: ${clamped * INDENT_STEP_EM}em"`
}

function inlineMdToHtml(str) {
  return escapeHtml(str)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/__([^_]+)__/g, '<u>$1</u>')
    .replace(/~~([^~]+)~~/g, '<s>$1</s>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/`([^`]+)`/g, '<code class="writing-inline-code">$1</code>')
}

function htmlToPlainText(html) {
  if (typeof document !== 'undefined') {
    const div = document.createElement('div')
    div.innerHTML = html
    return (div.innerText || div.textContent || '').replace(/\u00a0/g, ' ').trim()
  }
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(div|p|h[1-6]|blockquote|li)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .trim()
}

export function parsePlainTextForWriting(text, filename) {
  const raw = String(text || '').replace(/\r\n?/g, '\n')
  const html = raw
    .split('\n')
    .map((line) => {
      if (!line.trim()) return '<div><br></div>'
      const leadingRaw = line.match(/^([ \t]*)/)?.[1] ?? ''
      const spaceCount = leadingRaw.replace(/\t/g, '    ').length
      const level = Math.floor(spaceCount / 4)
      const body = line.slice(leadingRaw.length)
      return `<div${indentAttrs(level)}>${escapeHtml(body)}</div>`
    })
    .join('')

  return {
    title: stripExt(filename),
    richHtml: html || '<div><br></div>',
    content: raw.trim(),
  }
}

export function parseMarkdownForWriting(text, filename) {
  const raw = String(text || '').replace(/\r\n?/g, '\n')
  const lines = raw.split('\n')
  let extractedTitle = ''

  const htmlLines = lines.map((line) => {
    const trimmed = line.trim()
    if (!trimmed) return '<div><br></div>'
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) return '<hr>'

    const h3 = trimmed.match(/^###\s+(.+)$/)
    if (h3) return `<h4>${inlineMdToHtml(h3[1])}</h4>`
    const h2 = trimmed.match(/^##\s+(.+)$/)
    if (h2) return `<h3>${inlineMdToHtml(h2[1])}</h3>`
    const h1 = trimmed.match(/^#\s+(.+)$/)
    if (h1) {
      if (!extractedTitle) extractedTitle = h1[1].trim()
      return `<h2>${inlineMdToHtml(h1[1])}</h2>`
    }

    const quote = trimmed.match(/^>\s?(.*)$/)
    if (quote) return `<blockquote>${inlineMdToHtml(quote[1])}</blockquote>`

    const leadingRaw = line.match(/^([ \t]*)/)?.[1] ?? ''
    const spaceCount = leadingRaw.replace(/\t/g, '    ').length
    const level = Math.floor(spaceCount / 2) >= 1 && spaceCount < 4 && /^[-*+]\s|^\d+\.\s/.test(trimmed)
      ? Math.floor(spaceCount / 2)
      : Math.floor(spaceCount / 4)
    const attrs = indentAttrs(level)

    if (/^[-*+]\s+\[[xX]\]\s+/.test(trimmed)) {
      return buildChecklistItemHtml(
        'complete',
        inlineMdToHtml(trimmed.replace(/^[-*+]\s+\[[xX]\]\s+/, '')),
        attrs,
      )
    }
    if (/^[-*+]\s+\[[~/-]\]\s+/.test(trimmed)) {
      return buildChecklistItemHtml(
        'in_progress',
        inlineMdToHtml(trimmed.replace(/^[-*+]\s+\[[~/-]\]\s+/, '')),
        attrs,
      )
    }
    if (/^[-*+]\s+\[\s\]\s+/.test(trimmed)) {
      return buildChecklistItemHtml(
        'todo',
        inlineMdToHtml(trimmed.replace(/^[-*+]\s+\[\s\]\s+/, '')),
        attrs,
      )
    }
    if (/^[-*+]\s+/.test(trimmed)) {
      return `<div${attrs}>• ${inlineMdToHtml(trimmed.replace(/^[-*+]\s+/, ''))}</div>`
    }
    const numMatch = trimmed.match(/^(\d+)\.\s+(.*)$/)
    if (numMatch) {
      return `<div${attrs}>${numMatch[1]}. ${inlineMdToHtml(numMatch[2])}</div>`
    }
    return `<div${attrs}>${inlineMdToHtml(trimmed)}</div>`
  })

  const richHtml = htmlLines.join('') || '<div><br></div>'
  return {
    title: extractedTitle || stripExt(filename),
    richHtml,
    content: htmlToPlainText(richHtml),
  }
}

function sanitizeInlineHtml(node) {
  if (!node) return ''
  if (node.nodeType === 3) {
    return escapeHtml(node.nodeValue || '')
  }
  if (node.nodeType !== 1) return ''
  const tag = node.tagName.toLowerCase()
  if (['script', 'style', 'noscript', 'iframe', 'object', 'embed', 'svg', 'form'].includes(tag)) {
    return ''
  }
  if (tag === 'br') return '<br>'

  const inner = [...node.childNodes].map(sanitizeInlineHtml).join('')
  if (tag === 'strong' || tag === 'b') return inner ? `<strong>${inner}</strong>` : ''
  if (tag === 'em' || tag === 'i') return inner ? `<em>${inner}</em>` : ''
  if (tag === 'u') return inner ? `<u>${inner}</u>` : ''
  if (tag === 's' || tag === 'del' || tag === 'strike') return inner ? `<s>${inner}</s>` : ''
  if (tag === 'code') return inner ? `<code class="writing-inline-code">${inner}</code>` : ''
  if (tag === 'mark') return inner ? `<mark style="background-color: rgba(255, 235, 130, 0.65)">${inner}</mark>` : ''
  if (tag === 'span') {
    const bg = node.style?.backgroundColor
    if (bg && bg !== 'transparent' && inner) {
      return `<span style="background-color: ${escapeHtml(bg)}">${inner}</span>`
    }
    return inner
  }
  return inner
}

export function parseHtmlForWriting(htmlString, filename) {
  const parser = new DOMParser()
  const doc = parser.parseFromString(String(htmlString || ''), 'text/html')
  doc.querySelectorAll('script, style, noscript, iframe, object, embed, link, meta').forEach((el) => el.remove())

  const docTitle =
    doc.querySelector('title')?.textContent?.trim() ||
    doc.querySelector('h1')?.textContent?.trim() ||
    ''

  const blocks = []

  function extractIndentFromEl(el, baseIndent = 0) {
    const attrIndent = Number.parseInt(el.getAttribute?.('data-indent') || '', 10)
    if (Number.isFinite(attrIndent) && attrIndent > 0) return Math.min(MAX_INDENT, attrIndent)
    const ml = el.style?.marginLeft || el.style?.paddingLeft || ''
    const px = ml.match(/^(\d+(?:\.\d+)?)px$/)
    if (px) return Math.min(MAX_INDENT, baseIndent + Math.round(Number(px[1]) / 32))
    const em = ml.match(/^(\d+(?:\.\d+)?)em$/)
    if (em) return Math.min(MAX_INDENT, baseIndent + Math.round(Number(em[1]) / INDENT_STEP_EM))
    return baseIndent
  }

  function walkBlock(container, listDepth = 0) {
    let inlineBuffer = ''
    const flushInline = () => {
      if (inlineBuffer.trim()) {
        blocks.push(`<div${indentAttrs(listDepth)}>${inlineBuffer}</div>`)
      }
      inlineBuffer = ''
    }

    for (const child of [...container.childNodes]) {
      if (child.nodeType === 3) {
        const text = child.nodeValue || ''
        if (text.trim()) inlineBuffer += escapeHtml(text)
        continue
      }
      if (child.nodeType !== 1) continue
      const tag = child.tagName.toLowerCase()
      if (['script', 'style', 'noscript', 'iframe', 'nav'].includes(tag)) continue

      if (tag === 'hr') {
        flushInline()
        blocks.push('<hr>')
      } else if (tag === 'h1' || tag === 'h2') {
        flushInline()
        const inner = [...child.childNodes].map(sanitizeInlineHtml).join('').trim()
        if (inner) blocks.push(`<h2${indentAttrs(extractIndentFromEl(child, listDepth))}>${inner}</h2>`)
      } else if (tag === 'h3') {
        flushInline()
        const inner = [...child.childNodes].map(sanitizeInlineHtml).join('').trim()
        if (inner) blocks.push(`<h3${indentAttrs(extractIndentFromEl(child, listDepth))}>${inner}</h3>`)
      } else if (tag === 'h4' || tag === 'h5' || tag === 'h6') {
        flushInline()
        const inner = [...child.childNodes].map(sanitizeInlineHtml).join('').trim()
        if (inner) blocks.push(`<h4${indentAttrs(extractIndentFromEl(child, listDepth))}>${inner}</h4>`)
      } else if (tag === 'blockquote') {
        flushInline()
        const inner = [...child.childNodes].map(sanitizeInlineHtml).join('').trim()
        if (inner) blocks.push(`<blockquote${indentAttrs(extractIndentFromEl(child, listDepth))}>${inner}</blockquote>`)
      } else if (tag === 'ul' || tag === 'ol') {
        flushInline()
        let itemIndex = 1
        for (const li of [...child.children]) {
          if (li.tagName.toLowerCase() !== 'li') continue
          const nestedLists = [...li.children].filter((c) => {
            const ct = c.tagName.toLowerCase()
            return ct === 'ul' || ct === 'ol'
          })
          const ownHtml = [...li.childNodes]
            .filter((n) => !nestedLists.includes(n))
            .map(sanitizeInlineHtml)
            .join('')
            .trim()
          const prefix = tag === 'ol' ? `${itemIndex}. ` : '• '
          itemIndex += 1
          if (ownHtml) {
            blocks.push(`<div${indentAttrs(listDepth)}>${prefix}${ownHtml}</div>`)
          }
          nestedLists.forEach((nested) => walkBlock(nested, listDepth + 1))
        }
      } else if (tag === 'p' || tag === 'div' || tag === 'section' || tag === 'article' || tag === 'main' || tag === 'header' || tag === 'footer') {
        flushInline()
        const hasNestedBlocks = Boolean(
          child.querySelector('p, div, h1, h2, h3, h4, h5, h6, ul, ol, blockquote, hr, table, section, article'),
        )
        const level = extractIndentFromEl(child, listDepth)
        if (hasNestedBlocks) {
          walkBlock(child, level)
        } else {
          const inner = [...child.childNodes].map(sanitizeInlineHtml).join('')
          if (inner.trim()) {
            blocks.push(`<div${indentAttrs(level)}>${inner}</div>`)
          } else if (tag === 'p' || child.querySelector('br')) {
            blocks.push(`<div${indentAttrs(level)}><br></div>`)
          }
        }
      } else if (tag === 'table') {
        flushInline()
        for (const tr of [...child.querySelectorAll('tr')]) {
          const cells = [...tr.querySelectorAll('th, td')]
            .map((cell) => [...cell.childNodes].map(sanitizeInlineHtml).join('').trim())
            .filter(Boolean)
          if (cells.length > 0) {
            blocks.push(`<div${indentAttrs(listDepth)}>${cells.join(' · ')}</div>`)
          }
        }
      } else if (tag === 'pre') {
        flushInline()
        const rawPre = (child.textContent || '').replace(/\r\n?/g, '\n')
        rawPre.split('\n').forEach((preLine) => {
          blocks.push(
            preLine.trim()
              ? `<div${indentAttrs(listDepth)}><code class="writing-inline-code">${escapeHtml(preLine)}</code></div>`
              : '<div><br></div>',
          )
        })
      } else {
        inlineBuffer += sanitizeInlineHtml(child)
      }
    }
    flushInline()
  }

  if (doc.body) {
    walkBlock(doc.body, 0)
  }

  const richHtml = blocks.length > 0 ? blocks.join('') : '<div><br></div>'
  return {
    title: docTitle || stripExt(filename),
    richHtml,
    content: htmlToPlainText(richHtml),
  }
}

function xmlAttr(el, localName) {
  if (!el) return ''
  return (
    el.getAttribute(`w:${localName}`) ||
    el.getAttribute(localName) ||
    el.getAttributeNS?.('http://schemas.openxmlformats.org/wordprocessingml/2006/main', localName) ||
    ''
  )
}

function xmlDirectChildren(parent, localName) {
  if (!parent) return []
  return [...parent.childNodes].filter(
    (node) => node.nodeType === 1 && (node.localName === localName || node.nodeName === `w:${localName}`),
  )
}

function xmlFirstDescendant(parent, localName) {
  if (!parent) return null
  return (
    parent.getElementsByTagName(`w:${localName}`)[0] ??
    parent.getElementsByTagName(localName)[0] ??
    null
  )
}

function isWordFlagOn(rPr, localName) {
  const el = xmlFirstDescendant(rPr, localName)
  if (!el) return false
  const val = xmlAttr(el, 'val').toLowerCase()
  return val !== '0' && val !== 'false' && val !== 'none'
}

export async function parseDocxForWriting(buffer, filename) {
  const { readText } = await unzipEntries(buffer)
  const docXml = await readText('word/document.xml')
  if (!docXml) {
    throw new Error('Could not find word/document.xml inside this .docx file.')
  }

  const parser = new DOMParser()
  const doc = parser.parseFromString(docXml, 'application/xml')
  const body = xmlFirstDescendant(doc, 'body')
  if (!body) {
    throw new Error('This .docx file has no readable document body.')
  }

  // Parse numbering definitions so we can distinguish bullet vs numbered lists
  const numFormatByNumId = new Map()
  const numberingXml = await readText('word/numbering.xml')
  if (numberingXml) {
    const numDoc = parser.parseFromString(numberingXml, 'application/xml')
    const abstractFormats = new Map()
    for (const abs of [...numDoc.getElementsByTagName('w:abstractNum'), ...numDoc.getElementsByTagName('abstractNum')]) {
      const absId = xmlAttr(abs, 'abstractNumId')
      if (!absId || abstractFormats.has(absId)) continue
      const lvls = new Map()
      for (const lvl of xmlDirectChildren(abs, 'lvl')) {
        const ilvl = xmlAttr(lvl, 'ilvl') || '0'
        const numFmtEl = xmlFirstDescendant(lvl, 'numFmt')
        lvls.set(ilvl, xmlAttr(numFmtEl, 'val') || 'bullet')
      }
      abstractFormats.set(absId, lvls)
    }
    for (const num of [...numDoc.getElementsByTagName('w:num'), ...numDoc.getElementsByTagName('num')]) {
      const numId = xmlAttr(num, 'numId')
      const absRef = xmlFirstDescendant(num, 'abstractNumId')
      const absId = xmlAttr(absRef, 'val')
      if (numId && absId && abstractFormats.has(absId)) {
        numFormatByNumId.set(numId, abstractFormats.get(absId))
      }
    }
  }

  const blocks = []
  const listCounters = new Map()
  let extractedTitle = ''

  function processParagraph(pEl) {
    const pPr = xmlDirectChildren(pEl, 'pPr')[0] ?? null
    const pStyleEl = xmlFirstDescendant(pPr, 'pStyle')
    const styleVal = xmlAttr(pStyleEl, 'val')

    // Indentation from w:ind or list ilvl
    let indentLevel = 0
    const indEl = xmlFirstDescendant(pPr, 'ind')
    if (indEl) {
      const leftTwips = Number.parseInt(xmlAttr(indEl, 'left') || xmlAttr(indEl, 'start') || '0', 10)
      if (Number.isFinite(leftTwips) && leftTwips > 0) {
        indentLevel = Math.min(MAX_INDENT, Math.round(leftTwips / 720))
      }
    }

    // Check list numbering
    let listPrefix = ''
    const numPr = xmlFirstDescendant(pPr, 'numPr')
    if (numPr) {
      const ilvl = xmlAttr(xmlFirstDescendant(numPr, 'ilvl'), 'val') || '0'
      const numId = xmlAttr(xmlFirstDescendant(numPr, 'numId'), 'val') || ''
      const ilvlNum = Number.parseInt(ilvl, 10) || 0
      if (ilvlNum > indentLevel) indentLevel = Math.min(MAX_INDENT, ilvlNum)
      const fmt = numFormatByNumId.get(numId)?.get(ilvl) || 'bullet'
      if (fmt === 'bullet' || fmt === 'none') {
        listPrefix = '• '
      } else {
        const counterKey = `${numId}:${ilvl}`
        const nextCount = (listCounters.get(counterKey) ?? 0) + 1
        listCounters.set(counterKey, nextCount)
        listPrefix = `${nextCount}. `
      }
    } else {
      listCounters.clear()
    }

    // Assemble runs inside this paragraph (including runs inside hyperlinks)
    const runHtmlParts = []
    const collectRuns = (container) => {
      for (const child of [...container.childNodes]) {
        if (child.nodeType !== 1) continue
        const ln = child.localName || child.nodeName.replace(/^w:/, '')
        if (ln === 'hyperlink' || ln === 'ins' || ln === 'smartTag' || ln === 'sdtContent' || ln === 'sdt') {
          collectRuns(child)
          continue
        }
        if (ln !== 'r') continue

        const rPr = xmlDirectChildren(child, 'rPr')[0] ?? null
        let text = ''
        for (const rChild of [...child.childNodes]) {
          if (rChild.nodeType !== 1) continue
          const rTag = rChild.localName || rChild.nodeName.replace(/^w:/, '')
          if (rTag === 't') text += escapeHtml(rChild.textContent || '')
          else if (rTag === 'tab') text += '\u00a0\u00a0\u00a0\u00a0'
          else if (rTag === 'br' || rTag === 'cr') text += '<br>'
        }
        if (!text) continue

        if (rPr) {
          if (isWordFlagOn(rPr, 'b')) text = `<strong>${text}</strong>`
          if (isWordFlagOn(rPr, 'i')) text = `<em>${text}</em>`
          if (isWordFlagOn(rPr, 'u')) text = `<u>${text}</u>`
          if (isWordFlagOn(rPr, 'strike') || isWordFlagOn(rPr, 'dstrike')) text = `<s>${text}</s>`
          const hlEl = xmlFirstDescendant(rPr, 'highlight')
          const hlVal = xmlAttr(hlEl, 'val')
          if (hlVal && hlVal !== 'none') {
            const bg = DOCX_HIGHLIGHT_MAP[hlVal] || 'rgba(255, 235, 130, 0.65)'
            text = `<mark style="background-color: ${bg}">${text}</mark>`
          }
        }
        runHtmlParts.push(text)
      }
    }
    collectRuns(pEl)

    const inner = runHtmlParts.join('')
    if (!inner.trim()) {
      blocks.push(`<div${indentAttrs(indentLevel)}><br></div>`)
      return
    }

    const attrs = indentAttrs(indentLevel)
    if (/^(Title|Heading1)$/i.test(styleVal)) {
      if (!extractedTitle) extractedTitle = htmlToPlainText(inner)
      blocks.push(`<h2${attrs}>${inner}</h2>`)
    } else if (/^Heading2$/i.test(styleVal)) {
      blocks.push(`<h3${attrs}>${inner}</h3>`)
    } else if (/^Heading[3-6]$/i.test(styleVal)) {
      blocks.push(`<h4${attrs}>${inner}</h4>`)
    } else if (/Quote/i.test(styleVal)) {
      blocks.push(`<blockquote${attrs}>${inner}</blockquote>`)
    } else {
      blocks.push(`<div${attrs}>${listPrefix}${inner}</div>`)
    }
  }

  for (const child of [...body.childNodes]) {
    if (child.nodeType !== 1) continue
    const ln = child.localName || child.nodeName.replace(/^w:/, '')
    if (ln === 'p') {
      processParagraph(child)
    } else if (ln === 'tbl') {
      for (const tr of xmlDirectChildren(child, 'tr')) {
        const cellTexts = []
        for (const tc of xmlDirectChildren(tr, 'tc')) {
          const tcText = [...xmlDirectChildren(tc, 'p')]
            .map((p) => (p.textContent || '').trim())
            .filter(Boolean)
            .join(' ')
          if (tcText) cellTexts.push(escapeHtml(tcText))
        }
        if (cellTexts.length > 0) {
          blocks.push(`<div>${cellTexts.join(' · ')}</div>`)
        }
      }
    }
  }

  const richHtml = blocks.length > 0 ? blocks.join('') : '<div><br></div>'
  return {
    title: extractedTitle || stripExt(filename),
    richHtml,
    content: htmlToPlainText(richHtml),
  }
}

export async function importWritingFile(file) {
  const name = file?.name || 'Imported Page'
  const lower = name.toLowerCase()

  if (lower.endsWith('.docx')) {
    const buffer = await file.arrayBuffer()
    return parseDocxForWriting(buffer, name)
  }
  if (lower.endsWith('.html') || lower.endsWith('.htm') || file.type === 'text/html') {
    const html = await file.text()
    return parseHtmlForWriting(html, name)
  }
  if (lower.endsWith('.md') || lower.endsWith('.markdown')) {
    const text = await file.text()
    return parseMarkdownForWriting(text, name)
  }
  if (lower.endsWith('.txt') || file.type.startsWith('text/')) {
    const text = await file.text()
    return parsePlainTextForWriting(text, name)
  }
  throw new Error('Please choose a .txt, .md, .docx, or .html file.')
}
