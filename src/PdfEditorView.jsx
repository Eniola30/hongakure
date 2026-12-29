import { useEffect, useMemo, useRef, useState } from 'react'
import { triggerBlobDownload } from './converterEngine.js'
import { PixelBin } from './icons.jsx'
import { formatPdfFileSize } from './pdfEngine.js'
import {
  PDF_HIGHLIGHT_SWATCHES,
  PDF_INK_SWATCHES,
  PDF_STROKE_WIDTHS,
  buildEditedPdf,
  loadEditablePdfSource,
  renderEditorPreviewCanvas,
} from './pdfEditorEngine.js'
import {
  loadPdfFileRecord,
  normalizePdfRecord,
  savePdfFileRecord,
} from './storage.js'

const uid = (prefix) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
const MAX_UNDO = 30

function clonePagesSnapshot(pages) {
  return pages.map((p) => ({
    ...p,
    annotations: (p.annotations || []).map((a) =>
      a.type === 'draw' ? { ...a, points: (a.points || []).map((pt) => ({ ...pt })) } : { ...a },
    ),
  }))
}

export function PdfEditorView({
  pdfLibrary = [],
  onSaveEditedPdf,
  onOverwriteLibraryPdf,
  onOpenPdfLibrary,
}) {
  const [pages, setPages] = useState([])
  const [activePageId, setActivePageId] = useState(null)
  const [selectedIds, setSelectedIds] = useState([])
  const [title, setTitle] = useState('')
  const [author, setAuthor] = useState('')
  const [openedLibraryPdfId, setOpenedLibraryPdfId] = useState(null)
  const [undoStack, setUndoStack] = useState([])

  // Source open / merge controls
  const [libraryPickId, setLibraryPickId] = useState('')
  const [mergeOpen, setMergeOpen] = useState(false)
  const [mergeLibraryId, setMergeLibraryId] = useState('')
  const [dragOverOpen, setDragOverOpen] = useState(false)
  const [draggingPageId, setDraggingPageId] = useState(null)
  const [dragTargetPageId, setDragTargetPageId] = useState(null)

  // Annotation tools
  const [tool, setTool] = useState('select') // 'select' | 'text' | 'highlight' | 'draw'
  const [highlightColor, setHighlightColor] = useState(PDF_HIGHLIGHT_SWATCHES[0].hex)
  const [inkColor, setInkColor] = useState(PDF_INK_SWATCHES[0].hex)
  const [textFontSize, setTextFontSize] = useState(16)
  const [strokeWidth, setStrokeWidth] = useState(PDF_STROKE_WIDTHS[1].value)
  const [selectedAnnotId, setSelectedAnnotId] = useState(null)

  // Live drawing / highlight / drag preview state
  const [canvasDims, setCanvasDims] = useState({ cssWidth: 560, cssHeight: 740 })
  const [draftHighlight, setDraftHighlight] = useState(null)
  const [draftStroke, setDraftStroke] = useState(null)

  // Busy, progress, status & extract output
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState({ percent: 0, label: '' })
  const [error, setError] = useState('')
  const [statusMsg, setStatusMsg] = useState('')
  const [extractedResult, setExtractedResult] = useState(null)
  const [overwriteOriginal, setOverwriteOriginal] = useState(false)

  const sourcesRef = useRef(new Map())
  const canvasRef = useRef(null)
  const stageWrapRef = useRef(null)
  const overlayRef = useRef(null)
  const renderTaskRef = useRef(null)
  const pointerOpRef = useRef(null)
  const [stageMaxWidth, setStageMaxWidth] = useState(640)

  // Cleanup all loaded pdf.js handles on unmount
  useEffect(() => {
    return () => {
      for (const src of sourcesRef.current.values()) {
        src.destroy?.()
      }
      sourcesRef.current.clear()
    }
  }, [])

  // Measure preview stage width for responsive canvas rendering
  useEffect(() => {
    const el = stageWrapRef.current
    if (!el || typeof ResizeObserver === 'undefined') return undefined
    const measure = () => {
      setStageMaxWidth(Math.max(260, Math.min(720, Math.floor(el.clientWidth - 28))))
    }
    measure()
    const obs = new ResizeObserver(measure)
    obs.observe(el)
    return () => obs.disconnect()
  }, [pages.length])

  const activePage = useMemo(
    () => pages.find((p) => p.id === activePageId) || pages[0] || null,
    [pages, activePageId],
  )

  const activePageIndex = activePage ? pages.findIndex((p) => p.id === activePage.id) : -1

  // Render active page preview canvas whenever active page, rotation, or container size changes
  useEffect(() => {
    if (!activePage || !canvasRef.current) return undefined
    const src = sourcesRef.current.get(activePage.sourceId)
    if (!src?.pdfDoc) return undefined

    let cancelled = false
    renderEditorPreviewCanvas({
      pdfDoc: src.pdfDoc,
      sourcePageIndex: activePage.sourcePageIndex,
      extraRotation: activePage.rotation,
      canvas: canvasRef.current,
      maxWidth: stageMaxWidth,
      renderTaskRef,
    })
      .then((dims) => {
        if (!cancelled && dims) {
          setCanvasDims({ cssWidth: dims.cssWidth, cssHeight: dims.cssHeight })
        }
      })
      .catch(() => {
        /* Ignore canceled renders. */
      })

    return () => {
      cancelled = true
    }
  }, [activePage?.id, activePage?.sourceId, activePage?.sourcePageIndex, activePage?.rotation, stageMaxWidth])

  // Keyboard Ctrl+Z / Cmd+Z Undo shortcut
  useEffect(() => {
    const onKeyDown = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z' && !event.shiftKey) {
        const tag = event.target?.tagName
        if (tag === 'INPUT' || tag === 'TEXTAREA') return
        if (undoStack.length > 0) {
          event.preventDefault()
          handleUndo()
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [undoStack])

  function pushUndoSnapshot(currentPages) {
    setUndoStack((prev) => [...prev.slice(-(MAX_UNDO - 1)), clonePagesSnapshot(currentPages)])
  }

  function handleUndo() {
    if (undoStack.length === 0) return
    const previous = undoStack[undoStack.length - 1]
    setUndoStack((prev) => prev.slice(0, -1))
    setPages(previous)
    setSelectedAnnotId(null)
    if (!previous.some((p) => p.id === activePageId)) {
      setActivePageId(previous[0]?.id ?? null)
    }
    setStatusMsg('Undid last change.')
    setTimeout(() => setStatusMsg(''), 2000)
  }

  function clearOpenDocument() {
    for (const src of sourcesRef.current.values()) {
      src.destroy?.()
    }
    sourcesRef.current.clear()
    setPages([])
    setActivePageId(null)
    setSelectedIds([])
    setTitle('')
    setAuthor('')
    setOpenedLibraryPdfId(null)
    setOverwriteOriginal(false)
    setUndoStack([])
    setSelectedAnnotId(null)
    setMergeOpen(false)
    setExtractedResult(null)
    setError('')
    setStatusMsg('')
  }

  async function handleOpenPdf({ file = null, libraryPdf = null }) {
    if (busy) return
    setBusy(true)
    setError('')
    setStatusMsg('')
    setExtractedResult(null)
    setProgress({ percent: 4, label: 'Opening PDF…' })

    try {
      let pdfSource = null
      let fileName = file?.name || 'document.pdf'
      let fallbackTitle = ''
      let fallbackAuthor = ''

      if (libraryPdf) {
        const rec = await loadPdfFileRecord(libraryPdf.id)
        if (!rec?.pdfData) {
          throw new Error(
            'This PDF file is not stored locally yet. Sync from Google Drive or upload the .pdf file directly.',
          )
        }
        pdfSource = rec.pdfData
        fileName = libraryPdf.fileName || rec.fileName || `${libraryPdf.title}.pdf`
        fallbackTitle = libraryPdf.title || ''
        fallbackAuthor = libraryPdf.author || ''
      }

      const loaded = await loadEditablePdfSource({
        file,
        pdfSource,
        fileName,
        fallbackTitle,
        fallbackAuthor,
        onProgress: (p) => setProgress(p),
      })

      // Dispose previous sources after new load succeeds
      for (const src of sourcesRef.current.values()) {
        src.destroy?.()
      }
      sourcesRef.current.clear()
      sourcesRef.current.set(loaded.source.id, loaded.source)

      setPages(loaded.pages)
      setActivePageId(loaded.pages[0]?.id ?? null)
      setSelectedIds([])
      setTitle(loaded.title)
      setAuthor(loaded.author)
      setOpenedLibraryPdfId(libraryPdf?.id || null)
      setOverwriteOriginal(false)
      setUndoStack([])
      setSelectedAnnotId(null)
      setMergeOpen(false)
      setStatusMsg(`Loaded "${loaded.title}" (${loaded.pages.length} ${loaded.pages.length === 1 ? 'page' : 'pages'}).`)
      setTimeout(() => setStatusMsg(''), 3200)
    } catch (err) {
      setError(err?.message || 'Could not open that PDF file.')
    } finally {
      setBusy(false)
      setProgress({ percent: 0, label: '' })
    }
  }

  async function handleMergePdf({ file = null, libraryPdf = null }) {
    if (busy || pages.length === 0) return
    setBusy(true)
    setError('')
    setStatusMsg('')
    setProgress({ percent: 5, label: 'Loading PDF to merge…' })

    try {
      let pdfSource = null
      let fileName = file?.name || 'merged.pdf'
      if (libraryPdf) {
        const rec = await loadPdfFileRecord(libraryPdf.id)
        if (!rec?.pdfData) {
          throw new Error('Selected Library PDF file data is not on this device yet.')
        }
        pdfSource = rec.pdfData
        fileName = libraryPdf.fileName || `${libraryPdf.title}.pdf`
      }

      const loaded = await loadEditablePdfSource({
        file,
        pdfSource,
        fileName,
        onProgress: (p) => setProgress(p),
      })
      sourcesRef.current.set(loaded.source.id, loaded.source)

      pushUndoSnapshot(pages)
      setPages((prev) => [...prev, ...loaded.pages])
      setMergeOpen(false)
      setMergeLibraryId('')
      setStatusMsg(
        `Merged ${loaded.pages.length} ${loaded.pages.length === 1 ? 'page' : 'pages'} from "${loaded.title}".`,
      )
      setTimeout(() => setStatusMsg(''), 3500)
    } catch (err) {
      setError(err?.message || 'Could not merge that PDF file.')
    } finally {
      setBusy(false)
      setProgress({ percent: 0, label: '' })
    }
  }

  // ---- Page Manager operations ----

  function movePage(pageId, offset) {
    const idx = pages.findIndex((p) => p.id === pageId)
    const target = idx + offset
    if (idx < 0 || target < 0 || target >= pages.length) return
    pushUndoSnapshot(pages)
    setPages((prev) => {
      const next = [...prev]
      ;[next[idx], next[target]] = [next[target], next[idx]]
      return next
    })
  }

  function reorderPageToTarget(sourcePageId, targetPageId) {
    if (!sourcePageId || !targetPageId || sourcePageId === targetPageId) return
    const fromIdx = pages.findIndex((p) => p.id === sourcePageId)
    const toIdx = pages.findIndex((p) => p.id === targetPageId)
    if (fromIdx < 0 || toIdx < 0) return
    pushUndoSnapshot(pages)
    setPages((prev) => {
      const next = [...prev]
      const [moved] = next.splice(fromIdx, 1)
      next.splice(toIdx, 0, moved)
      return next
    })
  }

  function rotatePage(pageId, delta = 90) {
    pushUndoSnapshot(pages)
    setPages((prev) =>
      prev.map((p) =>
        p.id === pageId ? { ...p, rotation: (((p.rotation || 0) + delta) % 360 + 360) % 360 } : p,
      ),
    )
  }

  function deletePage(pageId) {
    if (pages.length <= 1) {
      setError('A PDF must keep at least 1 page.')
      return
    }
    pushUndoSnapshot(pages)
    const remaining = pages.filter((p) => p.id !== pageId)
    setPages(remaining)
    setSelectedIds((prev) => prev.filter((id) => id !== pageId))
    if (activePageId === pageId) {
      setActivePageId(remaining[0]?.id ?? null)
      setSelectedAnnotId(null)
    }
  }

  function togglePageSelected(pageId) {
    setSelectedIds((prev) =>
      prev.includes(pageId) ? prev.filter((id) => id !== pageId) : [...prev, pageId],
    )
  }

  // ---- Annotation mutations ----

  function mutateActivePageAnnotations(updater, { recordUndo = true } = {}) {
    if (!activePage) return
    if (recordUndo) pushUndoSnapshot(pages)
    setPages((prev) =>
      prev.map((p) =>
        p.id === activePage.id ? { ...p, annotations: updater(p.annotations || []) } : p,
      ),
    )
  }

  function updateAnnotation(annotId, patch, { recordUndo = false } = {}) {
    mutateActivePageAnnotations(
      (list) => list.map((a) => (a.id === annotId ? { ...a, ...patch } : a)),
      { recordUndo },
    )
  }

  function deleteAnnotation(annotId) {
    mutateActivePageAnnotations((list) => list.filter((a) => a.id !== annotId), { recordUndo: true })
    if (selectedAnnotId === annotId) setSelectedAnnotId(null)
  }

  function clearActivePageAnnotations() {
    if (!activePage || (activePage.annotations?.length || 0) === 0) return
    mutateActivePageAnnotations(() => [], { recordUndo: true })
    setSelectedAnnotId(null)
  }

  function getNormalizedPoint(event) {
    const el = overlayRef.current
    if (!el) return { x: 0, y: 0 }
    const rect = el.getBoundingClientRect()
    const x = Math.min(1, Math.max(0, (event.clientX - rect.left) / Math.max(1, rect.width)))
    const y = Math.min(1, Math.max(0, (event.clientY - rect.top) / Math.max(1, rect.height)))
    return { x, y }
  }

  function handleOverlayPointerDown(event) {
    if (!activePage || busy) return
    // Ignore clicks on existing text boxes / handles when not drawing
    if (
      tool !== 'draw' &&
      event.target.closest?.('.pdf-annot-textbox, .pdf-annot-hl-box, .pdf-annot-del')
    ) {
      return
    }

    const pt = getNormalizedPoint(event)

    if (tool === 'select') {
      setSelectedAnnotId(null)
      return
    }

    if (tool === 'text') {
      const newId = uid('txt')
      const newBox = {
        id: newId,
        type: 'text',
        x: Math.min(0.68, Math.max(0.02, pt.x)),
        y: Math.min(0.9, Math.max(0.02, pt.y)),
        w: 0.3,
        text: 'Type note…',
        fontSize: textFontSize,
        color: inkColor,
      }
      mutateActivePageAnnotations((list) => [...list, newBox], { recordUndo: true })
      setSelectedAnnotId(newId)
      setTool('select')
      return
    }

    if (tool === 'highlight') {
      event.preventDefault()
      event.currentTarget.setPointerCapture?.(event.pointerId)
      pointerOpRef.current = { kind: 'highlight', startX: pt.x, startY: pt.y }
      setDraftHighlight({ x: pt.x, y: pt.y, w: 0.01, h: 0.01, color: highlightColor })
      return
    }

    if (tool === 'draw') {
      event.preventDefault()
      event.currentTarget.setPointerCapture?.(event.pointerId)
      pointerOpRef.current = { kind: 'draw', points: [pt] }
      setDraftStroke({ points: [pt], color: inkColor, strokeWidth })
    }
  }

  function handleOverlayPointerMove(event) {
    const op = pointerOpRef.current
    if (!op) return
    const pt = getNormalizedPoint(event)

    if (op.kind === 'highlight') {
      const x = Math.min(op.startX, pt.x)
      const y = Math.min(op.startY, pt.y)
      const w = Math.abs(pt.x - op.startX)
      const h = Math.abs(pt.y - op.startY)
      setDraftHighlight({ x, y, w, h, color: highlightColor })
      return
    }

    if (op.kind === 'draw') {
      const last = op.points[op.points.length - 1]
      if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) > 0.004) {
        op.points.push(pt)
        setDraftStroke({ points: [...op.points], color: inkColor, strokeWidth })
      }
      return
    }

    if (op.kind === 'move-annot') {
      const dx = pt.x - op.startX
      const dy = pt.y - op.startY
      const nextX = Math.min(Math.max(0, 1 - op.origW), Math.max(0, op.origX + dx))
      const nextY = Math.min(Math.max(0, 1 - op.origH), Math.max(0, op.origY + dy))
      updateAnnotation(op.annotId, { x: nextX, y: nextY }, { recordUndo: false })
    }
  }

  function handleOverlayPointerUp() {
    const op = pointerOpRef.current
    if (!op) return
    pointerOpRef.current = null

    if (op.kind === 'highlight' && draftHighlight) {
      const finalBox =
        draftHighlight.w < 0.025 && draftHighlight.h < 0.02
          ? {
              x: Math.min(0.76, draftHighlight.x),
              y: Math.min(0.92, draftHighlight.y),
              w: 0.22,
              h: 0.045,
            }
          : {
              x: draftHighlight.x,
              y: draftHighlight.y,
              w: Math.max(0.02, draftHighlight.w),
              h: Math.max(0.015, draftHighlight.h),
            }
      const newId = uid('hl')
      mutateActivePageAnnotations(
        (list) => [...list, { id: newId, type: 'highlight', ...finalBox, color: highlightColor }],
        { recordUndo: true },
      )
      setSelectedAnnotId(newId)
      setDraftHighlight(null)
      return
    }

    if (op.kind === 'draw') {
      if (op.points.length >= 2) {
        mutateActivePageAnnotations(
          (list) => [
            ...list,
            {
              id: uid('drw'),
              type: 'draw',
              points: op.points,
              color: inkColor,
              strokeWidth,
            },
          ],
          { recordUndo: true },
        )
      }
      setDraftStroke(null)
    }
  }

  function startMoveAnnotation(event, annot) {
    if (tool === 'draw' || tool === 'highlight') return
    event.stopPropagation()
    const pt = getNormalizedPoint(event)
    pushUndoSnapshot(pages)
    setSelectedAnnotId(annot.id)
    overlayRef.current?.setPointerCapture?.(event.pointerId)
    pointerOpRef.current = {
      kind: 'move-annot',
      annotId: annot.id,
      startX: pt.x,
      startY: pt.y,
      origX: annot.x,
      origY: annot.y,
      origW: annot.w || 0.25,
      origH: annot.h || 0.06,
    }
  }

  // ---- Export / Save / Extract ----

  async function saveResultToPdfLibrary(built, { overwriteId = null } = {}) {
    if (overwriteId && onOverwriteLibraryPdf) {
      await savePdfFileRecord(overwriteId, {
        fileName: built.fileName,
        size: built.fileSize,
        pdfData: built.pdfDataUrl,
      })
      onOverwriteLibraryPdf(overwriteId, {
        title: built.title,
        author: built.author,
        totalPages: built.totalPages,
        fileName: built.fileName,
        fileSize: built.fileSize,
        thumbnail: built.thumbnail,
      })
      return
    }

    const newId = uid('pdf')
    await savePdfFileRecord(newId, {
      fileName: built.fileName,
      size: built.fileSize,
      pdfData: built.pdfDataUrl,
    })
    const record = normalizePdfRecord({
      id: newId,
      title: built.title,
      author: built.author,
      notes: `Edited in Hongakure PDF Editor (${built.totalPages} ${built.totalPages === 1 ? 'page' : 'pages'}).`,
      tags: 'Edited',
      status: 'Unread',
      rating: '—',
      dateAdded: new Date().toISOString().slice(0, 10),
      lastRead: '',
      lastPage: 0,
      totalPages: built.totalPages,
      progress: '0%',
      fileName: built.fileName,
      fileSize: built.fileSize,
      thumbnail: built.thumbnail,
      coverImage: '',
      usePixelCover: false,
      coverTone: 'pink',
      coverFrame: 'classic',
      bookmarks: [],
      pageNotes: [],
    })
    onSaveEditedPdf?.([record])
  }

  async function handleDownloadEditedPdf() {
    if (busy || pages.length === 0) return
    setBusy(true)
    setError('')
    setStatusMsg('')
    try {
      const built = await buildEditedPdf({
        pages,
        sourcesMap: sourcesRef.current,
        title,
        author,
        onProgress: (p) => setProgress(p),
      })
      const exported = await triggerBlobDownload(built.blob, built.fileName)
      if (!exported?.cancelled) {
        const verb =
          exported?.method === 'capacitor-share'
            ? 'Ready to save/share'
            : exported?.method === 'capacitor-documents'
              ? 'Saved'
              : 'Downloaded'
        setStatusMsg(`${verb} "${built.fileName}" (${formatPdfFileSize(built.fileSize)}).`)
      }
    } catch (err) {
      setError(err?.message || 'Could not build the edited PDF.')
    } finally {
      setBusy(false)
      setProgress({ percent: 0, label: '' })
    }
  }

  async function handleSaveEditedToLibrary() {
    if (busy || pages.length === 0) return
    setBusy(true)
    setError('')
    setStatusMsg('')
    try {
      const built = await buildEditedPdf({
        pages,
        sourcesMap: sourcesRef.current,
        title,
        author,
        onProgress: (p) => setProgress(p),
      })
      await saveResultToPdfLibrary(built, {
        overwriteId: overwriteOriginal && openedLibraryPdfId ? openedLibraryPdfId : null,
      })
      setStatusMsg(
        overwriteOriginal && openedLibraryPdfId
          ? `Updated "${built.title}" in your PDF Library!`
          : `Saved "${built.title}" to your PDF Library!`,
      )
    } catch (err) {
      setError(err?.message || 'Could not save the edited PDF to your Library.')
    } finally {
      setBusy(false)
      setProgress({ percent: 0, label: '' })
    }
  }

  async function handleExtractSelected() {
    const picked = pages.filter((p) => selectedIds.includes(p.id))
    if (busy || picked.length === 0) return
    setBusy(true)
    setError('')
    setStatusMsg('')
    setExtractedResult(null)
    try {
      const built = await buildEditedPdf({
        pages: picked,
        sourcesMap: sourcesRef.current,
        title: `${title || 'Document'} (Extracted)`,
        author,
        onProgress: (p) => setProgress(p),
      })
      setExtractedResult({ ...built, saved: false })
      setStatusMsg(
        `Extracted ${picked.length} ${picked.length === 1 ? 'page' : 'pages'} into a new PDF!`,
      )
    } catch (err) {
      setError(err?.message || 'Could not extract selected pages.')
    } finally {
      setBusy(false)
      setProgress({ percent: 0, label: '' })
    }
  }

  async function handleSaveExtractedToLibrary() {
    if (!extractedResult || busy) return
    setBusy(true)
    setError('')
    try {
      await saveResultToPdfLibrary(extractedResult)
      setExtractedResult((prev) => (prev ? { ...prev, saved: true } : prev))
      setStatusMsg(`Saved "${extractedResult.title}" to your PDF Library!`)
    } catch (err) {
      setError(err?.message || 'Could not save extracted PDF to Library.')
    } finally {
      setBusy(false)
    }
  }

  const activeAnnotations = activePage?.annotations || []
  const selectedAnnot = activeAnnotations.find((a) => a.id === selectedAnnotId) || null

  // ---- EMPTY / OPEN PDF SCREEN ----
  if (pages.length === 0) {
    return (
      <div className="pdfed-panel">
        <div className="convert-grid">
          <div className="convert-card">
            <div className="convert-card-head">
              <h3>Upload a PDF to Edit</h3>
            </div>
            <div
              className={`convert-dropzone${dragOverOpen ? ' is-drag-over' : ''}`}
              onDragOver={(e) => {
                e.preventDefault()
                if (!busy) setDragOverOpen(true)
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget)) setDragOverOpen(false)
              }}
              onDrop={(e) => {
                e.preventDefault()
                setDragOverOpen(false)
                const f = e.dataTransfer?.files?.[0]
                if (f) handleOpenPdf({ file: f })
              }}
            >
              <label className={`pixel-btn upload-btn${busy ? ' is-busy' : ''}`}>
                {busy ? 'Opening…' : '↑ Choose .pdf File'}
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  className="sr-only"
                  disabled={busy}
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    e.target.value = ''
                    if (f) handleOpenPdf({ file: f })
                  }}
                />
              </label>
              <p className="muted convert-drop-hint">
                Reorder, rotate, delete, extract, merge pages, or add pastel highlights, text boxes &amp; freehand notes.
              </p>
            </div>
          </div>

          <div className="convert-card">
            <div className="convert-card-head">
              <h3>Open from PDF Library</h3>
            </div>
            <div className="convert-lib-picker">
              {pdfLibrary.length === 0 ? (
                <p className="muted">
                  No PDFs in your PDF Library yet. Upload a .pdf on the left or add PDFs in Library → PDFs.
                </p>
              ) : (
                <>
                  <label className="book-edit-field">
                    <span className="muted">Choose a PDF from your Library</span>
                    <select
                      className="pixel-select"
                      disabled={busy}
                      value={libraryPickId}
                      onChange={(e) => setLibraryPickId(e.target.value)}
                    >
                      <option value="">— Select a PDF —</option>
                      {pdfLibrary.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.title}
                          {item.totalPages ? ` (${item.totalPages}p)` : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    className="pixel-btn"
                    disabled={busy || !libraryPickId}
                    onClick={() => {
                      const target = pdfLibrary.find((p) => p.id === libraryPickId)
                      if (target) handleOpenPdf({ libraryPdf: target })
                    }}
                  >
                    ✎ Open in PDF Editor
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        {busy && (
          <div className="convert-progress-box" role="status" aria-live="polite">
            <div className="convert-progress-head">
              <strong>{progress.label || 'Opening PDF…'}</strong>
              <span className="tag">{Math.round(progress.percent || 0)}%</span>
            </div>
            <div className="goal-track convert-pixel-track">
              <div
                className="goal-fill convert-pixel-fill"
                style={{ width: `${Math.min(100, Math.max(4, Math.round(progress.percent || 0)))}%` }}
              />
            </div>
          </div>
        )}

        {error && (
          <div className="convert-error-box" role="alert">
            <strong>PDF Editor Error:</strong> {error}
          </div>
        )}
      </div>
    )
  }

  // ---- ACTIVE PDF EDITOR WORKSPACE ----
  return (
    <div className="pdfed-panel">
      {/* Metadata & Primary Save Toolbar */}
      <div className="pdfed-top-bar">
        <div className="pdfed-meta-fields">
          <label className="pdfed-meta-field">
            <span className="muted control-caption">Title</span>
            <input
              type="text"
              className="pixel-input"
              aria-label="PDF Title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Document title"
            />
          </label>
          <label className="pdfed-meta-field">
            <span className="muted control-caption">Author</span>
            <input
              type="text"
              className="pixel-input"
              aria-label="PDF Author"
              value={author}
              onChange={(e) => setAuthor(e.target.value)}
              placeholder="Author name"
            />
          </label>
        </div>

        <div className="tool-group pdfed-top-actions">
          <button
            type="button"
            className="pixel-btn shelf-compact-btn"
            aria-expanded={mergeOpen}
            aria-pressed={mergeOpen}
            disabled={busy}
            onClick={() => setMergeOpen((v) => !v)}
          >
            + Merge PDF
          </button>
          <button
            type="button"
            className="pixel-btn shelf-compact-btn"
            disabled={undoStack.length === 0 || busy}
            title="Undo last edit (Ctrl+Z)"
            onClick={handleUndo}
          >
            ↩ Undo{undoStack.length > 0 ? ` (${undoStack.length})` : ''}
          </button>
          <button
            type="button"
            className="pixel-btn shelf-compact-btn"
            disabled={busy}
            onClick={handleDownloadEditedPdf}
          >
            ↓ Download Edited PDF
          </button>
          <button
            type="button"
            className="pixel-btn shelf-compact-btn"
            disabled={busy}
            onClick={handleSaveEditedToLibrary}
          >
            ♥ Save to PDF Library
          </button>
          <button
            type="button"
            className="pixel-btn shelf-compact-btn"
            disabled={busy}
            onClick={clearOpenDocument}
          >
            × Close PDF
          </button>
        </div>
      </div>

      {openedLibraryPdfId && (
        <label className="pdfed-overwrite-row">
          <input
            type="checkbox"
            checked={overwriteOriginal}
            onChange={(e) => setOverwriteOriginal(e.target.checked)}
          />
          <span className="muted">
            Overwrite original PDF in Library when saving (unchecked creates a new edited copy)
          </span>
        </label>
      )}

      {/* Collapsible Merge PDF Strip */}
      {mergeOpen && (
        <div className="pdfed-merge-bar">
          <strong>Merge Another PDF (appends pages to the end):</strong>
          <div className="tool-group">
            <label className={`pixel-btn mini-btn upload-btn${busy ? ' is-busy' : ''}`}>
              ↑ Upload .pdf to Merge
              <input
                type="file"
                accept="application/pdf,.pdf"
                className="sr-only"
                disabled={busy}
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  e.target.value = ''
                  if (f) handleMergePdf({ file: f })
                }}
              />
            </label>
            {pdfLibrary.length > 0 && (
              <>
                <select
                  className="pixel-select pdfed-merge-select"
                  aria-label="Choose Library PDF to merge"
                  disabled={busy}
                  value={mergeLibraryId}
                  onChange={(e) => setMergeLibraryId(e.target.value)}
                >
                  <option value="">Or pick from PDF Library…</option>
                  {pdfLibrary.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title}
                      {item.totalPages ? ` (${item.totalPages}p)` : ''}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="pixel-btn mini-btn"
                  disabled={busy || !mergeLibraryId}
                  onClick={() => {
                    const target = pdfLibrary.find((p) => p.id === mergeLibraryId)
                    if (target) handleMergePdf({ libraryPdf: target })
                  }}
                >
                  + Append
                </button>
              </>
            )}
            <button
              type="button"
              className="pixel-btn mini-btn"
              onClick={() => setMergeOpen(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {busy && (
        <div className="convert-progress-box" role="status" aria-live="polite">
          <div className="convert-progress-head">
            <strong>{progress.label || 'Processing PDF…'}</strong>
            <span className="tag">{Math.round(progress.percent || 0)}%</span>
          </div>
          <div className="goal-track convert-pixel-track">
            <div
              className="goal-fill convert-pixel-fill"
              style={{ width: `${Math.min(100, Math.max(4, Math.round(progress.percent || 0)))}%` }}
            />
          </div>
        </div>
      )}

      {error && (
        <div className="convert-error-box" role="alert">
          <strong>Notice:</strong> {error}
        </div>
      )}

      {statusMsg && (
        <div className="pdfed-status-banner">
          <span>♥ {statusMsg}</span>
          {statusMsg.includes('PDF Library') && onOpenPdfLibrary && (
            <button type="button" className="pixel-btn mini-btn" onClick={onOpenPdfLibrary}>
              Open PDF Library →
            </button>
          )}
        </div>
      )}

      {extractedResult && (
        <div className="pdfed-extract-banner">
          <div>
            <strong>Extracted PDF Ready:</strong> {extractedResult.title} (
            {extractedResult.totalPages}{' '}
            {extractedResult.totalPages === 1 ? 'page' : 'pages'} ·{' '}
            {formatPdfFileSize(extractedResult.fileSize)})
          </div>
          <div className="tool-group">
            <button
              type="button"
              className="pixel-btn mini-btn"
              onClick={() => {
                triggerBlobDownload(extractedResult.blob, extractedResult.fileName).catch((err) => {
                  setError(err?.message || 'Could not export the extracted PDF.')
                })
              }}
            >
              ↓ Download Extracted
            </button>
            <button
              type="button"
              className="pixel-btn mini-btn"
              disabled={extractedResult.saved || busy}
              onClick={handleSaveExtractedToLibrary}
            >
              {extractedResult.saved ? '♥ Saved to PDF Library' : '♥ Save Extracted to Library'}
            </button>
            <button
              type="button"
              className="pixel-btn mini-btn"
              aria-label="Dismiss extracted PDF banner"
              onClick={() => setExtractedResult(null)}
            >
              ×
            </button>
          </div>
        </div>
      )}

      {/* Main Two-Pane Workspace: Page Manager + Live Annotation Canvas */}
      <div className="pdfed-workspace">
        {/* LEFT: Page Manager */}
        <aside className="pdfed-page-manager" aria-label="PDF Page Manager">
          <div className="pdfed-pm-head">
            <strong>Pages ({pages.length})</strong>
            <div className="tool-group pdfed-pm-select-actions">
              <button
                type="button"
                className="pixel-btn mini-btn"
                onClick={() =>
                  setSelectedIds(
                    selectedIds.length === pages.length ? [] : pages.map((p) => p.id),
                  )
                }
              >
                {selectedIds.length === pages.length ? 'Unselect All' : 'Select All'}
              </button>
              <button
                type="button"
                className="pixel-btn mini-btn"
                disabled={selectedIds.length === 0 || busy}
                title="Extract checked pages into a brand-new PDF"
                onClick={handleExtractSelected}
              >
                ✦ Extract ({selectedIds.length})
              </button>
            </div>
          </div>

          <div className="pdfed-thumb-list">
            {pages.map((pg, idx) => {
              const isCurrent = pg.id === activePage?.id
              const isChecked = selectedIds.includes(pg.id)
              const annotCount = pg.annotations?.length || 0
              return (
                <div
                  key={pg.id}
                  className={`pdfed-thumb-card${isCurrent ? ' active' : ''}${draggingPageId === pg.id ? ' is-dragging' : ''}${dragTargetPageId === pg.id ? ' is-drag-over' : ''}`}
                  draggable
                  onDragStart={(e) => {
                    setDraggingPageId(pg.id)
                    e.dataTransfer.effectAllowed = 'move'
                    e.dataTransfer.setData('text/plain', pg.id)
                  }}
                  onDragOver={(e) => {
                    e.preventDefault()
                    if (draggingPageId && draggingPageId !== pg.id) {
                      setDragTargetPageId(pg.id)
                    }
                  }}
                  onDragLeave={() => {
                    if (dragTargetPageId === pg.id) setDragTargetPageId(null)
                  }}
                  onDrop={(e) => {
                    e.preventDefault()
                    const srcId = draggingPageId || e.dataTransfer.getData('text/plain')
                    reorderPageToTarget(srcId, pg.id)
                    setDraggingPageId(null)
                    setDragTargetPageId(null)
                  }}
                  onDragEnd={() => {
                    setDraggingPageId(null)
                    setDragTargetPageId(null)
                  }}
                >
                  <div className="pdfed-thumb-top">
                    <label className="pdfed-thumb-check">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        aria-label={`Select page ${idx + 1} for extraction`}
                        onChange={() => togglePageSelected(pg.id)}
                      />
                      <span>Page {idx + 1}</span>
                    </label>
                    <div className="pdfed-thumb-badges">
                      {pg.rotation !== 0 && <span className="tag">{pg.rotation}°</span>}
                      {annotCount > 0 && <span className="tag">✎ {annotCount}</span>}
                    </div>
                  </div>

                  <button
                    type="button"
                    className="pdfed-thumb-btn"
                    onClick={() => {
                      setActivePageId(pg.id)
                      setSelectedAnnotId(null)
                    }}
                  >
                    {pg.thumbnail ? (
                      <img
                        src={pg.thumbnail}
                        alt={`Page ${idx + 1} thumbnail`}
                        className="pdfed-thumb-img"
                        style={
                          pg.rotation
                            ? { transform: `rotate(${pg.rotation}deg)` }
                            : undefined
                        }
                        draggable={false}
                      />
                    ) : (
                      <span className="muted">Page {idx + 1}</span>
                    )}
                  </button>

                  <div className="pdfed-thumb-actions">
                    <button
                      type="button"
                      className="pixel-btn mini-btn"
                      disabled={idx === 0}
                      title="Move page up"
                      aria-label={`Move page ${idx + 1} up`}
                      onClick={() => movePage(pg.id, -1)}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className="pixel-btn mini-btn"
                      disabled={idx === pages.length - 1}
                      title="Move page down"
                      aria-label={`Move page ${idx + 1} down`}
                      onClick={() => movePage(pg.id, 1)}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      className="pixel-btn mini-btn"
                      title="Rotate 90° clockwise"
                      aria-label={`Rotate page ${idx + 1} 90 degrees`}
                      onClick={() => rotatePage(pg.id, 90)}
                    >
                      ↻
                    </button>
                    <button
                      type="button"
                      className="pixel-btn mini-btn danger-btn"
                      disabled={pages.length <= 1}
                      title="Delete page"
                      aria-label={`Delete page ${idx + 1}`}
                      onClick={() => deletePage(pg.id)}
                    >
                      ×
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </aside>

        {/* RIGHT: Live Preview & Annotation Studio */}
        <section className="pdfed-stage-col" aria-label="Page Preview and Annotations">
          <div className="pdfed-annot-toolbar">
            <div className="btn-segment" role="group" aria-label="Annotation tool">
              <button
                type="button"
                className="pixel-btn"
                aria-pressed={tool === 'select'}
                onClick={() => setTool('select')}
              >
                ✥ Select
              </button>
              <button
                type="button"
                className="pixel-btn"
                aria-pressed={tool === 'text'}
                onClick={() => setTool('text')}
              >
                T Text Box
              </button>
              <button
                type="button"
                className="pixel-btn"
                aria-pressed={tool === 'highlight'}
                onClick={() => setTool('highlight')}
              >
                🖍 Highlight
              </button>
              <button
                type="button"
                className="pixel-btn"
                aria-pressed={tool === 'draw'}
                onClick={() => setTool('draw')}
              >
                ✎ Draw
              </button>
            </div>

            {(tool === 'highlight' || selectedAnnot?.type === 'highlight') && (
              <div className="pdfed-swatch-group" role="group" aria-label="Pastel highlight colors">
                {PDF_HIGHLIGHT_SWATCHES.map((sw) => {
                  const activeHex =
                    selectedAnnot?.type === 'highlight' ? selectedAnnot.color : highlightColor
                  return (
                    <button
                      key={sw.id}
                      type="button"
                      className={`hl-swatch${activeHex === sw.hex ? ' active' : ''}`}
                      style={{ backgroundColor: sw.hex }}
                      title={sw.label}
                      aria-label={`Highlight ${sw.label}`}
                      onClick={() => {
                        setHighlightColor(sw.hex)
                        if (selectedAnnot?.type === 'highlight') {
                          updateAnnotation(selectedAnnot.id, { color: sw.hex }, { recordUndo: true })
                        }
                      }}
                    />
                  )
                })}
              </div>
            )}

            {(tool === 'text' ||
              tool === 'draw' ||
              selectedAnnot?.type === 'text') && (
              <div className="pdfed-swatch-group" role="group" aria-label="Ink color">
                {PDF_INK_SWATCHES.map((sw) => {
                  const activeHex =
                    selectedAnnot?.type === 'text' ? selectedAnnot.color : inkColor
                  return (
                    <button
                      key={sw.id}
                      type="button"
                      className={`hl-swatch${activeHex === sw.hex ? ' active' : ''}`}
                      style={{ backgroundColor: sw.hex }}
                      title={sw.label}
                      aria-label={`Ink ${sw.label}`}
                      onClick={() => {
                        setInkColor(sw.hex)
                        if (selectedAnnot?.type === 'text') {
                          updateAnnotation(selectedAnnot.id, { color: sw.hex }, { recordUndo: true })
                        }
                      }}
                    />
                  )
                })}
              </div>
            )}

            {(tool === 'text' || selectedAnnot?.type === 'text') && (
              <div className="btn-segment" role="group" aria-label="Text size">
                <button
                  type="button"
                  className="pixel-btn"
                  aria-label="Smaller text"
                  onClick={() => {
                    const cur = selectedAnnot?.type === 'text' ? selectedAnnot.fontSize : textFontSize
                    const next = Math.max(10, cur - 2)
                    setTextFontSize(next)
                    if (selectedAnnot?.type === 'text') {
                      updateAnnotation(selectedAnnot.id, { fontSize: next }, { recordUndo: true })
                    }
                  }}
                >
                  A-
                </button>
                <span className="pdfed-size-readout">
                  {selectedAnnot?.type === 'text' ? selectedAnnot.fontSize : textFontSize}px
                </span>
                <button
                  type="button"
                  className="pixel-btn"
                  aria-label="Larger text"
                  onClick={() => {
                    const cur = selectedAnnot?.type === 'text' ? selectedAnnot.fontSize : textFontSize
                    const next = Math.min(34, cur + 2)
                    setTextFontSize(next)
                    if (selectedAnnot?.type === 'text') {
                      updateAnnotation(selectedAnnot.id, { fontSize: next }, { recordUndo: true })
                    }
                  }}
                >
                  A+
                </button>
              </div>
            )}

            {tool === 'draw' && (
              <div className="btn-segment" role="group" aria-label="Pen thickness">
                {PDF_STROKE_WIDTHS.map((sw) => (
                  <button
                    key={sw.id}
                    type="button"
                    className="pixel-btn"
                    aria-pressed={strokeWidth === sw.value}
                    onClick={() => setStrokeWidth(sw.value)}
                  >
                    {sw.label}
                  </button>
                ))}
              </div>
            )}

            <div className="pdfed-toolbar-right">
              {activePage && (
                <button
                  type="button"
                  className="pixel-btn mini-btn"
                  title="Rotate current page 90° clockwise"
                  onClick={() => rotatePage(activePage.id, 90)}
                >
                  ↻ 90°
                </button>
              )}
              {activeAnnotations.length > 0 && (
                <button
                  type="button"
                  className="pixel-btn mini-btn"
                  onClick={clearActivePageAnnotations}
                >
                  <PixelBin /> Clear Page ({activeAnnotations.length})
                </button>
              )}
            </div>
          </div>

          <p className="muted pdfed-tool-tip">
            {tool === 'text' && 'Click anywhere on the page below to add an editable text box.'}
            {tool === 'highlight' && 'Click and drag across the page to add a pastel highlight rectangle.'}
            {tool === 'draw' && 'Click and drag on the page to draw freehand ink notes.'}
            {tool === 'select' &&
              `Editing Page ${activePageIndex + 1} of ${pages.length}. Click any text box or highlight to drag, edit, or delete it.`}
          </p>

          <div ref={stageWrapRef} className="pdfed-canvas-stage">
            <div
              className="pdfed-canvas-frame"
              style={{ width: `${canvasDims.cssWidth}px`, height: `${canvasDims.cssHeight}px` }}
            >
              <canvas ref={canvasRef} className="pdf-page-canvas" />

              <div
                ref={overlayRef}
                className={`pdfed-annot-overlay tool-${tool}`}
                onPointerDown={handleOverlayPointerDown}
                onPointerMove={handleOverlayPointerMove}
                onPointerUp={handleOverlayPointerUp}
                onPointerCancel={handleOverlayPointerUp}
              >
                {/* Freehand SVG strokes + live drag highlight */}
                <svg
                  className="pdfed-annot-svg"
                  viewBox={`0 0 ${canvasDims.cssWidth} ${canvasDims.cssHeight}`}
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  {activeAnnotations
                    .filter((a) => a.type === 'draw')
                    .map((st) => (
                      <polyline
                        key={st.id}
                        fill="none"
                        stroke={st.color}
                        strokeWidth={st.strokeWidth || 3}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        opacity="0.92"
                        points={(st.points || [])
                          .map(
                            (p) =>
                              `${(p.x * canvasDims.cssWidth).toFixed(1)},${(p.y * canvasDims.cssHeight).toFixed(1)}`,
                          )
                          .join(' ')}
                      />
                    ))}
                  {draftStroke && (
                    <polyline
                      fill="none"
                      stroke={draftStroke.color}
                      strokeWidth={draftStroke.strokeWidth || 3}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      opacity="0.92"
                      points={draftStroke.points
                        .map(
                          (p) =>
                            `${(p.x * canvasDims.cssWidth).toFixed(1)},${(p.y * canvasDims.cssHeight).toFixed(1)}`,
                        )
                        .join(' ')}
                    />
                  )}
                  {draftHighlight && (
                    <rect
                      x={draftHighlight.x * canvasDims.cssWidth}
                      y={draftHighlight.y * canvasDims.cssHeight}
                      width={draftHighlight.w * canvasDims.cssWidth}
                      height={draftHighlight.h * canvasDims.cssHeight}
                      fill={draftHighlight.color}
                      fillOpacity="0.45"
                      stroke={draftHighlight.color}
                      strokeWidth="1.5"
                    />
                  )}
                </svg>

                {/* Pastel Highlight Rectangles */}
                {activeAnnotations
                  .filter((a) => a.type === 'highlight')
                  .map((hl) => {
                    const isSel = selectedAnnotId === hl.id
                    return (
                      <div
                        key={hl.id}
                        className={`pdf-annot-hl-box${isSel ? ' selected' : ''}`}
                        style={{
                          left: `${hl.x * 100}%`,
                          top: `${hl.y * 100}%`,
                          width: `${hl.w * 100}%`,
                          height: `${hl.h * 100}%`,
                          backgroundColor: hl.color,
                        }}
                        onPointerDown={(e) => startMoveAnnotation(e, hl)}
                      >
                        {isSel && (
                          <button
                            type="button"
                            className="pdf-annot-del"
                            aria-label="Delete highlight"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={() => deleteAnnotation(hl.id)}
                          >
                            ×
                          </button>
                        )}
                      </div>
                    )
                  })}

                {/* Editable Text Boxes */}
                {activeAnnotations
                  .filter((a) => a.type === 'text')
                  .map((tb) => {
                    const isSel = selectedAnnotId === tb.id
                    return (
                      <div
                        key={tb.id}
                        className={`pdf-annot-textbox${isSel ? ' selected' : ''}`}
                        style={{
                          left: `${tb.x * 100}%`,
                          top: `${tb.y * 100}%`,
                          width: `${(tb.w || 0.3) * 100}%`,
                        }}
                        onClick={(e) => {
                          e.stopPropagation()
                          setSelectedAnnotId(tb.id)
                        }}
                      >
                        <div
                          className="pdf-annot-drag-bar"
                          title="Drag to move text box"
                          onPointerDown={(e) => startMoveAnnotation(e, tb)}
                        >
                          <span>⋮⋮</span>
                          <button
                            type="button"
                            className="pdf-annot-del"
                            aria-label="Delete text box"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={() => deleteAnnotation(tb.id)}
                          >
                            ×
                          </button>
                        </div>
                        <textarea
                          className="pdf-annot-textarea"
                          rows={2}
                          aria-label="PDF text annotation"
                          style={{
                            color: tb.color,
                            fontSize: `${Math.round((tb.fontSize || 16) * (canvasDims.cssWidth / 620))}px`,
                          }}
                          value={tb.text}
                          onFocus={() => setSelectedAnnotId(tb.id)}
                          onChange={(e) =>
                            updateAnnotation(tb.id, { text: e.target.value }, { recordUndo: false })
                          }
                        />
                      </div>
                    )
                  })}
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}
