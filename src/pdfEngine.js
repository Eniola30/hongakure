/**
 * Local Vite-bundled PDF.js engine for Hongakure.
 *
 * Uses Vite's `?url` static asset import for `pdf.worker.min.mjs` so the worker
 * is emitted directly into `dist/assets/` with zero CDN dependencies — working
 * completely offline on Web, Electron (Windows), and Android Capacitor.
 */

import * as pdfjsLib from 'pdfjs-dist'
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { exportFileToDevice } from './nativeFileExport.js'

export function getLocalPdfWorkerUrl() {
  if (typeof pdfWorkerUrl !== 'string' || !pdfWorkerUrl) return ''
  // Guard against leading-slash asset paths if loaded over file:// inside Electron
  if (
    typeof window !== 'undefined' &&
    window.location?.protocol === 'file:' &&
    pdfWorkerUrl.startsWith('/')
  ) {
    return `.${pdfWorkerUrl}`
  }
  return pdfWorkerUrl
}

const LOCAL_PDF_WORKER_URL = getLocalPdfWorkerUrl()

if (pdfjsLib?.GlobalWorkerOptions) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = LOCAL_PDF_WORKER_URL
}

export async function getPdfJs() {
  if (pdfjsLib?.GlobalWorkerOptions) {
    const localWorker = getLocalPdfWorkerUrl()
    if (localWorker && pdfjsLib.GlobalWorkerOptions.workerSrc !== localWorker) {
      pdfjsLib.GlobalWorkerOptions.workerSrc = localWorker
    }
  }
  return pdfjsLib
}

function stripPdfExtension(filename) {
  return (
    String(filename || '')
      .replace(/\.pdf$/i, '')
      .replace(/[_-]+/g, ' ')
      .trim() || 'Untitled PDF'
  )
}

export function formatPdfFileSize(bytes) {
  const n = Number(bytes) || 0
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`
  if (n >= 1024) return `${Math.round(n / 1024)} KB`
  return `${n} B`
}

export function readFileAsPdfDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Could not read that PDF file.'))
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : ''
      if (!result) {
        reject(new Error('The selected PDF file was empty.'))
        return
      }
      if (result.startsWith('data:application/pdf;base64,')) {
        resolve(result)
        return
      }
      const commaIdx = result.indexOf(',')
      const body = commaIdx >= 0 ? result.slice(commaIdx + 1) : ''
      if (!body) {
        reject(new Error('Could not encode that PDF file.'))
        return
      }
      resolve(`data:application/pdf;base64,${body}`)
    }
    reader.readAsDataURL(file)
  })
}

export async function pdfSourceToBytes(source) {
  if (!source) return null
  if (source instanceof Uint8Array) return source.slice()
  if (source instanceof ArrayBuffer) return new Uint8Array(source.slice(0))
  if (typeof Blob !== 'undefined' && source instanceof Blob) {
    return new Uint8Array(await source.arrayBuffer())
  }
  if (typeof source === 'string') {
    const commaIdx = source.indexOf(',')
    const base64 = commaIdx >= 0 ? source.slice(commaIdx + 1) : source
    const clean = base64.replace(/\s+/g, '')
    const binary = atob(clean)
    const out = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i += 1) {
      out[i] = binary.charCodeAt(i)
    }
    return out
  }
  return null
}

export async function openPdfDocumentFromSource(source) {
  const bytes = await pdfSourceToBytes(source)
  if (!bytes || bytes.byteLength === 0) {
    throw new Error('PDF file data is missing or empty.')
  }
  const pdfjs = await getPdfJs()
  const loadingTask = pdfjs.getDocument({
    data: bytes,
    isEvalSupported: false,
    disableWorkerRendering: true,
  })
  const pdfDoc = await loadingTask.promise
  return {
    pdfDoc,
    loadingTask,
    destroy: () => {
      try {
        loadingTask.destroy()
      } catch {
        /* Ignore cleanup errors. */
      }
    },
  }
}

export async function renderFirstPageThumbnail(pdfDoc, { maxW = 320, maxH = 440 } = {}) {
  if (typeof document === 'undefined' || !pdfDoc || pdfDoc.numPages < 1) return ''
  let page = null
  try {
    page = await pdfDoc.getPage(1)
    const baseViewport = page.getViewport({ scale: 1 })
    if (!baseViewport.width || !baseViewport.height) return ''
    const scale = Math.min(maxW / baseViewport.width, maxH / baseViewport.height, 2)
    const viewport = page.getViewport({ scale: Math.max(0.2, scale) })
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(viewport.width))
    canvas.height = Math.max(1, Math.round(viewport.height))
    const ctx = canvas.getContext('2d')
    if (!ctx) return ''
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    await page.render({
      canvas,
      viewport,
      background: '#ffffff',
    }).promise
    return canvas.toDataURL('image/jpeg', 0.85)
  } catch {
    return ''
  } finally {
    try {
      page?.cleanup?.()
    } catch {
      /* Ignore page cleanup errors. */
    }
  }
}

export async function inspectAndImportPdfFile(file) {
  if (!file) throw new Error('No PDF file selected.')
  const lower = (file.name || '').toLowerCase()
  if (file.type !== 'application/pdf' && !lower.endsWith('.pdf')) {
    throw new Error('Please choose a valid .pdf file.')
  }

  const pdfData = await readFileAsPdfDataUrl(file)
  const rawBytes = new Uint8Array(await file.arrayBuffer())

  let title = stripPdfExtension(file.name)
  let author = ''
  let totalPages = 0
  let thumbnail = ''

  let handle = null
  try {
    handle = await openPdfDocumentFromSource(rawBytes)
    totalPages = Math.max(0, Number(handle.pdfDoc.numPages) || 0)
    try {
      const meta = await handle.pdfDoc.getMetadata()
      const infoTitle = typeof meta?.info?.Title === 'string' ? meta.info.Title.trim() : ''
      const infoAuthor = typeof meta?.info?.Author === 'string' ? meta.info.Author.trim() : ''
      if (infoTitle && infoTitle.length <= 160 && !/^untitled$/i.test(infoTitle)) {
        title = infoTitle
      }
      if (infoAuthor && infoAuthor.length <= 120) {
        author = infoAuthor
      }
    } catch {
      /* Metadata is optional. */
    }
    thumbnail = await renderFirstPageThumbnail(handle.pdfDoc)
  } catch (err) {
    throw new Error(
      err?.message?.includes('Password')
        ? 'That PDF is password-protected and cannot be opened.'
        : 'Could not read that PDF file. Make sure it is a valid, unencrypted .pdf document.',
    )
  } finally {
    handle?.destroy?.()
  }

  return {
    title,
    author,
    totalPages,
    thumbnail,
    fileName: file.name || `${title}.pdf`,
    fileSize: file.size || rawBytes.byteLength,
    pdfData,
  }
}

export async function triggerPdfDownload(fileRecord, fallbackTitle = 'document') {
  if (!fileRecord?.pdfData) return false
  const bytes = await pdfSourceToBytes(fileRecord.pdfData)
  if (!bytes) return false
  const blob = new Blob([bytes], { type: 'application/pdf' })
  const safeName = (fileRecord.fileName || `${fallbackTitle}.pdf`).replace(/[<>:"/\\|?*]+/g, '-')
  const finalName = safeName.toLowerCase().endsWith('.pdf') ? safeName : `${safeName}.pdf`
  await exportFileToDevice(blob, finalName, {
    mimeType: 'application/pdf',
    dialogTitle: `Save or share ${finalName}`,
  })
  return true
}
