import { useEffect, useRef, useState } from 'react'
import { CoverArt } from './CoverArt.jsx'
import {
  convertEpubToPdf,
  convertPdfToEpub,
  triggerBlobDownload,
} from './converterEngine.js'
import { EpubEditorView } from './EpubEditorView.jsx'
import { formatPdfFileSize } from './pdfEngine.js'
import { PdfEditorView } from './PdfEditorView.jsx'
import { PixelWindow } from './PixelWindow.jsx'
import {
  loadPdfFileRecord,
  normalizePdfRecord,
  savePdfFileRecord,
} from './storage.js'

const CONVERT_SUBTAB_KEY = 'pink-shelf-convert-subtab'

const SUBTABS = [
  { id: 'converter', label: 'Converter' },
  { id: 'pdf-editor', label: 'PDF Editor' },
  { id: 'epub-editor', label: 'EPUB Editor' },
]

const PDF_PAGE_FORMATS = [
  { id: 'a4', label: 'A4' },
  { id: 'a5', label: 'A5 (Compact)' },
  { id: 'letter', label: 'US Letter' },
]

function loadSavedSubTab() {
  try {
    const saved = localStorage.getItem(CONVERT_SUBTAB_KEY)
    if (saved && SUBTABS.some((t) => t.id === saved)) return saved
  } catch {
    /* Fall back to Converter. */
  }
  return 'converter'
}

function stripExt(name) {
  return String(name || '')
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .trim()
}

const uid = (prefix) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`

export function ConvertEditView({
  libraryBooks = [],
  bookCovers = {},
  pdfLibrary = [],
  onSaveConvertedPdf,
  onOverwriteLibraryPdf,
  onSaveConvertedBook,
  onOverwriteLibraryBook,
  onOpenLibrarySection,
  rememberLastOpen = true,
  resetTick = 0,
}) {
  const [subTab, setSubTab] = useState(() =>
    rememberLastOpen ? loadSavedSubTab() : 'converter',
  )
  const [direction, setDirection] = useState('epub-to-pdf') // 'epub-to-pdf' | 'pdf-to-epub'
  const [sourceType, setSourceType] = useState('upload') // 'upload' | 'library'
  const [uploadedFile, setUploadedFile] = useState(null)
  const [selectedLibraryId, setSelectedLibraryId] = useState('')
  const [titleOverride, setTitleOverride] = useState('')
  const [authorOverride, setAuthorOverride] = useState('')
  const [pdfFormat, setPdfFormat] = useState('a4')
  const [pdfToEpubMode, setPdfToEpubMode] = useState('reflowable') // 'reflowable' | 'images'
  const [dragOver, setDragOver] = useState(false)

  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState({ percent: 0, label: '' })
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)
  const [savedNotice, setSavedNotice] = useState('')
  const [savingToLibrary, setSavingToLibrary] = useState(false)
  const lastResetTick = useRef(resetTick)

  useEffect(() => {
    try {
      if (rememberLastOpen) {
        localStorage.setItem(CONVERT_SUBTAB_KEY, subTab)
      } else {
        localStorage.removeItem(CONVERT_SUBTAB_KEY)
      }
    } catch {
      /* Ignore storage restrictions. */
    }
  }, [subTab, rememberLastOpen])

  useEffect(() => {
    if (resetTick !== lastResetTick.current) {
      lastResetTick.current = resetTick
      if (!rememberLastOpen) {
        setSubTab('converter')
      }
    }
  }, [resetTick, rememberLastOpen])

  const isEpubToPdf = direction === 'epub-to-pdf'
  const availableLibraryItems = isEpubToPdf ? libraryBooks : pdfLibrary

  function switchDirection(nextDir) {
    if (busy || nextDir === direction) return
    setDirection(nextDir)
    setUploadedFile(null)
    setSelectedLibraryId('')
    setTitleOverride('')
    setAuthorOverride('')
    setError('')
    setResult(null)
    setSavedNotice('')
    setProgress({ percent: 0, label: '' })
  }

  function handleSelectUploadedFile(file) {
    if (!file) return
    setError('')
    setResult(null)
    setSavedNotice('')
    const lower = (file.name || '').toLowerCase()
    if (isEpubToPdf && !lower.endsWith('.epub') && file.type !== 'application/epub+zip') {
      setError('Please pick a valid .epub file for EPUB → PDF conversion.')
      return
    }
    if (!isEpubToPdf && !lower.endsWith('.pdf') && file.type !== 'application/pdf') {
      setError('Please pick a valid .pdf file for PDF → EPUB conversion.')
      return
    }
    setUploadedFile(file)
    setSourceType('upload')
    setTitleOverride(stripExt(file.name))
    setAuthorOverride('')
  }

  function handleSelectLibraryItem(id) {
    setSelectedLibraryId(id)
    setError('')
    setResult(null)
    setSavedNotice('')
    const item = availableLibraryItems.find((entry) => entry.id === id)
    if (item) {
      setTitleOverride(item.title || '')
      setAuthorOverride(item.author || '')
    } else {
      setTitleOverride('')
      setAuthorOverride('')
    }
  }

  function handleDrop(event) {
    event.preventDefault()
    setDragOver(false)
    if (busy) return
    const file = event.dataTransfer?.files?.[0]
    if (file) handleSelectUploadedFile(file)
  }

  const canConvert =
    !busy &&
    (sourceType === 'upload'
      ? Boolean(uploadedFile)
      : Boolean(selectedLibraryId && availableLibraryItems.some((item) => item.id === selectedLibraryId)))

  async function handleRunConversion() {
    if (!canConvert) return
    setBusy(true)
    setError('')
    setResult(null)
    setSavedNotice('')
    setProgress({ percent: 3, label: 'Starting conversion…' })

    try {
      if (isEpubToPdf) {
        if (sourceType === 'upload') {
          const out = await convertEpubToPdf({
            file: uploadedFile,
            titleOverride,
            authorOverride,
            pageFormat: pdfFormat,
            onProgress: (p) => setProgress(p),
          })
          setResult(out)
        } else {
          const libBook = libraryBooks.find((b) => b.id === selectedLibraryId)
          if (!libBook) throw new Error('Selected Library book was not found.')
          const coverImg = bookCovers[libBook.id]?.coverImage || ''
          const out = await convertEpubToPdf({
            libraryBook: libBook,
            coverImageOverride: coverImg,
            titleOverride,
            authorOverride,
            pageFormat: pdfFormat,
            onProgress: (p) => setProgress(p),
          })
          setResult(out)
        }
      } else {
        if (sourceType === 'upload') {
          const out = await convertPdfToEpub({
            file: uploadedFile,
            mode: pdfToEpubMode,
            titleOverride,
            authorOverride,
            onProgress: (p) => setProgress(p),
          })
          setResult(out)
        } else {
          const libPdf = pdfLibrary.find((p) => p.id === selectedLibraryId)
          if (!libPdf) throw new Error('Selected PDF was not found in your Library.')
          setProgress({ percent: 6, label: `Loading "${libPdf.title}" from PDF Library…` })
          const fileRec = await loadPdfFileRecord(libPdf.id)
          if (!fileRec?.pdfData) {
            throw new Error(
              'The PDF file data was not found on this device. Sync from Google Drive or upload the .pdf file directly.',
            )
          }
          const out = await convertPdfToEpub({
            pdfSource: fileRec.pdfData,
            libraryPdf: libPdf,
            mode: pdfToEpubMode,
            titleOverride,
            authorOverride,
            onProgress: (p) => setProgress(p),
          })
          setResult(out)
        }
      }
    } catch (err) {
      setError(err?.message || 'Conversion failed. Please verify the file and try again.')
      setProgress({ percent: 0, label: '' })
    } finally {
      setBusy(false)
    }
  }

  async function handleSaveResultToLibrary() {
    if (!result || savingToLibrary) return
    setSavingToLibrary(true)
    setError('')
    try {
      if (result.direction === 'epub-to-pdf') {
        const id = uid('pdf')
        await savePdfFileRecord(id, {
          fileName: result.fileName,
          size: result.fileSize,
          pdfData: result.pdfDataUrl,
        })
        const record = normalizePdfRecord({
          id,
          title: result.title,
          author: result.author,
          notes: result.description || `Converted from EPUB (${result.chapterCount} chapters).`,
          tags: 'Converted',
          status: 'Unread',
          rating: '—',
          dateAdded: new Date().toISOString().slice(0, 10),
          lastRead: '',
          lastPage: 0,
          totalPages: result.totalPages,
          progress: '0%',
          fileName: result.fileName,
          fileSize: result.fileSize,
          thumbnail: result.thumbnail || '',
          coverImage: '',
          usePixelCover: false,
          coverTone: 'pink',
          coverFrame: 'classic',
          bookmarks: [],
          pageNotes: [],
        })
        onSaveConvertedPdf?.([record])
        setSavedNotice('Saved to your PDF Library!')
      } else {
        onSaveConvertedBook?.(result.libraryBookDraft)
        setSavedNotice('Saved to your Bookshelves Library!')
      }
    } catch (err) {
      setError(err?.message || 'Could not save the converted file to your Library.')
    } finally {
      setSavingToLibrary(false)
    }
  }

  return (
    <PixelWindow title="convert_edit.exe">
      <div className="convert-shell">
        <div className="lists-header convert-header">
          <div>
            <h2>Convert &amp; Edit</h2>
            <p className="muted">
              Convert between EPUB and PDF right in your browser — 100% private and offline-friendly.
            </p>
          </div>
          <div className="btn-segment convert-subtabs" role="tablist" aria-label="Convert and Edit tools">
            {SUBTABS.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                className="pixel-btn"
                aria-selected={subTab === item.id}
                aria-pressed={subTab === item.id}
                onClick={() => setSubTab(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {subTab === 'converter' && (
          <div className="convert-panel">
            <div className="convert-direction-bar">
              <div className="btn-segment convert-direction-seg" role="group" aria-label="Conversion direction">
                <button
                  type="button"
                  className="pixel-btn"
                  aria-pressed={isEpubToPdf}
                  disabled={busy}
                  onClick={() => switchDirection('epub-to-pdf')}
                >
                  EPUB → PDF
                </button>
                <button
                  type="button"
                  className="pixel-btn"
                  aria-pressed={!isEpubToPdf}
                  disabled={busy}
                  onClick={() => switchDirection('pdf-to-epub')}
                >
                  PDF → EPUB
                </button>
              </div>
              <span className="muted convert-dir-hint">
                {isEpubToPdf
                  ? 'Turn an EPUB e-book into a clean printable PDF.'
                  : 'Turn a PDF into a readable EPUB with Reflowable Text or Image Pages.'}
              </span>
            </div>

            <div className="convert-grid">
              <div className="convert-card">
                <div className="convert-card-head">
                  <h3>1. Choose Source</h3>
                  <div className="btn-segment" role="group" aria-label="Choose file source">
                    <button
                      type="button"
                      className="pixel-btn"
                      aria-pressed={sourceType === 'upload'}
                      disabled={busy}
                      onClick={() => {
                        setSourceType('upload')
                        setError('')
                        setResult(null)
                        setSavedNotice('')
                      }}
                    >
                      Upload File
                    </button>
                    <button
                      type="button"
                      className="pixel-btn"
                      aria-pressed={sourceType === 'library'}
                      disabled={busy}
                      onClick={() => {
                        setSourceType('library')
                        setError('')
                        setResult(null)
                        setSavedNotice('')
                      }}
                    >
                      From Library ({availableLibraryItems.length})
                    </button>
                  </div>
                </div>

                {sourceType === 'upload' ? (
                  <div
                    className={`convert-dropzone${dragOver ? ' is-drag-over' : ''}`}
                    onDragOver={(e) => {
                      e.preventDefault()
                      if (!busy) setDragOver(true)
                    }}
                    onDragLeave={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget)) setDragOver(false)
                    }}
                    onDrop={handleDrop}
                  >
                    <label className={`pixel-btn upload-btn${busy ? ' is-busy' : ''}`}>
                      {uploadedFile
                        ? `↑ Change ${isEpubToPdf ? '.epub' : '.pdf'} File`
                        : `↑ Choose ${isEpubToPdf ? '.epub' : '.pdf'} File`}
                      <input
                        type="file"
                        accept={isEpubToPdf ? '.epub,application/epub+zip' : '.pdf,application/pdf'}
                        className="sr-only"
                        disabled={busy}
                        onChange={(e) => {
                          const file = e.target.files?.[0]
                          e.target.value = ''
                          if (file) handleSelectUploadedFile(file)
                        }}
                      />
                    </label>
                    {uploadedFile ? (
                      <div className="convert-file-pill">
                        <strong>{uploadedFile.name}</strong>
                        <span className="muted">{formatPdfFileSize(uploadedFile.size)}</span>
                      </div>
                    ) : (
                      <p className="muted convert-drop-hint">
                        Or drag &amp; drop a {isEpubToPdf ? '.epub' : '.pdf'} file right here.
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="convert-lib-picker">
                    {availableLibraryItems.length === 0 ? (
                      <p className="muted">
                        {isEpubToPdf
                          ? 'No books in your Bookshelves yet. Upload an .epub above or add a book to your Library first.'
                          : 'No PDFs in your PDF Library yet. Upload a .pdf above or add one in Library → PDFs first.'}
                      </p>
                    ) : (
                      <label className="book-edit-field">
                        <span className="muted">
                          {isEpubToPdf ? 'Pick a Book from your Library' : 'Pick a PDF from your PDF Library'}
                        </span>
                        <select
                          className="pixel-select"
                          disabled={busy}
                          value={selectedLibraryId}
                          onChange={(e) => handleSelectLibraryItem(e.target.value)}
                        >
                          <option value="">— Choose from Library —</option>
                          {availableLibraryItems.map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.title}
                              {item.author ? ` — ${item.author}` : ''}
                              {!isEpubToPdf && item.totalPages ? ` (${item.totalPages}p)` : ''}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </div>
                )}
              </div>

              <div className="convert-card">
                <div className="convert-card-head">
                  <h3>2. Output Options</h3>
                </div>

                <div className="convert-options-stack">
                  <div className="book-edit-row">
                    <label className="book-edit-field">
                      <span className="muted">Title (optional override)</span>
                      <input
                        type="text"
                        className="pixel-input"
                        placeholder="Auto-detected from file"
                        disabled={busy}
                        value={titleOverride}
                        onChange={(e) => setTitleOverride(e.target.value)}
                      />
                    </label>
                    <label className="book-edit-field">
                      <span className="muted">Author (optional override)</span>
                      <input
                        type="text"
                        className="pixel-input"
                        placeholder="Auto-detected from file"
                        disabled={busy}
                        value={authorOverride}
                        onChange={(e) => setAuthorOverride(e.target.value)}
                      />
                    </label>
                  </div>

                  {isEpubToPdf ? (
                    <div className="convert-mode-box">
                      <span className="muted control-caption">PDF Page Size</span>
                      <div className="btn-segment" role="group" aria-label="Output PDF page size">
                        {PDF_PAGE_FORMATS.map((fmt) => (
                          <button
                            key={fmt.id}
                            type="button"
                            className="pixel-btn"
                            aria-pressed={pdfFormat === fmt.id}
                            disabled={busy}
                            onClick={() => setPdfFormat(fmt.id)}
                          >
                            {fmt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="convert-mode-box">
                      <span className="muted control-caption">EPUB Layout Mode</span>
                      <div className="btn-segment" role="group" aria-label="PDF to EPUB mode">
                        <button
                          type="button"
                          className="pixel-btn"
                          aria-pressed={pdfToEpubMode === 'reflowable'}
                          disabled={busy}
                          onClick={() => setPdfToEpubMode('reflowable')}
                        >
                          Reflowable Text
                        </button>
                        <button
                          type="button"
                          className="pixel-btn"
                          aria-pressed={pdfToEpubMode === 'images'}
                          disabled={busy}
                          onClick={() => setPdfToEpubMode('images')}
                        >
                          Image Pages
                        </button>
                      </div>
                      <p className="muted convert-mode-desc">
                        {pdfToEpubMode === 'reflowable'
                          ? 'Extracts selectable text into clean XHTML chapters — ideal for novels, papers, and text books.'
                          : 'Renders every PDF page as a crisp full-page image inside the EPUB — ideal for manga, comics, and scanned PDFs.'}
                      </p>
                    </div>
                  )}

                  <div className="convert-run-row">
                    <button
                      type="button"
                      className="pixel-btn convert-run-btn"
                      disabled={!canConvert}
                      onClick={handleRunConversion}
                    >
                      {busy
                        ? 'Converting…'
                        : isEpubToPdf
                          ? '✦ Convert EPUB → PDF'
                          : '✦ Convert PDF → EPUB'}
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {busy && (
              <div className="convert-progress-box" role="status" aria-live="polite">
                <div className="convert-progress-head">
                  <strong>{progress.label || 'Converting…'}</strong>
                  <span className="tag">{Math.round(progress.percent || 0)}%</span>
                </div>
                <div
                  className="goal-track convert-pixel-track"
                  role="progressbar"
                  aria-valuenow={Math.round(progress.percent || 0)}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className="goal-fill convert-pixel-fill"
                    style={{ width: `${Math.min(100, Math.max(4, Math.round(progress.percent || 0)))}%` }}
                  />
                </div>
              </div>
            )}

            {error && (
              <div className="convert-error-box" role="alert">
                <strong>Conversion Error:</strong> {error}
              </div>
            )}

            {result && !busy && (
              <div className="convert-result-card">
                <div className="cover-slot continue-cover">
                  <CoverArt
                    tone="pink"
                    coverImage={result.direction === 'epub-to-pdf' ? result.thumbnail : result.coverImage}
                    title={result.title}
                  />
                </div>
                <div className="convert-result-copy">
                  <span className="tag">
                    {result.direction === 'epub-to-pdf' ? 'PDF Ready' : 'EPUB Ready'}
                  </span>
                  <h3>{result.title}</h3>
                  <p className="muted">
                    {result.author ? `${result.author} · ` : ''}
                    {result.direction === 'epub-to-pdf'
                      ? `${result.totalPages} ${result.totalPages === 1 ? 'page' : 'pages'} · ${result.chapterCount} ${result.chapterCount === 1 ? 'chapter' : 'chapters'}`
                      : `${result.pageCount} ${result.pageCount === 1 ? 'page' : 'pages'} · ${result.mode === 'images' ? 'Image Pages' : 'Reflowable Text'}`}
                    {' · '}
                    {formatPdfFileSize(result.fileSize)}
                  </p>
                  {result.warning && (
                    <div className="convert-warn-note">
                      <span>{result.warning}</span>
                      <button
                        type="button"
                        className="pixel-btn mini-btn"
                        onClick={() => {
                          setPdfToEpubMode('images')
                          setResult(null)
                          setSavedNotice('')
                        }}
                      >
                        Switch to Image Pages
                      </button>
                    </div>
                  )}
                  <div className="tool-group convert-result-actions">
                    <button
                      type="button"
                      className="pixel-btn"
                      onClick={() => {
                        triggerBlobDownload(result.blob, result.fileName).catch((err) => {
                          setError(err?.message || 'Could not export the converted file.')
                        })
                      }}
                    >
                      ↓ Download {result.direction === 'epub-to-pdf' ? '.pdf' : '.epub'}
                    </button>
                    <button
                      type="button"
                      className="pixel-btn"
                      disabled={savingToLibrary || Boolean(savedNotice)}
                      onClick={handleSaveResultToLibrary}
                    >
                      {savingToLibrary
                        ? 'Saving…'
                        : savedNotice
                          ? `♥ ${savedNotice}`
                          : result.direction === 'epub-to-pdf'
                            ? '♥ Save to PDF Library'
                            : '♥ Save to Library'}
                    </button>
                    {savedNotice && onOpenLibrarySection && (
                      <button
                        type="button"
                        className="pixel-btn mini-btn"
                        onClick={() =>
                          onOpenLibrarySection(
                            result.direction === 'epub-to-pdf' ? 'pdfs' : 'books',
                          )
                        }
                      >
                        Open in Library →
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {subTab === 'pdf-editor' && (
          <PdfEditorView
            pdfLibrary={pdfLibrary}
            onSaveEditedPdf={onSaveConvertedPdf}
            onOverwriteLibraryPdf={onOverwriteLibraryPdf}
            onOpenPdfLibrary={() => onOpenLibrarySection?.('pdfs')}
          />
        )}

        {subTab === 'epub-editor' && (
          <EpubEditorView
            libraryBooks={libraryBooks}
            bookCovers={bookCovers}
            onSaveEditedBook={onSaveConvertedBook}
            onOverwriteLibraryBook={onOverwriteLibraryBook}
            onOpenBooksLibrary={() => onOpenLibrarySection?.('books')}
          />
        )}
      </div>
    </PixelWindow>
  )
}
