/**
 * Pure (non-React) pixel checkbox state helpers, preference persistence,
 * crisp inline pixel-art SVG generator, and Writing Studio HTML/Markdown
 * checklist converters.
 */

export const CHECKBOX_STYLE_KEY = 'pink-shelf-checkbox-style'
export const CHECKBOX_STYLE_EVENT = 'pink-checkbox-style-changed'
export const WRITING_CHECK_MODE_KEY = 'pink-shelf-writing-check-mode'
export const WRITING_CHECK_MODE_EVENT = 'pink-writing-check-mode-changed'

export function normalizeCheckboxState(raw, fallbackDone = false) {
  if (typeof raw === 'string') {
    const lower = raw.trim().toLowerCase()
    if (lower === 'complete' || lower === 'completed' || lower === 'done' || lower === 'checked') {
      return 'complete'
    }
    if (
      lower === 'in_progress' ||
      lower === 'in-progress' ||
      lower === 'inprogress' ||
      lower === 'progress' ||
      lower === 'working'
    ) {
      return 'in_progress'
    }
    if (lower === 'todo' || lower === 'unchecked' || lower === 'active' || lower === 'none') {
      return 'todo'
    }
  }
  if (raw === true) return 'complete'
  if (raw === false) return 'todo'
  return fallbackDone ? 'complete' : 'todo'
}

export function getTaskCheckboxState(task) {
  if (!task || typeof task !== 'object') return 'todo'
  if (task.status !== undefined && task.status !== null && task.status !== '') {
    return normalizeCheckboxState(task.status, Boolean(task.done || task.completed))
  }
  return task.completed === true || task.done === true ? 'complete' : 'todo'
}

export function nextCheckboxState(currentState, mode = '3-state') {
  const clean = normalizeCheckboxState(currentState)
  if (mode === '2-state') {
    return clean === 'complete' ? 'todo' : 'complete'
  }
  if (clean === 'todo') return 'in_progress'
  if (clean === 'in_progress') return 'complete'
  return 'todo'
}

export function checkboxStateLabel(state) {
  const clean = normalizeCheckboxState(state)
  if (clean === 'in_progress') return 'In Progress'
  if (clean === 'complete') return 'Complete'
  return 'Unchecked'
}

export function checkboxAriaChecked(state) {
  const clean = normalizeCheckboxState(state)
  if (clean === 'complete') return 'true'
  if (clean === 'in_progress') return 'mixed'
  return 'false'
}

export function checkboxTooltip(state, mode = '3-state') {
  const clean = normalizeCheckboxState(state)
  const next = nextCheckboxState(clean, mode)
  return `${checkboxStateLabel(clean)} — click to mark ${checkboxStateLabel(next)}`
}

export function normalizeCheckboxStyle(value) {
  return value === 'cross' ? 'cross' : 'check'
}

export function loadCheckboxStyle() {
  try {
    return normalizeCheckboxStyle(localStorage.getItem(CHECKBOX_STYLE_KEY))
  } catch {
    return 'check'
  }
}

export function applyCheckboxStyleAttribute(style = loadCheckboxStyle()) {
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.dataset.cbStyle = normalizeCheckboxStyle(style)
  }
}

export function saveCheckboxStyle(nextStyle) {
  const clean = normalizeCheckboxStyle(nextStyle)
  try {
    localStorage.setItem(CHECKBOX_STYLE_KEY, clean)
  } catch {
    /* Ignore storage restrictions. */
  }
  applyCheckboxStyleAttribute(clean)
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(CHECKBOX_STYLE_EVENT))
    window.dispatchEvent(new Event('village-data-dirty'))
  }
  return clean
}

export function normalizeWritingCheckMode(value) {
  return value === '2-state' ? '2-state' : '3-state'
}

export function loadWritingCheckMode() {
  try {
    return normalizeWritingCheckMode(localStorage.getItem(WRITING_CHECK_MODE_KEY))
  } catch {
    return '3-state'
  }
}

export function saveWritingCheckMode(nextMode) {
  const clean = normalizeWritingCheckMode(nextMode)
  try {
    localStorage.setItem(WRITING_CHECK_MODE_KEY, clean)
  } catch {
    /* Ignore storage restrictions. */
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(WRITING_CHECK_MODE_EVENT))
    window.dispatchEvent(new Event('village-data-dirty'))
  }
  return clean
}

/**
 * Pure SVG markup string for interactive checkboxes inside Writing Studio's
 * contentEditable HTML. Both checkmark and cross mark groups are included on
 * complete state and switched dynamically via CSS `[data-cb-style="cross"]`,
 * so changing the style in Settings/Writing updates every saved checkbox live.
 */
export function buildPixelCheckboxSvgMarkup(state = 'todo', size = 16) {
  const clean = normalizeCheckboxState(state)
  const bgFill =
    clean === 'complete'
      ? 'var(--pink)'
      : clean === 'in_progress'
        ? 'var(--soft)'
        : 'var(--window)'

  let inner = ''
  if (clean === 'in_progress') {
    // Crisp soft pixel bottom progress bar + 3 centered 2x2 pixel dots
    inner =
      '<rect x="1" y="9" width="10" height="2" fill="var(--pink)"/>' +
      '<rect x="2" y="5" width="2" height="2" fill="var(--ink)"/>' +
      '<rect x="5" y="5" width="2" height="2" fill="var(--ink)"/>' +
      '<rect x="8" y="5" width="2" height="2" fill="var(--ink)"/>'
  } else if (clean === 'complete') {
    // Crisp 2px-stepped pixel checkmark + 8x8 pixel X (CSS toggles active mark style)
    inner =
      '<g class="px-cb-mark-check" fill="var(--cb-mark, #3a202c)">' +
      '<rect x="9" y="3" width="1" height="2"/>' +
      '<rect x="8" y="4" width="1" height="2"/>' +
      '<rect x="7" y="5" width="1" height="2"/>' +
      '<rect x="6" y="6" width="1" height="2"/>' +
      '<rect x="4" y="7" width="2" height="2"/>' +
      '<rect x="3" y="6" width="1" height="2"/>' +
      '<rect x="2" y="5" width="1" height="2"/>' +
      '</g>' +
      '<g class="px-cb-mark-cross" fill="var(--cb-mark, #3a202c)">' +
      '<rect x="2" y="2" width="2" height="1"/>' +
      '<rect x="8" y="2" width="2" height="1"/>' +
      '<rect x="3" y="3" width="2" height="1"/>' +
      '<rect x="7" y="3" width="2" height="1"/>' +
      '<rect x="4" y="4" width="4" height="1"/>' +
      '<rect x="5" y="5" width="2" height="2"/>' +
      '<rect x="4" y="7" width="4" height="1"/>' +
      '<rect x="3" y="8" width="2" height="1"/>' +
      '<rect x="7" y="8" width="2" height="1"/>' +
      '<rect x="2" y="9" width="2" height="1"/>' +
      '<rect x="8" y="9" width="2" height="1"/>' +
      '</g>'
  }

  return (
    `<svg class="px-cb-svg is-${clean}" width="${size}" height="${size}" viewBox="0 0 12 12" shape-rendering="crispEdges" aria-hidden="true">` +
    `<rect x="0" y="0" width="12" height="12" fill="var(--edge)"/>` +
    `<rect x="1" y="1" width="10" height="10" fill="${bgFill}"/>` +
    inner +
    '</svg>'
  )
}

/**
 * Builds an interactive Writing Studio checklist item HTML block.
 */
export function buildChecklistItemHtml(state = 'todo', innerHtml = '', indentAttrs = '') {
  const clean = normalizeCheckboxState(state)
  const boxHtml =
    `<span class="nb-check-box" contenteditable="false" role="checkbox" aria-checked="${checkboxAriaChecked(clean)}" title="${checkboxTooltip(clean)}">` +
    buildPixelCheckboxSvgMarkup(clean, 16) +
    '</span>'
  const body = innerHtml && String(innerHtml).length > 0 ? innerHtml : '<br>'
  return `<div class="nb-check-item" data-check="${clean}"${indentAttrs}>${boxHtml}${body}</div>`
}

const LEGACY_CHECK_PREFIX_RE = /^([☐☑◧])([ \u00a0]|$)/

function symbolToCheckboxState(sym) {
  if (sym === '☑') return 'complete'
  if (sym === '◧') return 'in_progress'
  return 'todo'
}

/**
 * Upgrades legacy static `☐` / `☑` / `◧` checklist lines inside saved notebook
 * richHtml into genuine interactive `.nb-check-item` elements, and repairs any
 * existing `.nb-check-item` whose `.nb-check-box` SVG was stripped.
 */
export function upgradeLegacyChecklistsInHtml(html) {
  if (typeof html !== 'string' || !html) return html || ''
  if (
    !html.includes('☐') &&
    !html.includes('☑') &&
    !html.includes('◧') &&
    !html.includes('nb-check-item') &&
    !html.includes('data-check')
  ) {
    return html
  }

  if (typeof DOMParser === 'undefined') {
    // Fallback regex upgrade for non-DOM environments
    return html.replace(
      /<div([^>]*)>([☐☑◧])(?:&nbsp;| |\u00a0)?([\s\S]*?)<\/div>/g,
      (full, attrs, sym, rest) => {
        if (attrs.includes('nb-check-item')) return full
        return buildChecklistItemHtml(symbolToCheckboxState(sym), rest, attrs)
      },
    )
  }

  const parser = new DOMParser()
  const doc = parser.parseFromString(html, 'text/html')
  let changed = false

  const blocks = [...doc.body.querySelectorAll('div, p')].filter(
    (el) =>
      !el.classList.contains('nb-inline-fig') &&
      !el.querySelector('div, p, h1, h2, h3, h4, h5, h6, blockquote, ul, ol'),
  )

  for (const block of blocks) {
    if (block.classList.contains('nb-check-item') || block.hasAttribute('data-check')) {
      const clean = normalizeCheckboxState(block.getAttribute('data-check'))
      block.classList.add('nb-check-item')
      block.setAttribute('data-check', clean)
      let box = block.querySelector(':scope > .nb-check-box')
      if (!box) {
        box = doc.createElement('span')
        box.className = 'nb-check-box'
        block.insertBefore(box, block.firstChild)
        changed = true
      } else if (block.firstChild !== box) {
        block.insertBefore(box, block.firstChild)
        changed = true
      }
      if (box.getAttribute('contenteditable') !== 'false') {
        box.setAttribute('contenteditable', 'false')
        changed = true
      }
      if (box.getAttribute('role') !== 'checkbox') {
        box.setAttribute('role', 'checkbox')
        changed = true
      }
      const wantedAria = checkboxAriaChecked(clean)
      if (box.getAttribute('aria-checked') !== wantedAria) {
        box.setAttribute('aria-checked', wantedAria)
        changed = true
      }
      if (!box.querySelector('svg.px-cb-svg')) {
        box.innerHTML = buildPixelCheckboxSvgMarkup(clean, 16)
        changed = true
      }
      if (!box.getAttribute('title')) {
        box.setAttribute('title', checkboxTooltip(clean))
        changed = true
      }
      continue
    }

    // Detect legacy leading ☐ / ☑ / ◧ text node
    let firstText = null
    let sawBlockingNode = false
    const walkFind = (node) => {
      if (firstText || sawBlockingNode) return
      if (node.nodeType === 3) {
        if ((node.nodeValue || '').length > 0) firstText = node
        return
      }
      if (node.nodeType !== 1) return
      const tag = node.tagName.toLowerCase()
      if (tag === 'br' || tag === 'img' || tag === 'figure' || tag === 'hr' || tag === 'svg') {
        sawBlockingNode = true
        return
      }
      for (const child of [...node.childNodes]) {
        walkFind(child)
        if (firstText || sawBlockingNode) return
      }
    }
    walkFind(block)

    if (!firstText || sawBlockingNode) continue
    const match = (firstText.nodeValue || '').match(LEGACY_CHECK_PREFIX_RE)
    if (!match) continue

    const state = symbolToCheckboxState(match[1])
    firstText.nodeValue = firstText.nodeValue.slice(match[0].length)
    block.classList.add('nb-check-item')
    block.setAttribute('data-check', state)

    const box = doc.createElement('span')
    box.className = 'nb-check-box'
    box.setAttribute('contenteditable', 'false')
    box.setAttribute('role', 'checkbox')
    box.setAttribute('aria-checked', checkboxAriaChecked(state))
    box.setAttribute('title', checkboxTooltip(state))
    box.innerHTML = buildPixelCheckboxSvgMarkup(state, 16)
    block.insertBefore(box, block.firstChild)

    const hasRemainingText = (block.textContent || '').length > 0
    if (!hasRemainingText && !block.querySelector('br, img, figure, hr')) {
      block.appendChild(doc.createElement('br'))
    }
    changed = true
  }

  return changed ? doc.body.innerHTML : html
}

/**
 * Converts Writing Studio richHtml into Markdown text, preserving 3-state
 * interactive checklist items as `- [ ] `, `- [~] `, and `- [x] ` plus indents.
 */
export function richHtmlToMarkdown(richHtml, fallbackContent = '') {
  if (typeof richHtml !== 'string' || !richHtml.trim() || typeof DOMParser === 'undefined') {
    return fallbackContent || ''
  }

  const parser = new DOMParser()
  const doc = parser.parseFromString(richHtml, 'text/html')
  const lines = []

  const extractInline = (node) => {
    if (!node) return ''
    if (node.nodeType === 3) return (node.nodeValue || '').replace(/\u00a0/g, ' ')
    if (node.nodeType !== 1) return ''
    const tag = node.tagName.toLowerCase()
    if (tag === 'svg' || tag === 'script' || tag === 'style' || tag === 'figure' || tag === 'img') {
      return ''
    }
    if (node.classList?.contains('nb-check-box')) return ''
    if (tag === 'br') return '\n'
    const inner = [...node.childNodes].map(extractInline).join('')
    if (!inner) return ''
    if (tag === 'strong' || tag === 'b') return `**${inner}**`
    if (tag === 'em' || tag === 'i') return `*${inner}*`
    if (tag === 's' || tag === 'del' || tag === 'strike') return `~~${inner}~~`
    if (tag === 'code') return `\`${inner}\``
    return inner
  }

  const getIndentPrefix = (el) => {
    const level = Math.max(0, Math.min(8, Number.parseInt(el.getAttribute?.('data-indent') || '0', 10) || 0))
    return '    '.repeat(level)
  }

  const blockTags = new Set(['div', 'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'li'])

  const walk = (parent) => {
    for (const child of [...parent.childNodes]) {
      if (child.nodeType === 3) {
        const text = (child.nodeValue || '').replace(/\u00a0/g, ' ').trim()
        if (text) lines.push(text)
        continue
      }
      if (child.nodeType !== 1) continue
      const tag = child.tagName.toLowerCase()
      if (tag === 'hr') {
        lines.push('---')
        continue
      }
      if (tag === 'figure' || tag === 'img' || tag === 'script' || tag === 'style') continue
      if (blockTags.has(tag)) {
        const indent = getIndentPrefix(child)
        const text = [...child.childNodes].map(extractInline).join('').replace(/\n+$/, '')
        if (child.classList.contains('nb-check-item') || child.hasAttribute('data-check')) {
          const state = normalizeCheckboxState(child.getAttribute('data-check'))
          const mark = state === 'complete' ? 'x' : state === 'in_progress' ? '~' : ' '
          lines.push(`${indent}- [${mark}] ${text}`)
        } else if (tag === 'h1' || tag === 'h2') {
          lines.push(`# ${text}`)
        } else if (tag === 'h3') {
          lines.push(`## ${text}`)
        } else if (tag === 'h4' || tag === 'h5' || tag === 'h6') {
          lines.push(`### ${text}`)
        } else if (tag === 'blockquote') {
          lines.push(`> ${text}`)
        } else {
          lines.push(text ? `${indent}${text}` : '')
        }
      } else {
        walk(child)
      }
    }
  }

  walk(doc.body)
  return lines.join('\n')
}
