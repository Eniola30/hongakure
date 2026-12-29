import { useEffect, useMemo, useRef, useState } from 'react'
import { PixelPicker } from './FontPicker.jsx'
import {
  PixelBin,
  PixelBookmark,
  PixelFullscreenIcon,
  PixelNotebook,
  PixelPencil,
} from './icons.jsx'
import { PixelWindow } from './PixelWindow.jsx'
import { openPdfDocumentFromSource, triggerPdfDownload } from './pdfEngine.js'
import { computePdfProgress, loadPdfFileRecord } from './storage.js'

const PDF_VIEWER_PREFS_KEY = 'pink-reader-pdf-prefs'

export const PDF_PAGE_COLORS = [
  { id: 'original', label: 'Original', swatch: '#ffffff' },
  { id: 'ivory', label: 'Warm Ivory', swatch: '#f6ebd7' },
  { id: 'blush', label: 'Blush Pink', swatch: '#fce8f1' },
  { id: 'tan', label: 'Soft Tan', swatch: '#e2d0be' },
  { id: 'night', label: 'Dark Night', swatch: '#1e161c' },
]

function loadPdfViewerPrefs() {
  try {
    const raw = localStorage.getItem(PDF_VIEWER_PREFS_KEY)
    const parsed = raw ? JSON.parse(raw) : {}
    return {
      pageColor: PDF_PAGE_COLORS.some((c) => c.id === parsed.pageColor)
        ? parsed.pageColor
        : 'original',
      fitMode: parsed.fitMode === 'manual' ? 'manual' : 'width',
      zoom: Math.min(2.5, Math.max(0.5, Number(parsed.zoom) || 1)),
    }
  } catch {
    return { pageColor: 'original', fitMode: 'width', zoom: 1 }
  }
}

function savePdfViewerPrefs(prefs) {
  try {
    localStorage.setItem(PDF_VIEWER_PREFS_KEY, JSON.stringify(prefs))
  } catch {
    /* Ignore storage restrictions. */
  }
}

const uid = (prefix) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`

export function PdfViewer({ pdf, onBack, onUpdatePdf }) {
  const [prefs, setPrefs] = useState(loadPdfViewerPrefs)
  const [fullscreen, setFullscreen] = useState(false)
  const [sidePanel, setSidePanel] = useState(null) // 'bookmarks' | 'notes' | null
  const [pageNum, setPageNum] = useState(() => Math.max(1, Number(pdf?.lastPage) || 1))
  const [pageInput, setPageInput] = useState(() => String(Math.max(1, Number(pdf?.lastPage) || 1)))
  const [numPages, setNumPages] = useState(() => Math.max(0, Number(pdf?.totalPages) || 0))
  const [loadingDoc, setLoadingDoc] = useState(true)
  const [renderingPage, setRenderingPage] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [stageWidth, setStageWidth] = useState(720)
  const [computedScale, setComputedScale] = useState(1)
  const [noteDraft, setNoteDraft] = useState('')
  const [noteScope, setNoteScope] = useState('page') // 'page' | 'all'
  const [noteFilter, setNoteFilter] = useState('all') // 'page' | 'all'
  const [editingNoteId, setEditingNoteId] = useState(null)
  const [editingNoteText, setEditingNoteText] = useState('')
  const [bookmarkLabelDraft, setBookmarkLabelDraft] = useState('')

  const pdfDocRef = useRef(null)
  const fileRecordRef = useRef(null)
  const canvasRef = useRef(null)
  const stageRef = useRef(null)
  const renderTaskRef = useRef(null)
  const onUpdateRef = useRef(onUpdatePdf)
  onUpdateRef.current = onUpdatePdf

  function updatePrefs(patch) {
    setPrefs((prev) => {
      const next = { ...prev, ...patch }
      savePdfViewerPrefs(next)
      return next
    })
  }

  // Track stage container width for Fit Width scaling
  useEffect(() => {
    const el = stageRef.current
    if (!el || typeof ResizeObserver === 'undefined') return undefined
    const updateWidth = () => {
      const w = Math.max(240, Math.floor(el.clientWidth - 28))
      setStageWidth(w)
    }
    updateWidth()
    const obs = new ResizeObserver(updateWidth)
    obs.observe(el)
    return () => obs.disconnect()
  }, [sidePanel, fullscreen])

  // Load PDF binary from IndexedDB and initialize pdf.js document
  useEffect(() => {
    let active = true
    let handle = null
    setLoadingDoc(true)
    setLoadError('')

    async function loadDoc() {
      try {
        const record = await loadPdfFileRecord(pdf.id)
        if (!active) return
        if (!record?.pdfData) {
          setLoadError(
            'The PDF file data was not found on this device. Sync from Google Drive or re-upload the file.',
          )
          setLoadingDoc(false)
          return
        }
        fileRecordRef.current = record
        handle = await openPdfDocumentFromSource(record.pdfData)
        if (!active) {
          handle.destroy()
          return
        }
        pdfDocRef.current = handle.pdfDoc
        const total = Math.max(1, Number(handle.pdfDoc.numPages) || 1)
        setNumPages(total)
        const clampedStart = Math.min(total, Math.max(1, Number(pdf.lastPage) || 1))
        setPageNum(clampedStart)
        setPageInput(String(clampedStart))
        setLoadingDoc(false)

        if (total !== pdf.totalPages) {
          onUpdateRef.current(pdf.id, {
            totalPages: total,
            lastPage: clampedStart,
            progress: computePdfProgress(clampedStart, total),
          })
        }
      } catch (err) {
        if (!active) return
        setLoadError(err?.message || 'Could not open this PDF document.')
        setLoadingDoc(false)
      }
    }

    loadDoc()
    return () => {
      active = false
      try {
        renderTaskRef.current?.cancel?.()
      } catch {
        /* Ignore render cancel errors. */
      }
      pdfDocRef.current = null
      handle?.destroy?.()
    }
  }, [pdf.id])

  // Persist reading progress whenever current page changes
  useEffect(() => {
    if (loadingDoc || numPages <= 0) return
    const clamped = Math.min(numPages, Math.max(1, pageNum))
    const today = new Date().toISOString().slice(0, 10)
    const nextProgress = computePdfProgress(clamped, numPages)
    const nextStatus =
      clamped >= numPages
        ? 'Finished'
        : pdf.status === 'Unread' || pdf.status === 'Finished'
          ? 'Reading'
          : pdf.status

    onUpdateRef.current(pdf.id, {
      lastPage: clamped,
      totalPages: numPages,
      progress: nextProgress,
      lastRead: today,
      status: nextStatus,
    })
  }, [pageNum, numPages, loadingDoc, pdf.id])

  // Render current page onto crisp high-DPI canvas
  useEffect(() => {
    const doc = pdfDocRef.current
    const canvas = canvasRef.current
    if (loadingDoc || !doc || !canvas || numPages <= 0) return undefined

    let cancelled = false
    let pageObj = null

    async function renderCurrentPage() {
      try {
        if (renderTaskRef.current) {
          try {
            renderTaskRef.current.cancel()
          } catch {
            /* Ignore cancel error. */
          }
          renderTaskRef.current = null
        }

        setRenderingPage(true)
        const safePage = Math.min(numPages, Math.max(1, pageNum))
        pageObj = await doc.getPage(safePage)
        if (cancelled) return

        const baseViewport = pageObj.getViewport({ scale: 1 })
        const fitScale = Math.min(2.2, Math.max(0.35, stageWidth / Math.max(1, baseViewport.width)))
        const cssScale = prefs.fitMode === 'width' ? fitScale : prefs.zoom
        setComputedScale(cssScale)

        const viewport = pageObj.getViewport({ scale: cssScale })
        const dpr = Math.min(window.devicePixelRatio || 1, 2.25)

        canvas.width = Math.max(1, Math.floor(viewport.width * dpr))
        canvas.height = Math.max(1, Math.floor(viewport.height * dpr))
        canvas.style.width = `${Math.floor(viewport.width)}px`
        canvas.style.height = `${Math.floor(viewport.height)}px`

        const task = pageObj.render({
          canvas,
          viewport,
          transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
          background: '#ffffff',
        })
        renderTaskRef.current = task
        await task.promise
        if (!cancelled) {
          renderTaskRef.current = null
          setRenderingPage(false)
        }
      } catch (err) {
        if (err?.name === 'RenderingCancelledException' || cancelled) return
        setRenderingPage(false)
      } finally {
        try {
          pageObj?.cleanup?.()
        } catch {
          /* Ignore cleanup errors. */
        }
      }
    }

    renderCurrentPage()
    return () => {
      cancelled = true
      try {
        renderTaskRef.current?.cancel?.()
      } catch {
        /* Ignore cancel errors. */
      }
    }
  }, [pageNum, numPages, loadingDoc, prefs.fitMode, prefs.zoom, stageWidth])

  // Keyboard page navigation & zoom
  useEffect(() => {
    const onKeyDown = (event) => {
      const tag = event.target?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || event.target?.isContentEditable) {
        return
      }
      if (event.key === 'ArrowRight' || event.key === 'PageDown') {
        event.preventDefault()
        goToPage(pageNum + 1)
      } else if (event.key === 'ArrowLeft' || event.key === 'PageUp') {
        event.preventDefault()
        goToPage(pageNum - 1)
      } else if (event.key === 'Escape' && fullscreen) {
        setFullscreen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [pageNum, numPages, fullscreen])

  function goToPage(target) {
    if (numPages <= 0) return
    const next = Math.min(numPages, Math.max(1, Math.floor(Number(target) || 1)))
    setPageNum(next)
    setPageInput(String(next))
    stageRef.current?.scrollTo?.({ top: 0, behavior: 'smooth' })
  }

  function handlePageInputSubmit(event) {
    event.preventDefault()
    goToPage(pageInput)
  }

  function stepZoom(delta) {
    const base = prefs.fitMode === 'width' ? computedScale : prefs.zoom
    const next = Math.round(Math.min(2.5, Math.max(0.5, base + delta)) * 100) / 100
    updatePrefs({ fitMode: 'manual', zoom: next })
  }

  const bookmarks = Array.isArray(pdf.bookmarks) ? pdf.bookmarks : []
  const pageNotes = Array.isArray(pdf.pageNotes) ? pdf.pageNotes : []
  const currentBookmark = bookmarks.find((b) => b.page === pageNum) || null

  const sortedBookmarks = useMemo(
    () => [...bookmarks].sort((a, b) => a.page - b.page || a.createdAt - b.createdAt),
    [bookmarks],
  )

  const visibleNotes = useMemo(() => {
    const filtered =
      noteFilter === 'page' ? pageNotes.filter((n) => n.page === pageNum) : pageNotes
    return [...filtered].sort((a, b) => b.updatedAt - a.updatedAt)
  }, [pageNotes, noteFilter, pageNum])

  function handleToggleBookmark() {
    if (currentBookmark) {
      onUpdatePdf(pdf.id, {
        bookmarks: bookmarks.filter((b) => b.id !== currentBookmark.id),
      })
      return
    }
    const label = bookmarkLabelDraft.trim() || `Page ${pageNum}`
    onUpdatePdf(pdf.id, {
      bookmarks: [
        ...bookmarks,
        { id: uid('pdfbm'), page: pageNum, label, createdAt: Date.now() },
      ],
    })
    setBookmarkLabelDraft('')
  }

  function handleAddBookmarkFromPanel(event) {
    event.preventDefault()
    const label = bookmarkLabelDraft.trim() || `Page ${pageNum}`
    const existing = bookmarks.find((b) => b.page === pageNum)
    if (existing) {
      onUpdatePdf(pdf.id, {
        bookmarks: bookmarks.map((b) => (b.id === existing.id ? { ...b, label } : b)),
      })
    } else {
      onUpdatePdf(pdf.id, {
        bookmarks: [
          ...bookmarks,
          { id: uid('pdfbm'), page: pageNum, label, createdAt: Date.now() },
        ],
      })
    }
    setBookmarkLabelDraft('')
  }

  function handleDeleteBookmark(id) {
    onUpdatePdf(pdf.id, {
      bookmarks: bookmarks.filter((b) => b.id !== id),
    })
  }

  function handleAddNote(event) {
    event.preventDefault()
    const clean = noteDraft.trim()
    if (!clean) return
    const now = Date.now()
    const targetPage = noteScope === 'page' ? pageNum : 0
    onUpdatePdf(pdf.id, {
      pageNotes: [
        { id: uid('pdfnote'), page: targetPage, text: clean, createdAt: now, updatedAt: now },
        ...pageNotes,
      ],
    })
    setNoteDraft('')
  }

  function handleSaveEditedNote(noteId) {
    const clean = editingNoteText.trim()
    if (!clean) {
      setEditingNoteId(null)
      return
    }
    onUpdatePdf(pdf.id, {
      pageNotes: pageNotes.map((n) =>
        n.id === noteId ? { ...n, text: clean, updatedAt: Date.now() } : n,
      ),
    })
    setEditingNoteId(null)
    setEditingNoteText('')
  }

  function handleDeleteNote(noteId) {
    onUpdatePdf(pdf.id, {
      pageNotes: pageNotes.filter((n) => n.id !== noteId),
    })
    if (editingNoteId === noteId) {
      setEditingNoteId(null)
      setEditingNoteText('')
    }
  }

  const pct = numPages > 0 ? Math.min(100, Math.round((pageNum / numPages) * 100)) : 0
  const windowSlug = (pdf.title || 'document').toLowerCase().replace(/[^a-z0-9]+/g, '_')

  return (
    <div className={fullscreen ? 'pdf-viewer-fullscreen' : undefined}>
      <PixelWindow
        title={`${windowSlug}.pdf`}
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
        <div className="pdf-viewer-shell">
          <div className="shelf-header pdf-viewer-header">
            <div className="list-breadcrumb">
              <button type="button" className="pixel-btn" onClick={onBack}>
                ← PDFs
              </button>
              <div className="pdf-viewer-heading">
                <h2>{pdf.title}</h2>
                {pdf.author && <span className="muted">{pdf.author}</span>}
              </div>
            </div>

            <div className="tool-group pdf-viewer-controls">
              <div className="btn-segment" role="group" aria-label="PDF zoom controls">
                <button
                  type="button"
                  className="pixel-btn"
                  aria-label="Zoom out"
                  title="Zoom out"
                  onClick={() => stepZoom(-0.15)}
                >
                  −
                </button>
                <button
                  type="button"
                  className="pixel-btn"
                  aria-pressed={prefs.fitMode === 'width'}
                  title="Fit to page width"
                  onClick={() => updatePrefs({ fitMode: 'width' })}
                >
                  {prefs.fitMode === 'width' ? 'Fit' : `${Math.round(prefs.zoom * 100)}%`}
                </button>
                <button
                  type="button"
                  className="pixel-btn"
                  aria-label="Zoom in"
                  title="Zoom in"
                  onClick={() => stepZoom(0.15)}
                >
                  +
                </button>
                <button
                  type="button"
                  className="pixel-btn"
                  aria-pressed={prefs.fitMode === 'manual' && prefs.zoom === 1}
                  title="Reset zoom to 100%"
                  onClick={() => updatePrefs({ fitMode: 'manual', zoom: 1 })}
                >
                  100%
                </button>
              </div>

              <PixelPicker
                className="pdf-color-picker"
                ariaLabel="PDF page color"
                options={PDF_PAGE_COLORS}
                value={prefs.pageColor}
                onChange={(nextColor) => updatePrefs({ pageColor: nextColor })}
              />

              <button
                type="button"
                className="pixel-btn icon-btn"
                aria-pressed={Boolean(currentBookmark) || sidePanel === 'bookmarks'}
                title={currentBookmark ? 'Page bookmarked — open bookmarks' : 'Bookmark & view bookmarks'}
                aria-label="Bookmarks"
                onClick={() => setSidePanel((p) => (p === 'bookmarks' ? null : 'bookmarks'))}
              >
                <PixelBookmark active={Boolean(currentBookmark)} />
                <span className="pdf-icon-count">{bookmarks.length}</span>
              </button>

              <button
                type="button"
                className="pixel-btn icon-btn"
                aria-pressed={sidePanel === 'notes'}
                title="Page notes"
                aria-label="Notes"
                onClick={() => setSidePanel((p) => (p === 'notes' ? null : 'notes'))}
              >
                <PixelNotebook />
                <span className="pdf-icon-count">{pageNotes.length}</span>
              </button>

              <button
                type="button"
                className="pixel-btn shelf-compact-btn"
                title="Download original PDF file"
                disabled={!fileRecordRef.current}
                onClick={() => triggerPdfDownload(fileRecordRef.current, pdf.title)}
              >
                ↓ Save PDF
              </button>
            </div>
          </div>

          <div className={`pdf-viewer-body${sidePanel ? ' has-side-panel' : ''}`}>
            <div
              ref={stageRef}
              className={`pdf-canvas-stage pdf-tint-${prefs.pageColor}`}
            >
              {loadingDoc ? (
                <div className="coming-next">
                  <p className="muted">Opening PDF…</p>
                </div>
              ) : loadError ? (
                <div className="coming-next">
                  <h3>Could not load PDF</h3>
                  <p className="muted">{loadError}</p>
                  <button type="button" className="pixel-btn" onClick={onBack}>
                    ← Back to PDFs
                  </button>
                </div>
              ) : (
                <div className="pdf-canvas-frame">
                  <canvas ref={canvasRef} className="pdf-page-canvas" />
                  {renderingPage && <span className="pdf-rendering-pill">Rendering…</span>}
                </div>
              )}
            </div>

            {sidePanel && (
              <aside className="pdf-side-panel" aria-label={sidePanel === 'bookmarks' ? 'PDF Bookmarks' : 'PDF Notes'}>
                <div className="pdf-side-head">
                  <div className="btn-segment" role="tablist">
                    <button
                      type="button"
                      role="tab"
                      className="pixel-btn"
                      aria-selected={sidePanel === 'bookmarks'}
                      aria-pressed={sidePanel === 'bookmarks'}
                      onClick={() => setSidePanel('bookmarks')}
                    >
                      Bookmarks ({bookmarks.length})
                    </button>
                    <button
                      type="button"
                      role="tab"
                      className="pixel-btn"
                      aria-selected={sidePanel === 'notes'}
                      aria-pressed={sidePanel === 'notes'}
                      onClick={() => setSidePanel('notes')}
                    >
                      Notes ({pageNotes.length})
                    </button>
                  </div>
                  <button
                    type="button"
                    className="pixel-btn mini-btn"
                    aria-label="Close side panel"
                    onClick={() => setSidePanel(null)}
                  >
                    ×
                  </button>
                </div>

                {sidePanel === 'bookmarks' && (
                  <div className="pdf-side-content">
                    <form className="pdf-side-form" onSubmit={handleAddBookmarkFromPanel}>
                      <input
                        type="text"
                        className="pixel-input"
                        placeholder={`Label for page ${pageNum} (optional)`}
                        value={bookmarkLabelDraft}
                        onChange={(e) => setBookmarkLabelDraft(e.target.value)}
                      />
                      <div className="tool-group">
                        <button type="submit" className="pixel-btn mini-btn">
                          {currentBookmark ? '♥ Update Bookmark' : `♥ Bookmark Page ${pageNum}`}
                        </button>
                        {currentBookmark && (
                          <button
                            type="button"
                            className="pixel-btn mini-btn"
                            onClick={handleToggleBookmark}
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    </form>

                    {sortedBookmarks.length === 0 ? (
                      <p className="muted pdf-side-empty">No bookmarks yet.</p>
                    ) : (
                      <div className="pdf-side-list">
                        {sortedBookmarks.map((bm) => (
                          <div
                            key={bm.id}
                            className={`pdf-side-card${bm.page === pageNum ? ' active' : ''}`}
                          >
                            <button
                              type="button"
                              className="pdf-side-jump"
                              onClick={() => goToPage(bm.page)}
                            >
                              <strong>Page {bm.page}</strong>
                              <span className="muted">{bm.label || `Page ${bm.page}`}</span>
                            </button>
                            <button
                              type="button"
                              className="pixel-btn mini-btn"
                              aria-label={`Delete bookmark on page ${bm.page}`}
                              onClick={() => handleDeleteBookmark(bm.id)}
                            >
                              ×
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {sidePanel === 'notes' && (
                  <div className="pdf-side-content">
                    <form className="pdf-side-form" onSubmit={handleAddNote}>
                      <div className="btn-segment" role="group" aria-label="Note target">
                        <button
                          type="button"
                          className="pixel-btn"
                          aria-pressed={noteScope === 'page'}
                          onClick={() => setNoteScope('page')}
                        >
                          Page {pageNum}
                        </button>
                        <button
                          type="button"
                          className="pixel-btn"
                          aria-pressed={noteScope === 'all'}
                          onClick={() => setNoteScope('all')}
                        >
                          General Note
                        </button>
                      </div>
                      <textarea
                        className="pixel-input book-edit-desc"
                        rows="3"
                        placeholder={
                          noteScope === 'page'
                            ? `Write a note for page ${pageNum}…`
                            : 'Write a general note for this PDF…'
                        }
                        value={noteDraft}
                        onChange={(e) => setNoteDraft(e.target.value)}
                      />
                      <button type="submit" className="pixel-btn mini-btn">
                        + Add Note
                      </button>
                    </form>

                    <div className="btn-segment pdf-note-filter" role="group" aria-label="Filter notes">
                      <button
                        type="button"
                        className="pixel-btn"
                        aria-pressed={noteFilter === 'all'}
                        onClick={() => setNoteFilter('all')}
                      >
                        All ({pageNotes.length})
                      </button>
                      <button
                        type="button"
                        className="pixel-btn"
                        aria-pressed={noteFilter === 'page'}
                        onClick={() => setNoteFilter('page')}
                      >
                        This Page ({pageNotes.filter((n) => n.page === pageNum).length})
                      </button>
                    </div>

                    {visibleNotes.length === 0 ? (
                      <p className="muted pdf-side-empty">
                        {noteFilter === 'page'
                          ? `No notes on page ${pageNum} yet.`
                          : 'No notes on this PDF yet.'}
                      </p>
                    ) : (
                      <div className="pdf-side-list">
                        {visibleNotes.map((note) => (
                          <div key={note.id} className="pdf-side-card pdf-note-card">
                            <div className="pdf-note-top">
                              {note.page > 0 ? (
                                <button
                                  type="button"
                                  className="tag pdf-page-jump-tag"
                                  title={`Jump to page ${note.page}`}
                                  onClick={() => goToPage(note.page)}
                                >
                                  Page {note.page}
                                </button>
                              ) : (
                                <span className="tag">General</span>
                              )}
                              <div className="pdf-note-actions">
                                <button
                                  type="button"
                                  className="pixel-btn mini-btn"
                                  aria-label="Edit note"
                                  onClick={() => {
                                    setEditingNoteId(note.id)
                                    setEditingNoteText(note.text)
                                  }}
                                >
                                  <PixelPencil />
                                </button>
                                <button
                                  type="button"
                                  className="pixel-btn mini-btn"
                                  aria-label="Delete note"
                                  onClick={() => handleDeleteNote(note.id)}
                                >
                                  <PixelBin />
                                </button>
                              </div>
                            </div>
                            {editingNoteId === note.id ? (
                              <div className="pdf-note-edit">
                                <textarea
                                  className="pixel-input book-edit-desc"
                                  rows="3"
                                  value={editingNoteText}
                                  onChange={(e) => setEditingNoteText(e.target.value)}
                                />
                                <div className="tool-group">
                                  <button
                                    type="button"
                                    className="pixel-btn mini-btn"
                                    onClick={() => handleSaveEditedNote(note.id)}
                                  >
                                    ♥ Save
                                  </button>
                                  <button
                                    type="button"
                                    className="pixel-btn mini-btn"
                                    onClick={() => setEditingNoteId(null)}
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <p className="pdf-note-body">{note.text}</p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </aside>
            )}
          </div>

          <div className="pdf-viewer-footer">
            <div className="pdf-footer-nav">
              <button
                type="button"
                className="pixel-btn mini-btn"
                disabled={pageNum <= 1 || loadingDoc}
                aria-label="First page"
                title="First page"
                onClick={() => goToPage(1)}
              >
                ⏮
              </button>
              <button
                type="button"
                className="pixel-btn mini-btn"
                disabled={pageNum <= 1 || loadingDoc}
                aria-label="Previous page"
                onClick={() => goToPage(pageNum - 1)}
              >
                ← Prev
              </button>
              <form className="pdf-page-form" onSubmit={handlePageInputSubmit}>
                <span className="muted">Page</span>
                <input
                  type="number"
                  className="pixel-input pdf-page-input"
                  aria-label="Page number"
                  min={1}
                  max={Math.max(1, numPages)}
                  value={pageInput}
                  onChange={(e) => setPageInput(e.target.value)}
                  onBlur={() => goToPage(pageInput)}
                />
                <span className="muted">of {numPages || '—'}</span>
              </form>
              <button
                type="button"
                className="pixel-btn mini-btn"
                disabled={pageNum >= numPages || loadingDoc}
                aria-label="Next page"
                onClick={() => goToPage(pageNum + 1)}
              >
                Next →
              </button>
              <button
                type="button"
                className="pixel-btn mini-btn"
                disabled={pageNum >= numPages || loadingDoc}
                aria-label="Last page"
                title="Last page"
                onClick={() => goToPage(numPages)}
              >
                ⏭
              </button>
            </div>

            <div className="pdf-footer-progress">
              <button
                type="button"
                className="pixel-btn mini-btn"
                aria-pressed={Boolean(currentBookmark)}
                onClick={handleToggleBookmark}
              >
                {currentBookmark ? '♥ Bookmarked' : '♡ Bookmark Page'}
              </button>
              <span className="muted">{pct}%</span>
              <div className="goal-track pdf-progress-track">
                <div className="goal-fill" style={{ width: `${pct}%` }} />
              </div>
            </div>
          </div>
        </div>
      </PixelWindow>
    </div>
  )
}
