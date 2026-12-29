import { useEffect, useMemo, useRef, useState } from 'react'
import { normalizeGenres, parseGenres, sortBooks, sortOptions, views } from './books.js'
import { CoverArt, CoverPicker, coverFrameClass } from './CoverArt.jsx'
import { PixelBin, PixelHourglass, PixelPencil } from './icons.jsx'
import {
  ContextDeleteItem,
  PixelContextMenu,
  useItemContextTrigger,
} from './PixelContextMenu.jsx'
import { formatPdfFileSize, inspectAndImportPdfFile, triggerPdfDownload } from './pdfEngine.js'
import { PdfViewer } from './PdfViewer.jsx'
import { PixelWindow } from './PixelWindow.jsx'
import {
  computePdfProgress,
  deletePdfFileRecord,
  loadPdfFileRecord,
  normalizePdfRecord,
  savePdfFileRecord,
} from './storage.js'

const ACTIVE_PDF_KEY = 'pink-shelf-active-pdf'
const PDF_SORT_KEY = 'pink-shelf-pdf-sort'
const PDF_VIEW_KEY = 'pink-shelf-pdf-view'
const PDF_ORDER_KEY = 'pink-shelf-pdf-order'

const PDF_STATUSES = ['Unread', 'Reading', 'Finished']
const RATING_OPTIONS = [
  '—',
  ...Array.from({ length: 41 }, (_, i) => (1 + i * 0.1).toFixed(1)),
]

const uid = () => `pdf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`

function loadSavedActivePdfId() {
  try {
    return localStorage.getItem(ACTIVE_PDF_KEY) || null
  } catch {
    return null
  }
}

function loadPdfSortState() {
  try {
    const raw = localStorage.getItem(PDF_SORT_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (
        parsed &&
        typeof parsed.sortBy === 'string' &&
        (parsed.sortDir === 'asc' || parsed.sortDir === 'desc')
      ) {
        return parsed
      }
    }
  } catch {
    /* Fall back to default sort. */
  }
  return { sortBy: 'dateAdded', sortDir: 'desc' }
}

function loadPdfView() {
  try {
    const saved = localStorage.getItem(PDF_VIEW_KEY)
    if (views.some((v) => v.id === saved)) return saved
  } catch {
    /* Fall back to medium. */
  }
  return 'medium'
}

function loadPdfCustomOrder() {
  try {
    const raw = localStorage.getItem(PDF_ORDER_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string') : []
  } catch {
    return []
  }
}

function getEffectiveCoverImage(pdf) {
  if (!pdf) return ''
  if (pdf.usePixelCover) return ''
  return pdf.coverImage || pdf.thumbnail || ''
}

export function PdfLibraryView({
  pdfs,
  onAddPdfs,
  onUpdatePdf,
  onDeletePdf,
  headerSubnav = null,
  rememberLastOpen = true,
  resetTick = 0,
}) {
  const [activePdfId, setActivePdfId] = useState(() =>
    rememberLastOpen ? loadSavedActivePdfId() : null,
  )
  const [searchQuery, setSearchQuery] = useState('')
  const [filterStatus, setFilterStatus] = useState('All')
  const [filterTag, setFilterTag] = useState('All')
  const [tagMenuOpen, setTagMenuOpen] = useState(false)
  const [sortState, setSortState] = useState(loadPdfSortState)
  const [view, setView] = useState(loadPdfView)
  const [customOrder, setCustomOrder] = useState(loadPdfCustomOrder)
  const [selectedPdfId, setSelectedPdfId] = useState(null)
  const [editDraft, setEditDraft] = useState(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState(null)
  const [contextMenu, setContextMenu] = useState(null)
  const [importBusy, setImportBusy] = useState(false)
  const [importStatus, setImportStatus] = useState('')
  const [importError, setImportError] = useState('')
  const [dragOver, setDragOver] = useState(false)
  const lastResetTick = useRef(resetTick)

  useEffect(() => {
    try {
      localStorage.setItem(PDF_SORT_KEY, JSON.stringify(sortState))
    } catch {
      /* Ignore storage restrictions. */
    }
  }, [sortState])

  useEffect(() => {
    try {
      localStorage.setItem(PDF_VIEW_KEY, view)
    } catch {
      /* Ignore storage restrictions. */
    }
  }, [view])

  useEffect(() => {
    try {
      localStorage.setItem(PDF_ORDER_KEY, JSON.stringify(customOrder))
    } catch {
      /* Ignore storage restrictions. */
    }
  }, [customOrder])

  useEffect(() => {
    if (pdfs.length === 0) return
    setCustomOrder((prev) => {
      const existingIds = new Set(pdfs.map((p) => p.id))
      const kept = prev.filter((id) => existingIds.has(id))
      const missing = pdfs.map((p) => p.id).filter((id) => !kept.includes(id))
      if (missing.length === 0 && kept.length === prev.length) return prev
      return [...missing, ...kept]
    })
  }, [pdfs])

  useEffect(() => {
    if (resetTick !== lastResetTick.current) {
      lastResetTick.current = resetTick
      if (!rememberLastOpen) {
        setActivePdfId(null)
        setSelectedPdfId(null)
        setEditDraft(null)
        setContextMenu(null)
        setTagMenuOpen(false)
      }
    }
  }, [resetTick, rememberLastOpen])

  useEffect(() => {
    try {
      if (activePdfId && pdfs.some((p) => p.id === activePdfId)) {
        if (rememberLastOpen) localStorage.setItem(ACTIVE_PDF_KEY, activePdfId)
      } else if (rememberLastOpen || (activePdfId && !pdfs.some((p) => p.id === activePdfId))) {
        localStorage.removeItem(ACTIVE_PDF_KEY)
      }
    } catch {
      /* Ignore storage restrictions. */
    }
  }, [activePdfId, pdfs, rememberLastOpen])

  useEffect(() => {
    if (!tagMenuOpen) return undefined
    const close = () => {
      setTagMenuOpen(false)
    }
    const onKey = (e) => {
      if (e.key === 'Escape') close()
    }
    const onScroll = (e) => {
      if (e.target?.closest?.('.context-menu, .genre-popover')) return
      close()
    }
    window.addEventListener('click', close)
    window.addEventListener('keydown', onKey)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      window.removeEventListener('click', close)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', onScroll, true)
    }
  }, [tagMenuOpen])

  const pdfContextTrigger = useItemContextTrigger((x, y, pdf) => {
    setContextMenu({ x, y, openedAt: Date.now(), pdf })
  })

  useEffect(() => {
    if (!selectedPdfId && !editDraft) return undefined
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setSelectedPdfId(null)
        setEditDraft(null)
        setConfirmDeleteId(null)
      }
    }
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = ''
      window.removeEventListener('keydown', onKey)
    }
  }, [selectedPdfId, editDraft])

  const activePdf = useMemo(
    () => pdfs.find((p) => p.id === activePdfId) ?? null,
    [pdfs, activePdfId],
  )
  const selectedPdf = useMemo(
    () => pdfs.find((p) => p.id === selectedPdfId) ?? null,
    [pdfs, selectedPdfId],
  )

  const allTags = useMemo(
    () =>
      Array.from(new Set(pdfs.flatMap((p) => parseGenres(p.tags)))).sort((a, b) =>
        a.localeCompare(b),
      ),
    [pdfs],
  )

  const continuePdf = useMemo(() => {
    const candidates = pdfs.filter((p) => p.lastPage > 0 || p.status === 'Reading')
    if (candidates.length === 0) return null
    return [...candidates].sort((a, b) => {
      const aTime = a.lastRead ? Date.parse(a.lastRead) : 0
      const bTime = b.lastRead ? Date.parse(b.lastRead) : 0
      if (bTime !== aTime) return bTime - aTime
      return Date.parse(b.dateAdded || 0) - Date.parse(a.dateAdded || 0)
    })[0]
  }, [pdfs])

  const visiblePdfs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    const filtered = pdfs.filter((pdf) => {
      if (filterStatus !== 'All' && pdf.status !== filterStatus) return false
      if (filterTag !== 'All' && !parseGenres(pdf.tags).includes(filterTag)) return false
      if (q) {
        const hay = `${pdf.title} ${pdf.author} ${pdf.tags} ${pdf.notes} ${pdf.fileName}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
    return sortBooks(filtered, sortState.sortBy, sortState.sortDir, customOrder)
  }, [pdfs, filterStatus, filterTag, searchQuery, sortState, customOrder])

  async function importPdfFiles(fileList) {
    const files = [...(fileList || [])].filter(Boolean)
    if (files.length === 0) return
    setImportError('')
    setImportBusy(true)
    const createdRecords = []
    const errors = []

    try {
      for (let i = 0; i < files.length; i += 1) {
        const file = files[i]
        setImportStatus(
          files.length === 1
            ? `Importing "${file.name}"…`
            : `Importing PDF ${i + 1} of ${files.length} ("${file.name}")…`,
        )
        try {
          const parsed = await inspectAndImportPdfFile(file)
          const id = uid()
          await savePdfFileRecord(id, {
            fileName: parsed.fileName,
            size: parsed.fileSize,
            pdfData: parsed.pdfData,
          })
          const record = normalizePdfRecord({
            id,
            title: parsed.title,
            author: parsed.author,
            notes: '',
            tags: '',
            status: 'Unread',
            rating: '—',
            dateAdded: new Date().toISOString().slice(0, 10),
            lastRead: '',
            lastPage: 0,
            totalPages: parsed.totalPages,
            progress: '0%',
            fileName: parsed.fileName,
            fileSize: parsed.fileSize,
            thumbnail: parsed.thumbnail,
            coverImage: '',
            usePixelCover: false,
            coverTone: 'pink',
            coverFrame: 'classic',
            bookmarks: [],
            pageNotes: [],
          })
          createdRecords.push(record)
        } catch (err) {
          errors.push(`${file.name}: ${err?.message || 'Could not import PDF.'}`)
        }
      }

      if (createdRecords.length > 0) {
        onAddPdfs(createdRecords)
        setCustomOrder((prev) => [...createdRecords.map((r) => r.id), ...prev])
        setImportStatus(
          createdRecords.length === 1
            ? `Added "${createdRecords[0].title}" (${createdRecords[0].totalPages} ${createdRecords[0].totalPages === 1 ? 'page' : 'pages'})`
            : `Added ${createdRecords.length} PDFs to your library`,
        )
        setTimeout(() => setImportStatus(''), 3800)
      } else {
        setImportStatus('')
      }

      if (errors.length > 0) {
        setImportError(errors.join(' · '))
      }
    } finally {
      setImportBusy(false)
    }
  }

  function handleFileInputChange(event) {
    const files = event.target.files
    event.target.value = ''
    if (files?.length) {
      importPdfFiles(files)
    }
  }

  function handleDrop(event) {
    event.preventDefault()
    setDragOver(false)
    const files = [...(event.dataTransfer?.files || [])].filter(
      (f) => f.type === 'application/pdf' || (f.name || '').toLowerCase().endsWith('.pdf'),
    )
    if (files.length === 0) {
      setImportError('Please drop one or more .pdf files.')
      return
    }
    importPdfFiles(files)
  }

  function openPdfEdit(pdf) {
    setSelectedPdfId(null)
    setContextMenu(null)
    setConfirmDeleteId(null)
    setEditDraft({
      id: pdf.id,
      title: pdf.title,
      author: pdf.author || '',
      tags: pdf.tags || '',
      status: pdf.status || 'Unread',
      rating: pdf.rating || '—',
      lastPage: String(pdf.lastPage || 0),
      totalPages: pdf.totalPages || 0,
      notes: pdf.notes || '',
      thumbnail: pdf.thumbnail || '',
      coverImage: pdf.coverImage || '',
      usePixelCover: Boolean(pdf.usePixelCover),
      coverTone: pdf.coverTone || 'pink',
      coverFrame: pdf.coverFrame || 'classic',
    })
  }

  function handleSavePdfEdit(event) {
    event.preventDefault()
    if (!editDraft) return
    const cleanTitle = editDraft.title.trim()
    if (!cleanTitle) return
    const total = Math.max(0, Number(editDraft.totalPages) || 0)
    const rawPage = Math.max(0, Math.floor(Number(editDraft.lastPage) || 0))
    const clampedPage = total > 0 ? Math.min(total, rawPage) : rawPage

    onUpdatePdf(editDraft.id, {
      title: cleanTitle,
      author: editDraft.author.trim(),
      tags: normalizeGenres(editDraft.tags),
      status: editDraft.status,
      rating: editDraft.rating,
      lastPage: clampedPage,
      progress: computePdfProgress(clampedPage, total),
      notes: editDraft.notes.trim(),
      coverImage: editDraft.coverImage,
      usePixelCover: Boolean(editDraft.usePixelCover),
      coverTone: editDraft.coverTone,
      coverFrame: editDraft.coverFrame,
    })
    setEditDraft(null)
  }

  async function handleConfirmDeletePdf(pdfId) {
    setContextMenu(null)
    setSelectedPdfId(null)
    setEditDraft(null)
    setConfirmDeleteId(null)
    if (activePdfId === pdfId) {
      setActivePdfId(null)
      try {
        localStorage.removeItem(ACTIVE_PDF_KEY)
      } catch {
        /* Ignore. */
      }
    }
    await deletePdfFileRecord(pdfId)
    onDeletePdf(pdfId)
    setCustomOrder((prev) => prev.filter((id) => id !== pdfId))
  }

  async function handleDownloadPdf(pdf) {
    setContextMenu(null)
    const fileRec = await loadPdfFileRecord(pdf.id)
    if (!fileRec?.pdfData) {
      setImportError('Original PDF binary is not stored on this device yet. Sync from Google Drive first.')
      return
    }
    await triggerPdfDownload(fileRec, pdf.title)
  }

  function moveInCustomOrder(pdfId, offset) {
    const idx = visiblePdfs.findIndex((item) => item.id === pdfId)
    const swapIdx = idx + offset
    if (idx < 0 || swapIdx < 0 || swapIdx >= visiblePdfs.length) return
    const otherId = visiblePdfs[swapIdx].id
    setCustomOrder((prev) => {
      const next = [...prev]
      const aPos = next.indexOf(pdfId)
      const bPos = next.indexOf(otherId)
      if (aPos === -1 || bPos === -1) return prev
      ;[next[aPos], next[bPos]] = [next[bPos], next[aPos]]
      return next
    })
  }

  function openPdfContextMenu(event, pdf) {
    event.preventDefault()
    event.stopPropagation()
    const x = Math.min(event.clientX, Math.max(8, window.innerWidth - 200))
    const y = Math.min(event.clientY, Math.max(8, window.innerHeight - 210))
    setContextMenu({ x, y, pdf })
  }

  // ---- ACTIVE BUILT-IN PDF VIEWER ----
  if (activePdf) {
    return (
      <PdfViewer
        key={activePdf.id}
        pdf={activePdf}
        onBack={() => {
          setActivePdfId(null)
          try {
            localStorage.removeItem(ACTIVE_PDF_KEY)
          } catch {
            /* Ignore. */
          }
        }}
        onUpdatePdf={onUpdatePdf}
      />
    )
  }

  const totalPagesAcrossLibrary = pdfs.reduce((sum, p) => sum + (Number(p.totalPages) || 0), 0)

  return (
    <>
      <PixelWindow title="pdfs.dir">
        <div
          className={`pdf-library-dropzone${dragOver ? ' is-drag-over' : ''}`}
          onDragOver={(event) => {
            event.preventDefault()
            setDragOver(true)
          }}
          onDragLeave={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) {
              setDragOver(false)
            }
          }}
          onDrop={handleDrop}
        >
          {headerSubnav}

          <div className="lists-header">
            <div>
              <h2>Your PDFs</h2>
              <p className="muted">
                Upload .pdf books, papers, or study packets and read them right inside Hongakure.
              </p>
            </div>
            <div className="tool-group">
              <label
                className={`pixel-btn upload-btn${importBusy ? ' is-busy' : ''}`}
                title="Upload one or more .pdf files"
              >
                {importBusy ? 'Importing…' : '+ Upload PDF'}
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  multiple
                  className="sr-only"
                  disabled={importBusy}
                  onChange={handleFileInputChange}
                />
              </label>
            </div>
          </div>

          {importStatus && <p className="import-ok pdf-status-msg">{importStatus}</p>}
          {importError && <p className="upload-error pdf-status-msg">{importError}</p>}

          {continuePdf && (
            <div className="continue-card">
              <div
                className={`cover-slot continue-cover${coverFrameClass(continuePdf.coverFrame)}`}
              >
                <CoverArt
                  tone={continuePdf.coverTone}
                  coverImage={getEffectiveCoverImage(continuePdf)}
                  title={continuePdf.title}
                />
              </div>
              <div className="continue-copy">
                <span className="muted continue-eyebrow">Continue Reading PDF</span>
                <h3>{continuePdf.title}</h3>
                <p className="muted">
                  {continuePdf.author ? `${continuePdf.author} · ` : ''}
                  {continuePdf.lastPage > 0 && continuePdf.totalPages > 0
                    ? `Page ${continuePdf.lastPage} of ${continuePdf.totalPages} (${continuePdf.progress})`
                    : continuePdf.progress}
                  {continuePdf.lastRead ? ` · Last read ${continuePdf.lastRead}` : ''}
                </p>
                <div className="goal-track continue-track">
                  <div
                    className="goal-fill"
                    style={{ width: `${parseInt(continuePdf.progress, 10) || 0}%` }}
                  />
                </div>
              </div>
              <button
                type="button"
                className="pixel-btn continue-btn"
                onClick={() => setActivePdfId(continuePdf.id)}
              >
                Resume →
              </button>
            </div>
          )}

          <div className="tracker-stats">
            <div className="stat-box">
              <span className="muted">Total PDFs</span>
              <strong>{pdfs.length}</strong>
            </div>
            <div className="stat-box">
              <span className="muted">Reading</span>
              <strong>{pdfs.filter((p) => p.status === 'Reading').length}</strong>
            </div>
            <div className="stat-box">
              <span className="muted">Finished</span>
              <strong>{pdfs.filter((p) => p.status === 'Finished').length}</strong>
            </div>
            <div className="stat-box">
              <span className="muted">Total Pages</span>
              <strong>{totalPagesAcrossLibrary.toLocaleString()}</strong>
            </div>
          </div>

          <div className="shelf-controls-panel">
            <div className="shelf-control-row shelf-filter-row">
              <div className="shelf-search-bar">
                <input
                  type="search"
                  className="pixel-input"
                  aria-label="Search PDFs"
                  placeholder="Search PDFs, authors, tags, or notes..."
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                />
              </div>

              <div className="shelf-filter-controls">
                <div className="btn-segment" role="group" aria-label="Filter PDFs by status">
                  <button
                    type="button"
                    className="pixel-btn"
                    aria-pressed={filterStatus === 'All'}
                    onClick={() => setFilterStatus('All')}
                  >
                    All ({pdfs.length})
                  </button>
                  {PDF_STATUSES.map((status) => (
                    <button
                      key={status}
                      type="button"
                      className="pixel-btn"
                      aria-pressed={filterStatus === status}
                      onClick={() => setFilterStatus(status)}
                    >
                      {status} ({pdfs.filter((p) => p.status === status).length})
                    </button>
                  ))}
                </div>

                <div
                  className="genre-filter-wrap"
                  onClick={(event) => event.stopPropagation()}
                >
                  <button
                    type="button"
                    className="pixel-btn shelf-compact-btn"
                    aria-expanded={tagMenuOpen}
                    aria-haspopup="menu"
                    aria-pressed={filterTag !== 'All'}
                    onClick={() => setTagMenuOpen((open) => !open)}
                  >
                    {filterTag === 'All' ? 'Tags ▾' : `Tag: ${filterTag} ▾`}
                  </button>

                  {tagMenuOpen && (
                    <div className="genre-popover" role="menu" aria-label="Filter PDFs by tag">
                      <button
                        type="button"
                        role="menuitemradio"
                        aria-checked={filterTag === 'All'}
                        className={`context-item${filterTag === 'All' ? ' active' : ''}`}
                        onClick={() => {
                          setFilterTag('All')
                          setTagMenuOpen(false)
                        }}
                      >
                        All Tags
                      </button>
                      {allTags.length === 0 ? (
                        <p className="muted genre-empty">No tags yet</p>
                      ) : (
                        allTags.map((tag) => (
                          <button
                            key={tag}
                            type="button"
                            role="menuitemradio"
                            aria-checked={filterTag === tag}
                            className={`context-item${filterTag === tag ? ' active' : ''}`}
                            onClick={() => {
                              setFilterTag(tag)
                              setTagMenuOpen(false)
                            }}
                          >
                            #{tag}
                          </button>
                        ))
                      )}
                    </div>
                  )}
                </div>

                {(filterStatus !== 'All' || filterTag !== 'All' || searchQuery.trim() !== '') && (
                  <button
                    type="button"
                    className="pixel-btn shelf-compact-btn"
                    onClick={() => {
                      setFilterStatus('All')
                      setFilterTag('All')
                      setSearchQuery('')
                      setTagMenuOpen(false)
                    }}
                  >
                    × Reset
                  </button>
                )}
              </div>
            </div>

            <div className="shelf-control-row shelf-display-row">
              <div className="shelf-control-group" role="group" aria-label="Sort PDFs">
                <label className="sort-label">
                  <span className="muted control-caption">Sort</span>
                  <select
                    className="pixel-select"
                    aria-label="Sort PDFs by"
                    value={sortState.sortBy}
                    onChange={(event) =>
                      setSortState((prev) => ({ ...prev, sortBy: event.target.value }))
                    }
                  >
                    {sortOptions.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  className="pixel-btn shelf-compact-btn sort-dir-btn"
                  aria-label={
                    sortState.sortDir === 'asc'
                      ? 'Sort ascending — click for descending'
                      : 'Sort descending — click for ascending'
                  }
                  title={sortState.sortDir === 'asc' ? 'Ascending' : 'Descending'}
                  onClick={() =>
                    setSortState((prev) => ({
                      ...prev,
                      sortDir: prev.sortDir === 'asc' ? 'desc' : 'asc',
                    }))
                  }
                >
                  {sortState.sortDir === 'asc' ? '↑' : '↓'}
                </button>
              </div>

              <div className="shelf-control-group" role="group" aria-label="PDF view size">
                <span className="muted control-caption">View</span>
                <div className="btn-segment">
                  {views.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className="pixel-btn"
                      aria-pressed={view === item.id}
                      onClick={() => setView(item.id)}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <p className="muted shelves-hint">
            Tip: Click a PDF to view details or read, right-click for quick actions, or drag &amp; drop .pdf files anywhere here.
          </p>

          {pdfs.length === 0 ? (
            <div className="coming-next pdf-empty-box">
              <h3>No PDFs Uploaded Yet</h3>
              <p className="muted">
                Upload .pdf books, articles, or lecture notes here. First-page thumbnails are generated automatically, and files sync with Google Drive and manual backups.
              </p>
              <label className="pixel-btn upload-btn">
                + Upload Your First PDF
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  multiple
                  className="sr-only"
                  disabled={importBusy}
                  onChange={handleFileInputChange}
                />
              </label>
            </div>
          ) : visiblePdfs.length === 0 ? (
            <p className="muted count">No PDFs match the current filters.</p>
          ) : (
            <div className={`books view-${view}`}>
              {visiblePdfs.map((pdf, idx) => {
                const coverImg = getEffectiveCoverImage(pdf)
                const pageSummary =
                  pdf.totalPages > 0
                    ? pdf.lastPage > 0
                      ? `p.${pdf.lastPage}/${pdf.totalPages} (${pdf.progress})`
                      : `${pdf.totalPages} ${pdf.totalPages === 1 ? 'page' : 'pages'}`
                    : pdf.progress
                return (
                  <article
                    key={pdf.id}
                    className="book-card"
                    {...pdfContextTrigger.getHandlers(pdf, { allowInteractive: true, ignoreSelector: '.custom-order-btns button' })}
                  >
                    <div className="book-layout">
                      <div className={`cover-slot${coverFrameClass(pdf.coverFrame)}`}>
                        <CoverArt
                          tone={pdf.coverTone}
                          coverImage={coverImg}
                          title={pdf.title}
                        />
                        <span className="pdf-corner-badge" aria-hidden="true">
                          PDF
                        </span>
                      </div>
                      <div className="book-copy">
                        <h2>
                          <button
                            type="button"
                            className="book-open"
                            onClick={() => {
                              if (pdfContextTrigger.wasLongPress()) return
                              setConfirmDeleteId(null)
                              setSelectedPdfId(pdf.id)
                            }}
                          >
                            {pdf.title}
                          </button>
                        </h2>
                        <p className="muted">
                          {pdf.author || 'Unknown Author'}
                          {pdf.tags ? ` · ${pdf.tags}` : ''}
                        </p>
                        <p className="muted">
                          ★ {pdf.rating} · {pageSummary}
                        </p>
                      </div>
                      <span className="tag">{pdf.status}</span>
                      {sortState.sortBy === 'custom' && (
                        <div className="custom-order-bar">
                          <span className="muted custom-order-label">Order</span>
                          <div className="custom-order-btns">
                            <button
                              type="button"
                              className="pixel-btn mini-btn"
                              disabled={idx === 0}
                              aria-label={`Move ${pdf.title} earlier`}
                              onClick={() => moveInCustomOrder(pdf.id, -1)}
                            >
                              ←
                            </button>
                            <button
                              type="button"
                              className="pixel-btn mini-btn"
                              disabled={idx === visiblePdfs.length - 1}
                              aria-label={`Move ${pdf.title} later`}
                              onClick={() => moveInCustomOrder(pdf.id, 1)}
                            >
                              →
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </div>
      </PixelWindow>

      {contextMenu && (
        <PixelContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          openedAt={contextMenu.openedAt}
          ariaLabel="PDF actions"
          onClose={() => setContextMenu(null)}
        >
          <button
            type="button"
            role="menuitem"
            className="context-item"
            onClick={() => {
              const target = contextMenu.pdf
              setContextMenu(null)
              setActivePdfId(target.id)
            }}
          >
            <span className="ctx-heart">♥</span> Read PDF
          </button>
          <button
            type="button"
            role="menuitem"
            className="context-item"
            onClick={() => openPdfEdit(contextMenu.pdf)}
          >
            <PixelPencil /> Edit Info &amp; Cover
          </button>
          <button
            type="button"
            role="menuitem"
            className="context-item"
            onClick={() => handleDownloadPdf(contextMenu.pdf)}
          >
            ↓ Download PDF
          </button>
          <ContextDeleteItem
            label="Delete PDF"
            confirmLabel={`Delete “${contextMenu.pdf.title}”?`}
            onConfirm={() => {
              const targetId = contextMenu.pdf.id
              setContextMenu(null)
              handleConfirmDeletePdf(targetId)
            }}
          />
        </PixelContextMenu>
      )}

      {selectedPdf && (
        <div
          className="modal-backdrop"
          onClick={() => {
            setSelectedPdfId(null)
            setConfirmDeleteId(null)
          }}
        >
          <div
            className="modal-slot"
            role="dialog"
            aria-modal="true"
            aria-labelledby="pdf-info-title"
            onClick={(event) => event.stopPropagation()}
          >
            <PixelWindow
              title="pdf_info.dlg"
              onClose={() => {
                setSelectedPdfId(null)
                setConfirmDeleteId(null)
              }}
            >
              <div className="modal-layout">
                <div className={`cover-slot modal-cover${coverFrameClass(selectedPdf.coverFrame)}`}>
                  <CoverArt
                    tone={selectedPdf.coverTone}
                    coverImage={getEffectiveCoverImage(selectedPdf)}
                    title={selectedPdf.title}
                  />
                </div>
                <div>
                  <h2 id="pdf-info-title">{selectedPdf.title}</h2>
                  <p className="muted">{selectedPdf.author || 'Unknown Author'}</p>
                  <dl className="facts">
                    <div>
                      <dt>Status</dt>
                      <dd>{selectedPdf.status}</dd>
                    </div>
                    <div>
                      <dt>Tags</dt>
                      <dd>{selectedPdf.tags || '—'}</dd>
                    </div>
                    <div>
                      <dt>Rating</dt>
                      <dd>★ {selectedPdf.rating}</dd>
                    </div>
                    <div>
                      <dt>Last Page Read</dt>
                      <dd>
                        {selectedPdf.lastPage > 0
                          ? `Page ${selectedPdf.lastPage}${selectedPdf.totalPages > 0 ? ` of ${selectedPdf.totalPages}` : ''}`
                          : selectedPdf.totalPages > 0
                            ? `Not started (${selectedPdf.totalPages} ${selectedPdf.totalPages === 1 ? 'page' : 'pages'})`
                            : 'Not started'}
                      </dd>
                    </div>
                    <div>
                      <dt>Progress</dt>
                      <dd className="progress">
                        <PixelHourglass />
                        {selectedPdf.progress}
                      </dd>
                    </div>
                    <div>
                      <dt>Date Added</dt>
                      <dd>{selectedPdf.dateAdded || '—'}</dd>
                    </div>
                    <div>
                      <dt>Last Read</dt>
                      <dd>{selectedPdf.lastRead || 'Never'}</dd>
                    </div>
                    <div>
                      <dt>File</dt>
                      <dd>
                        {selectedPdf.fileName || 'document.pdf'}
                        {selectedPdf.fileSize > 0 ? ` (${formatPdfFileSize(selectedPdf.fileSize)})` : ''}
                      </dd>
                    </div>
                  </dl>
                  {(selectedPdf.bookmarks?.length > 0 || selectedPdf.pageNotes?.length > 0) && (
                    <p className="muted pdf-info-annots">
                      {selectedPdf.bookmarks?.length || 0}{' '}
                      {(selectedPdf.bookmarks?.length || 0) === 1 ? 'bookmark' : 'bookmarks'} ·{' '}
                      {selectedPdf.pageNotes?.length || 0}{' '}
                      {(selectedPdf.pageNotes?.length || 0) === 1 ? 'note' : 'notes'}
                    </p>
                  )}
                  {selectedPdf.notes && <p className="description">{selectedPdf.notes}</p>}

                  {confirmDeleteId === selectedPdf.id ? (
                    <div className="pdf-delete-confirm">
                      <span className="muted">Delete this PDF and its bookmarks/notes?</span>
                      <div className="tool-group">
                        <button
                          type="button"
                          className="pixel-btn mini-btn danger-btn"
                          onClick={() => handleConfirmDeletePdf(selectedPdf.id)}
                        >
                          Yes, Delete
                        </button>
                        <button
                          type="button"
                          className="pixel-btn mini-btn"
                          onClick={() => setConfirmDeleteId(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="modal-actions">
                      <button
                        type="button"
                        className="pixel-btn"
                        onClick={() => {
                          const targetId = selectedPdf.id
                          setSelectedPdfId(null)
                          setActivePdfId(targetId)
                        }}
                      >
                        <span className="ctx-heart">♥</span> Read PDF
                      </button>
                      <button
                        type="button"
                        className="pixel-btn"
                        onClick={() => openPdfEdit(selectedPdf)}
                      >
                        <PixelPencil /> Edit
                      </button>
                      <button
                        type="button"
                        className="pixel-btn"
                        onClick={() => handleDownloadPdf(selectedPdf)}
                      >
                        ↓ Download
                      </button>
                      <button
                        type="button"
                        className="pixel-btn danger-btn"
                        onClick={() => setConfirmDeleteId(selectedPdf.id)}
                      >
                        <PixelBin /> Delete
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </PixelWindow>
          </div>
        </div>
      )}

      {editDraft && (
        <div className="modal-backdrop" onClick={() => setEditDraft(null)}>
          <div
            className="modal-slot edit-dialog-slot"
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-pdf-title"
            onClick={(event) => event.stopPropagation()}
          >
            <PixelWindow title="edit_pdf.dlg" onClose={() => setEditDraft(null)}>
              <form className="shelf-dialog-form" onSubmit={handleSavePdfEdit}>
                <h2 id="edit-pdf-title">Edit PDF</h2>
                <label className="book-edit-field">
                  <span className="muted">Title *</span>
                  <input
                    type="text"
                    className="pixel-input"
                    value={editDraft.title}
                    onChange={(event) =>
                      setEditDraft((prev) => ({ ...prev, title: event.target.value }))
                    }
                    required
                  />
                </label>
                <label className="book-edit-field">
                  <span className="muted">Author</span>
                  <input
                    type="text"
                    className="pixel-input"
                    placeholder="e.g. Author or Source"
                    value={editDraft.author}
                    onChange={(event) =>
                      setEditDraft((prev) => ({ ...prev, author: event.target.value }))
                    }
                  />
                </label>
                <label className="book-edit-field">
                  <span className="muted">Tags (comma-separated)</span>
                  <input
                    type="text"
                    className="pixel-input"
                    placeholder="e.g. Study, Medicine, Research"
                    value={editDraft.tags}
                    onChange={(event) =>
                      setEditDraft((prev) => ({ ...prev, tags: event.target.value }))
                    }
                  />
                </label>
                <div className="book-edit-row">
                  <label className="book-edit-field">
                    <span className="muted">Status</span>
                    <select
                      className="pixel-select"
                      value={editDraft.status}
                      onChange={(event) =>
                        setEditDraft((prev) => ({ ...prev, status: event.target.value }))
                      }
                    >
                      {PDF_STATUSES.map((status) => (
                        <option key={status} value={status}>
                          {status}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="book-edit-field">
                    <span className="muted">Rating</span>
                    <select
                      className="pixel-select"
                      value={editDraft.rating}
                      onChange={(event) =>
                        setEditDraft((prev) => ({ ...prev, rating: event.target.value }))
                      }
                    >
                      {RATING_OPTIONS.map((rating) => (
                        <option key={rating} value={rating}>
                          {rating === '—' ? '—' : `★ ${rating}`}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="book-edit-field">
                    <span className="muted">
                      Last Page Read{editDraft.totalPages > 0 ? ` (0–${editDraft.totalPages})` : ''}
                    </span>
                    <input
                      type="number"
                      className="pixel-input"
                      min="0"
                      max={editDraft.totalPages > 0 ? editDraft.totalPages : undefined}
                      value={editDraft.lastPage}
                      onChange={(event) =>
                        setEditDraft((prev) => ({ ...prev, lastPage: event.target.value }))
                      }
                    />
                  </label>
                </div>
                <label className="book-edit-field">
                  <span className="muted">Notes</span>
                  <textarea
                    className="pixel-input book-edit-desc"
                    rows="3"
                    placeholder="Personal summary, study notes, or reminders..."
                    value={editDraft.notes}
                    onChange={(event) =>
                      setEditDraft((prev) => ({ ...prev, notes: event.target.value }))
                    }
                  />
                </label>
                <div className="book-edit-field">
                  <span className="muted">Cover (Auto Page-1 Thumbnail or Custom Cover)</span>
                  <CoverPicker
                    tone={editDraft.coverTone}
                    coverImage={
                      editDraft.usePixelCover
                        ? ''
                        : editDraft.coverImage || editDraft.thumbnail
                    }
                    frame={editDraft.coverFrame}
                    onToneChange={(nextTone) =>
                      setEditDraft((prev) => ({
                        ...prev,
                        coverTone: nextTone,
                        usePixelCover: true,
                        coverImage: '',
                      }))
                    }
                    onImageChange={(nextImg) =>
                      setEditDraft((prev) => ({
                        ...prev,
                        coverImage: nextImg,
                        usePixelCover: !nextImg,
                      }))
                    }
                    onFrameChange={(nextFrame) =>
                      setEditDraft((prev) => ({ ...prev, coverFrame: nextFrame }))
                    }
                  />
                  {editDraft.thumbnail && (editDraft.coverImage || editDraft.usePixelCover) && (
                    <div className="tool-group pdf-restore-thumb-row">
                      <button
                        type="button"
                        className="pixel-btn mini-btn"
                        onClick={() =>
                          setEditDraft((prev) => ({
                            ...prev,
                            coverImage: '',
                            usePixelCover: false,
                          }))
                        }
                      >
                        ↺ Restore Page-1 PDF Thumbnail
                      </button>
                    </div>
                  )}
                </div>
                <div className="modal-actions">
                  <button type="submit" className="pixel-btn">
                    ♥ Save
                  </button>
                  <button
                    type="button"
                    className="pixel-btn"
                    onClick={() => setEditDraft(null)}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </PixelWindow>
          </div>
        </div>
      )}
    </>
  )
}
