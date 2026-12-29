import { useEffect, useMemo, useRef, useState } from 'react'
import { CoverArt } from './CoverArt.jsx'
import { PixelWindow } from './PixelWindow.jsx'
import { triggerBlobDownload } from './converterEngine.js'
import {
  bookUsesCustomChapterNumbering,
  formatChapterTocDisplay,
  getChapterTocDisplayParts,
  suggestNextNumberLabel,
  toRomanNumeral,
} from './chapterNumbering.js'
import {
  EPUB_LANGUAGE_OPTIONS,
  applyBlockAlignment,
  applyBlockImageMaxHeight,
  buildChapterOriginMap,
  buildInternalLinkHref,
  chapterHasFullSinglePageWrapper,
  createBlankEpubChapter,
  createChapterFromSource,
  createNewPageFromSelectionInChapter,
  dehydrateVisualEditorHtml,
  describeDomContent,
  ensureChapterHasPageAnchorHtml,
  extractSelectionForPagePreview,
  extractSelectionPreview,
  findActiveEditableBlock,
  getBlockLayoutMeta,
  getSelectionRangeSnapshot,
  hydrateChapterHtmlForVisualPreview,
  insertPageBreakAroundBlock,
  mergeChapterBodyHtml,
  mergeChaptersIntoOne,
  mergePageWithPrevious,
  moveBlockInDom,
  moveBlockRelativeToTarget,
  moveChaptersIntoExisting,
  moveSelectionToExistingPage,
  openLibraryBookForEditing,
  parseChapterPages,
  readCoverImageUpload,
  rebaseChapterFragmentUrls,
  rebuildEditedEpub,
  resetChapterOriginIndices,
  resolveDomNodePath,
  resolveInternalLinkTarget,
  serializeDomNodePath,
  serializePagesToChapterHtml,
  splitChapterPreview,
  splitPageAtCursorPreview,
  toggleChapterPageFitSinglePage,
  toggleChapterSinglePageHtml,
  unpackEpubForEditing,
  unwrapInternalLinkInDom,
  unwrapSinglePageElement,
  updateChapterPageTitle,
  updateInternalLinkInDom,
  wrapSelectionInInternalLinkPreview,
  wrapSelectionInSinglePagePreview,
} from './epubEditorEngine.js'
import { epubDataUrlToFile, loadEpubFileRecord } from './storage.js'
import {
  PixelLink,
  PixelMovePage,
  PixelNewPage,
  PixelPageLock,
  PixelPencil,
  PixelScissors,
} from './icons.jsx'
import { formatPdfFileSize } from './pdfEngine.js'

const MAX_UNDO = 25

function cloneChapters(chapters) {
  return chapters.map((ch) => ({
    ...ch,
    originIndices: Array.isArray(ch.originIndices) ? [...ch.originIndices] : [],
  }))
}

function formatContentCount(stats) {
  if (!stats) return ''
  const parts = []
  if (stats.wordCount > 0) {
    parts.push(`${stats.wordCount} ${stats.wordCount === 1 ? 'word' : 'words'}`)
  }
  if (stats.mediaCount > 0) {
    parts.push(`${stats.mediaCount} ${stats.mediaCount === 1 ? 'image' : 'images'}`)
  }
  return parts.join(' · ') || 'Empty'
}

function getCaretRangeAtPoint(clientX, clientY, rootEl) {
  if (!rootEl || typeof document === 'undefined') return null
  try {
    if (typeof document.caretPositionFromPoint === 'function') {
      const pos = document.caretPositionFromPoint(clientX, clientY)
      if (pos?.offsetNode && rootEl.contains(pos.offsetNode)) {
        const range = document.createRange()
        range.setStart(pos.offsetNode, pos.offset)
        range.collapse(true)
        return range
      }
    }
    if (typeof document.caretRangeFromPoint === 'function') {
      const range = document.caretRangeFromPoint(clientX, clientY)
      if (range && rootEl.contains(range.startContainer)) {
        range.collapse(true)
        return range
      }
    }
  } catch {
    /* Ignore unsupported caret hit-test errors. */
  }
  return null
}

function findSelectableMediaElement(target, rootEl) {
  if (!target || !rootEl || target.nodeType !== 1) return null
  if (!rootEl.contains(target)) return null
  // Let clicks on caption text keep normal text cursor behavior
  if (target.closest('figcaption')) return null
  const fig = target.closest('figure')
  if (fig && rootEl.contains(fig)) return fig
  const svg = target.closest('svg')
  if (svg && rootEl.contains(svg)) return svg
  const img = target.closest('img')
  if (img && rootEl.contains(img)) return img
  return null
}

function isPointNearRange(range, clientX, clientY, pad = 12) {
  if (!range || range.collapsed) return false
  try {
    const rects = range.getClientRects()
    for (const r of rects) {
      if (
        clientX >= r.left - pad &&
        clientX <= r.right + pad &&
        clientY >= r.top - pad &&
        clientY <= r.bottom + pad
      ) {
        return true
      }
    }
    const box = range.getBoundingClientRect()
    if (
      box.width > 0 &&
      box.height > 0 &&
      clientX >= box.left - pad &&
      clientX <= box.right + pad &&
      clientY >= box.top - pad &&
      clientY <= box.bottom + pad
    ) {
      return true
    }
  } catch {
    return false
  }
  return false
}

function buildSnapshotForNode(rootEl, node) {
  if (!rootEl || !node || !rootEl.contains(node) || !node.parentNode) return null
  const parentPath = serializeDomNodePath(rootEl, node.parentNode)
  if (!parentPath) return null
  const idx = Array.prototype.indexOf.call(node.parentNode.childNodes, node)
  if (idx < 0) return null
  return {
    startPath: parentPath,
    startOffset: idx,
    endPath: parentPath,
    endOffset: idx + 1,
    collapsed: false,
  }
}

export function EpubEditorView({
  libraryBooks = [],
  bookCovers = {},
  onSaveEditedBook,
  onOverwriteLibraryBook,
  onOpenBooksLibrary,
}) {
  const [project, setProject] = useState(null)
  const [activeChapterId, setActiveChapterId] = useState(null)
  const [editorMode, setEditorMode] = useState('visual') // 'visual' | 'code'
  const [metaExpanded, setMetaExpanded] = useState(true)
  const [sourceBookId, setSourceBookId] = useState(null)
  const [libraryPickId, setLibraryPickId] = useState('')
  const [dragOverOpen, setDragOverOpen] = useState(false)
  const [draggingChId, setDraggingChId] = useState(null)
  const [dragTargetChId, setDragTargetChId] = useState(null)
  const [renamingChId, setRenamingChId] = useState(null)
  const [renameDraft, setRenameDraft] = useState('')
  const [checkedChIds, setCheckedChIds] = useState([])
  const [expandedChIds, setExpandedChIds] = useState([])
  const [checkHintPulse, setCheckHintPulse] = useState(false)
  const [undoStack, setUndoStack] = useState([])
  const [visualSyncVersion, setVisualSyncVersion] = useState(0)
  const [selectionInfo, setSelectionInfo] = useState({
    hasSelection: false,
    hasCursor: false,
    wordCount: 0,
    mediaCount: 0,
  })
  const [editorCtxMenu, setEditorCtxMenu] = useState(null)
  const [chapterModal, setChapterModal] = useState(null)
  const [activeBlockUi, setActiveBlockUi] = useState(null)
  const [activeLinkUi, setActiveLinkUi] = useState(null)

  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState({ percent: 0, label: '' })
  const [error, setError] = useState('')
  const [statusMsg, setStatusMsg] = useState('')

  const visualRef = useRef(null)
  const visualStageRef = useRef(null)
  const lastLoadedVisualKey = useRef('')
  const savedRangeRef = useRef(null)
  const preRightClickRangeRef = useRef(null)
  const statusTimerRef = useRef(null)
  const lastClickedChapterIdxRef = useRef(null)
  const sourceBookMetaRef = useRef(null)
  const userEditedCoverRef = useRef(false)
  const numberEditUndoRef = useRef(null)
  const pageTitleUndoRef = useRef(null)
  const pendingScrollPageRef = useRef(null)
  const activeBlockElRef = useRef(null)
  const activeLinkElRef = useRef(null)
  const draggingBlockRef = useRef(null)
  const dropIndicatorRef = useRef({ el: null, pos: 'before' })
  const sliderUndoRecordedRef = useRef(false)

  const activeChapter = useMemo(() => {
    if (!project) return null
    return project.chapters.find((c) => c.id === activeChapterId) || project.chapters[0] || null
  }, [project, activeChapterId])

  const activeChapterIndex = useMemo(() => {
    if (!project || !activeChapter) return -1
    return project.chapters.findIndex((c) => c.id === activeChapter.id)
  }, [project, activeChapter])

  const checkedIdSet = useMemo(() => {
    if (!project) return new Set()
    const valid = new Set(project.chapters.map((c) => c.id))
    return new Set(checkedChIds.filter((id) => valid.has(id)))
  }, [checkedChIds, project?.chapters])

  const expandedIdSet = useMemo(() => new Set(expandedChIds), [expandedChIds])

  const chapterPagesMap = useMemo(() => {
    const map = new Map()
    if (!project) return map
    for (const ch of project.chapters) {
      map.set(ch.id, parseChapterPages(ch.bodyHtml))
    }
    return map
  }, [project?.chapters])

  const usesCustomNumbering = useMemo(() => {
    if (!project) return false
    return bookUsesCustomChapterNumbering(project.chapters, Boolean(project.customNumbering))
  }, [project])

  function flashStatus(message, ms = 3600) {
    if (statusTimerRef.current) clearTimeout(statusTimerRef.current)
    setStatusMsg(message)
    if (ms > 0) {
      statusTimerRef.current = setTimeout(() => setStatusMsg(''), ms)
    }
  }

  useEffect(() => {
    return () => {
      if (statusTimerRef.current) clearTimeout(statusTimerRef.current)
    }
  }, [])

  // Sync Visual contentEditable DOM when switching chapter, entering Visual mode, or applying structural edits
  useEffect(() => {
    if (editorMode !== 'visual' || !activeChapter || !visualRef.current || !project) return
    const syncKey = `${activeChapter.id}:${editorMode}:v${visualSyncVersion}`
    if (lastLoadedVisualKey.current === syncKey && document.activeElement === visualRef.current) {
      return
    }
    const hydrated = hydrateChapterHtmlForVisualPreview(
      activeChapter.bodyHtml,
      activeChapter.fullPath,
      project.assetDataUrlMap,
    )
    if (visualRef.current.innerHTML !== hydrated) {
      visualRef.current.innerHTML = hydrated
    }
    lastLoadedVisualKey.current = syncKey
    savedRangeRef.current = null
    activeBlockElRef.current = null
    activeLinkElRef.current = null
    setActiveBlockUi(null)
    setActiveLinkUi(null)
    setSelectionInfo({ hasSelection: false, hasCursor: false, wordCount: 0, mediaCount: 0 })

    const pending = pendingScrollPageRef.current
    if (pending && pending.chapterId === activeChapter.id) {
      pendingScrollPageRef.current = null
      requestAnimationFrame(() => scrollToPageInVisualEditor(pending.pageIndex))
    }
  }, [activeChapter?.id, editorMode, project?.sourceFileName, visualSyncVersion])

  // Track live text + image selection / cursor position inside the Visual Editor (desktop & touch)
  useEffect(() => {
    if (editorMode !== 'visual' || !project) return
    const handleSelectionChange = () => {
      const root = visualRef.current
      if (!root) return
      const sel = window.getSelection?.()
      if (!sel || sel.rangeCount === 0) return
      const range = sel.getRangeAt(0)
      if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return
      const snap = getSelectionRangeSnapshot(root, sel)
      if (!snap) return
      savedRangeRef.current = snap
      if (!snap.collapsed) {
        const stats = describeDomContent(range.cloneContents())
        setSelectionInfo({
          hasSelection: stats.hasContent,
          hasCursor: true,
          wordCount: stats.wordCount,
          mediaCount: stats.mediaCount,
        })
      } else {
        setSelectionInfo({
          hasSelection: false,
          hasCursor: true,
          wordCount: 0,
          mediaCount: 0,
        })
      }
    }
    document.addEventListener('selectionchange', handleSelectionChange)
    return () => document.removeEventListener('selectionchange', handleSelectionChange)
  }, [editorMode, project?.sourceFileName, activeChapter?.id])

  // Close custom context menu on outside click, Escape, or window scroll/resize
  useEffect(() => {
    if (!editorCtxMenu) return
    const closeMenu = () => setEditorCtxMenu(null)
    const onPointerDown = (event) => {
      if (event.target?.closest?.('.epube-context-menu')) return
      setEditorCtxMenu(null)
    }
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setEditorCtxMenu(null)
    }
    window.addEventListener('mousedown', onPointerDown)
    window.addEventListener('touchstart', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('resize', closeMenu)
    window.addEventListener('scroll', closeMenu, true)
    return () => {
      window.removeEventListener('mousedown', onPointerDown)
      window.removeEventListener('touchstart', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('resize', closeMenu)
      window.removeEventListener('scroll', closeMenu, true)
    }
  }, [editorCtxMenu])

  // Close link popover on outside click or Escape
  useEffect(() => {
    if (!activeLinkUi) return
    const onPointerDown = (event) => {
      if (event.target?.closest?.('.epube-link-popover')) return
      if (visualRef.current?.contains(event.target) && event.target?.closest?.('a[href]')) return
      clearActiveLinkPopover()
    }
    const onKeyDown = (event) => {
      if (event.key === 'Escape' && !chapterModal) {
        clearActiveLinkPopover()
      }
    }
    window.addEventListener('mousedown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('mousedown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [activeLinkUi, chapterModal])

  // Close chapter action modal on Escape
  useEffect(() => {
    if (!chapterModal) return
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setChapterModal(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [chapterModal])

  // Ctrl+Z undo for structural edits (when not typing inside input/textarea/contentEditable)
  useEffect(() => {
    const onKeyDown = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z' && !event.shiftKey) {
        const tag = event.target?.tagName
        if (tag === 'INPUT' || tag === 'TEXTAREA' || event.target?.isContentEditable) return
        if (undoStack.length > 0) {
          event.preventDefault()
          handleUndo()
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [undoStack, project, activeChapterId])

  function pushUndo(
    chapters,
    label = 'chapter change',
    chapterIdToRestore = activeChapter?.id ?? activeChapterId,
    customNumberingSnapshot = Boolean(project?.customNumbering),
  ) {
    setUndoStack((prev) => [
      ...prev.slice(-(MAX_UNDO - 1)),
      {
        chapters: cloneChapters(chapters),
        activeChapterId: chapterIdToRestore,
        customNumbering: customNumberingSnapshot,
        label,
      },
    ])
  }

  function handleUndo() {
    if (!project || undoStack.length === 0) return
    const entry = undoStack[undoStack.length - 1]
    const previous = Array.isArray(entry) ? entry : entry.chapters
    const prevActiveId = Array.isArray(entry) ? activeChapterId : entry.activeChapterId
    const prevCustomNum = Array.isArray(entry) ? project.customNumbering : entry.customNumbering
    const undoLabel = Array.isArray(entry) ? '' : entry.label
    setUndoStack((prev) => prev.slice(0, -1))
    setProject((prev) =>
      prev ? { ...prev, chapters: previous, customNumbering: prevCustomNum } : prev,
    )
    if (prevActiveId && previous.some((c) => c.id === prevActiveId)) {
      setActiveChapterId(prevActiveId)
    } else if (!previous.some((c) => c.id === activeChapterId)) {
      setActiveChapterId(previous[0]?.id ?? null)
    }
    setEditorCtxMenu(null)
    setChapterModal(null)
    lastClickedChapterIdxRef.current = null
    lastLoadedVisualKey.current = ''
    setVisualSyncVersion((v) => v + 1)
    flashStatus(undoLabel ? `Undid: ${undoLabel}.` : 'Undid last change.', 2600)
  }

  async function handleOpenEpubFile(file) {
    if (!file || busy) return
    setBusy(true)
    setError('')
    setStatusMsg('')
    setProgress({ percent: 5, label: 'Unpacking EPUB…' })
    try {
      const unpacked = await unpackEpubForEditing(file, (p) => setProgress(p))
      setProject(unpacked)
      setActiveChapterId(unpacked.chapters[0]?.id ?? null)
      setSourceBookId(null)
      sourceBookMetaRef.current = null
      userEditedCoverRef.current = false
      setEditorMode('visual')
      setMetaExpanded(true)
      setUndoStack([])
      setCheckedChIds([])
      setExpandedChIds([])
      lastClickedChapterIdxRef.current = null
      setEditorCtxMenu(null)
      setChapterModal(null)
      lastLoadedVisualKey.current = ''
      setVisualSyncVersion((v) => v + 1)
      flashStatus(
        `Unpacked "${unpacked.title}" (${unpacked.chapters.length} ${unpacked.chapters.length === 1 ? 'chapter' : 'chapters'}).`,
        3500,
      )
    } catch (err) {
      setError(err?.message || 'Could not unpack that EPUB file.')
    } finally {
      setBusy(false)
      setProgress({ percent: 0, label: '' })
    }
  }

  async function handleOpenLibraryBook(bookId) {
    const target = libraryBooks.find((b) => b.id === bookId)
    if (!target || busy) return
    setBusy(true)
    setError('')
    setStatusMsg('')
    const coverImg = bookCovers[target.id]?.coverImage || ''
    try {
      let loaded = null
      const storedRecord = await loadEpubFileRecord(target.id)
      if (storedRecord?.epubData) {
        const storedFile = epubDataUrlToFile(
          storedRecord.epubData,
          storedRecord.fileName || `${target.id}.epub`,
        )
        if (storedFile) {
          try {
            setProgress({ percent: 10, label: `Loading saved EPUB for "${target.title}"…` })
            const unpacked = await unpackEpubForEditing(storedFile, (p) => setProgress(p))
            // Map unpacked EPUB chapters back to Library chapter indices so annotations remap cleanly
            const libChapters = Array.isArray(target.chapters) ? target.chapters : []
            const mappedChapters = unpacked.chapters.map((ch, idx) => {
              if (unpacked.chapters.length === libChapters.length) {
                return { ...ch, originIndices: [idx] }
              }
              const pathLower = String(ch.fullPath || '').toLowerCase()
              const matchingLibIndices = []
              libChapters.forEach((lch, lIdx) => {
                if (pathLower && String(lch?.sourcePath || '').toLowerCase() === pathLower) {
                  matchingLibIndices.push(lIdx)
                }
              })
              return {
                ...ch,
                originIndices:
                  matchingLibIndices.length > 0
                    ? matchingLibIndices
                    : idx < libChapters.length
                      ? [idx]
                      : [],
              }
            })
            loaded = {
              ...unpacked,
              title: (target.title || unpacked.title || 'Untitled Book').trim(),
              author: (target.author ?? unpacked.author ?? '').trim(),
              description: (target.description ?? unpacked.description ?? '').trim(),
              coverImage: coverImg || unpacked.coverImage || '',
              coverChanged: Boolean(coverImg && coverImg !== unpacked.coverImage),
              chapters: mappedChapters,
            }
          } catch {
            loaded = null
          }
        }
      }
      if (!loaded) {
        loaded = openLibraryBookForEditing(target, coverImg)
      }

      setProject(loaded)
      setActiveChapterId(loaded.chapters[0]?.id ?? null)
      setSourceBookId(target.id)
      sourceBookMetaRef.current = {
        bookId: target.id,
        title: loaded.title || '',
        author: loaded.author || '',
        description: loaded.description || '',
        coverImage: loaded.coverImage || '',
      }
      userEditedCoverRef.current = false
      setEditorMode('visual')
      setMetaExpanded(true)
      setUndoStack([])
      setCheckedChIds([])
      setExpandedChIds([])
      lastClickedChapterIdxRef.current = null
      setEditorCtxMenu(null)
      setChapterModal(null)
      lastLoadedVisualKey.current = ''
      setVisualSyncVersion((v) => v + 1)
      flashStatus(
        `Loaded "${loaded.title}" from Library (${loaded.chapters.length} ${loaded.chapters.length === 1 ? 'chapter' : 'chapters'}).`,
        3500,
      )
    } catch (err) {
      setError(err?.message || 'Could not open that Library book in the EPUB Editor.')
    } finally {
      setBusy(false)
      setProgress({ percent: 0, label: '' })
    }
  }

  function closeProject() {
    setProject(null)
    setActiveChapterId(null)
    setSourceBookId(null)
    sourceBookMetaRef.current = null
    userEditedCoverRef.current = false
    setUndoStack([])
    setCheckedChIds([])
    setExpandedChIds([])
    lastClickedChapterIdxRef.current = null
    setEditorCtxMenu(null)
    setChapterModal(null)
    setActiveLinkUi(null)
    activeLinkElRef.current = null
    setRenamingChId(null)
    setError('')
    setStatusMsg('')
    lastLoadedVisualKey.current = ''
    savedRangeRef.current = null
  }

  function updateProjectMeta(patch) {
    setProject((prev) => (prev ? { ...prev, ...patch } : prev))
  }

  async function handleUploadCover(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setError('')
    try {
      const dataUrl = await readCoverImageUpload(file)
      userEditedCoverRef.current = true
      updateProjectMeta({ coverImage: dataUrl, coverChanged: true })
      setStatusMsg('Cover image updated!')
      setTimeout(() => setStatusMsg(''), 2400)
    } catch (err) {
      setError(err?.message || 'Could not load that cover image.')
    }
  }

  // ---- Chapter List (Spine & TOC) operations ----

  function updateChapter(chId, patch, { recordUndo = false } = {}) {
    setProject((prev) => {
      if (!prev) return prev
      if (recordUndo) pushUndo(prev.chapters)
      return {
        ...prev,
        chapters: prev.chapters.map((ch) => (ch.id === chId ? { ...ch, ...patch } : ch)),
      }
    })
  }

  function handleAddBlankChapter() {
    if (!project) return
    const snap = getLatestProjectSnapshot()
    pushUndo(snap.chapters, 'add blank chapter')
    const created = createBlankEpubChapter(snap, snap.chapters.length + 1, activeChapter)
    setProject({ ...snap, chapters: [...snap.chapters, created] })
    setActiveChapterId(created.id)
    lastLoadedVisualKey.current = ''
    setVisualSyncVersion((v) => v + 1)
  }

  function handleDeleteChapter(chId) {
    if (!project) return
    if (project.chapters.length <= 1) {
      setError('An EPUB must keep at least 1 chapter.')
      return
    }
    const snap = getLatestProjectSnapshot()
    const target = snap.chapters.find((c) => c.id === chId)
    pushUndo(snap.chapters, `delete "${target?.title || 'chapter'}"`)
    const remaining = snap.chapters.filter((ch) => ch.id !== chId)
    setProject({ ...snap, chapters: remaining })
    lastClickedChapterIdxRef.current = null
    if (activeChapterId === chId) {
      setActiveChapterId(remaining[0]?.id ?? null)
      lastLoadedVisualKey.current = ''
      setVisualSyncVersion((v) => v + 1)
    }
  }

  function handleMoveChapter(chId, offset) {
    if (!project) return
    const idx = project.chapters.findIndex((c) => c.id === chId)
    const swap = idx + offset
    if (idx < 0 || swap < 0 || swap >= project.chapters.length) return
    pushUndo(project.chapters)
    lastClickedChapterIdxRef.current = null
    setProject((prev) => {
      if (!prev) return prev
      const next = [...prev.chapters]
      ;[next[idx], next[swap]] = [next[swap], next[idx]]
      return { ...prev, chapters: next }
    })
  }

  function handleReorderChapterDrop(sourceId, targetId) {
    if (!project || !sourceId || !targetId || sourceId === targetId) return
    const fromIdx = project.chapters.findIndex((c) => c.id === sourceId)
    const toIdx = project.chapters.findIndex((c) => c.id === targetId)
    if (fromIdx < 0 || toIdx < 0) return
    pushUndo(project.chapters)
    lastClickedChapterIdxRef.current = null
    setProject((prev) => {
      if (!prev) return prev
      const next = [...prev.chapters]
      const [moved] = next.splice(fromIdx, 1)
      next.splice(toIdx, 0, moved)
      return { ...prev, chapters: next }
    })
  }

  function commitInlineRename(chId) {
    const clean = renameDraft.trim()
    if (clean) {
      updateChapter(chId, { title: clean }, { recordUndo: true })
    }
    setRenamingChId(null)
  }

  // ---- Editable Chapter Numbering & Auto-Number Helper ----

  function handleToggleChapterCheck(chId, idx, shiftKey = false) {
    if (!project || !Array.isArray(project.chapters)) return
    // Capture anchor BEFORE updating ref so React's batched state updater reads the previous click index!
    const anchorIdx = lastClickedChapterIdxRef.current
    const chaptersSnap = project.chapters
    lastClickedChapterIdxRef.current = idx

    setCheckedChIds((prev) => {
      const next = new Set(prev)
      const shouldCheck = !next.has(chId)
      if (
        shiftKey &&
        anchorIdx !== null &&
        anchorIdx >= 0 &&
        anchorIdx < chaptersSnap.length
      ) {
        const start = Math.min(anchorIdx, idx)
        const end = Math.max(anchorIdx, idx)
        for (let i = start; i <= end; i += 1) {
          const id = chaptersSnap[i]?.id
          if (!id) continue
          if (shouldCheck) next.add(id)
          else next.delete(id)
        }
      } else if (shouldCheck) {
        next.add(chId)
      } else {
        next.delete(chId)
      }
      return [...next]
    })
  }

  function handleSelectAllChecks() {
    if (!project) return
    setCheckedChIds(project.chapters.map((c) => c.id))
    lastClickedChapterIdxRef.current = project.chapters.length > 0 ? project.chapters.length - 1 : null
  }

  function handleClearAllChecks() {
    setCheckedChIds([])
    lastClickedChapterIdxRef.current = null
  }

  function beginNumberEditUndo() {
    if (!project) return
    numberEditUndoRef.current = {
      chapters: cloneChapters(project.chapters),
      customNumbering: Boolean(project.customNumbering),
      recorded: false,
    }
  }

  function handleChapterNumberChange(chId, nextVal) {
    setError('')
    if (numberEditUndoRef.current && !numberEditUndoRef.current.recorded) {
      pushUndo(
        numberEditUndoRef.current.chapters,
        'edit chapter number',
        activeChapter?.id ?? activeChapterId,
        numberEditUndoRef.current.customNumbering,
      )
      numberEditUndoRef.current.recorded = true
    }
    setProject((prev) => {
      if (!prev) return prev
      return {
        ...prev,
        customNumbering: true,
        chapters: prev.chapters.map((ch) =>
          ch.id === chId ? { ...ch, numberLabel: nextVal } : ch,
        ),
      }
    })
  }

  function finishNumberEditUndo() {
    numberEditUndoRef.current = null
  }

  function handleAutoNumberRoman() {
    if (!project) return
    setError('')
    if (checkedIdSet.size === 0) {
      setCheckHintPulse(true)
      setTimeout(() => setCheckHintPulse(false), 1200)
      setError(
        'Check the boxes next to the chapters you want Roman-numbered (or click "All"), then click Roman (I, II, III…).',
      )
      return
    }
    const snap = getLatestProjectSnapshot()
    pushUndo(snap.chapters, 'apply Roman numerals', activeChapter?.id, Boolean(snap.customNumbering))
    let counter = 0
    const nextChapters = snap.chapters.map((ch) => {
      if (!checkedIdSet.has(ch.id)) return ch
      counter += 1
      return { ...ch, numberLabel: toRomanNumeral(counter) }
    })
    setProject({ ...snap, customNumbering: true, chapters: nextChapters })
    const endRoman = toRomanNumeral(counter)
    flashStatus(
      `Applied Roman numerals (${counter === 1 ? 'I' : `I–${endRoman}`}) to ${counter} checked ${counter === 1 ? 'chapter' : 'chapters'}.`,
      3800,
    )
  }

  function handleAutoNumberArabicFromCurrent() {
    if (!project || project.chapters.length === 0) return
    setError('')
    const snap = getLatestProjectSnapshot()
    const startIdx = activeChapterIndex >= 0 ? activeChapterIndex : 0
    const startTitle = snap.chapters[startIdx]?.title || `Chapter ${startIdx + 1}`
    pushUndo(
      snap.chapters,
      `number 1, 2, 3… from "${startTitle}"`,
      activeChapter?.id,
      Boolean(snap.customNumbering),
    )
    let counter = 0
    const nextChapters = snap.chapters.map((ch, idx) => {
      if (idx < startIdx) return ch
      counter += 1
      return { ...ch, numberLabel: String(counter) }
    })
    setProject({ ...snap, customNumbering: true, chapters: nextChapters })
    flashStatus(
      `Numbered ${counter} ${counter === 1 ? 'chapter' : 'chapters'} (${counter === 1 ? '1' : `1–${counter}`}) starting from “${startTitle}”.`,
      3800,
    )
  }

  function handleClearChapterNumbers() {
    if (!project || project.chapters.length === 0) return
    setError('')
    const snap = getLatestProjectSnapshot()
    if (checkedIdSet.size > 0) {
      pushUndo(
        snap.chapters,
        'clear numbers on checked chapters',
        activeChapter?.id,
        Boolean(snap.customNumbering),
      )
      let cleared = 0
      const nextChapters = snap.chapters.map((ch) => {
        if (!checkedIdSet.has(ch.id)) return ch
        cleared += 1
        return { ...ch, numberLabel: '' }
      })
      setProject({ ...snap, customNumbering: true, chapters: nextChapters })
      flashStatus(
        `Cleared numbers on ${cleared} checked ${cleared === 1 ? 'chapter' : 'chapters'}.`,
        3400,
      )
      return
    }

    const activeHasLabel = Boolean((activeChapter?.numberLabel || '').trim())
    if (activeChapter && activeHasLabel) {
      pushUndo(
        snap.chapters,
        `clear number on "${activeChapter.title}"`,
        activeChapter.id,
        Boolean(snap.customNumbering),
      )
      const nextChapters = snap.chapters.map((ch) =>
        ch.id === activeChapter.id ? { ...ch, numberLabel: '' } : ch,
      )
      setProject({ ...snap, customNumbering: true, chapters: nextChapters })
      flashStatus(
        `Cleared number on “${activeChapter.title}” (check boxes or click All to clear multiple).`,
        3600,
      )
      return
    }

    const anyNumbered = snap.chapters.some((c) => (c.numberLabel || '').trim() !== '')
    if (!anyNumbered) {
      setProject({ ...snap, customNumbering: true })
      flashStatus('All chapter numbers are already blank (unnumbered).', 2800)
      return
    }

    pushUndo(snap.chapters, 'clear all chapter numbers', activeChapter?.id, Boolean(snap.customNumbering))
    const nextChapters = snap.chapters.map((ch) => ({ ...ch, numberLabel: '' }))
    setProject({ ...snap, customNumbering: true, chapters: nextChapters })
    flashStatus('Cleared all chapter numbers.', 3400)
  }

  // ---- Visual Editor Formatting & Chapter Untangling Commands ----

  function syncVisualDomToChapter() {
    if (!activeChapter || !visualRef.current || !project) return
    const dehydrated = dehydrateVisualEditorHtml(visualRef.current, {
      chapterPath: activeChapter.fullPath,
      assetDataUrlMap: project.assetDataUrlMap,
    })
    updateChapter(activeChapter.id, { bodyHtml: dehydrated, dirty: true })
  }

  function applyVisualCmd(cmd, value = null) {
    if (!visualRef.current) return
    visualRef.current.focus()
    try {
      document.execCommand(cmd, false, value)
    } catch {
      /* Ignore unsupported browser formatting commands. */
    }
    syncVisualDomToChapter()
  }

  function handleSwitchEditorMode(nextMode) {
    if (nextMode === editorMode) return
    setEditorCtxMenu(null)
    clearActiveBlockHighlight()
    clearActiveLinkPopover()
    if (editorMode === 'visual' && visualRef.current && activeChapter) {
      syncVisualDomToChapter()
    }
    lastLoadedVisualKey.current = ''
    setEditorMode(nextMode)
    setVisualSyncVersion((v) => v + 1)
  }

  // ---- Internal Link Inspection Popover & Link Picker Modal ----

  function clearActiveLinkPopover() {
    if (visualRef.current) {
      visualRef.current.querySelectorAll('[data-epube-active-link]').forEach((el) => {
        el.removeAttribute('data-epube-active-link')
      })
    }
    activeLinkElRef.current = null
    setActiveLinkUi(null)
  }

  function refreshActiveLinkPopover(anchorEl = activeLinkElRef.current) {
    const root = visualRef.current
    const stage = visualStageRef.current
    if (!root || !stage || !anchorEl || !root.contains(anchorEl) || !activeChapter || !project) {
      clearActiveLinkPopover()
      return
    }
    const rawHref = anchorEl.getAttribute('href') || ''
    const resolved = resolveInternalLinkTarget(rawHref, activeChapter.fullPath, project, anchorEl)
    let targetSummary = ''
    if (!resolved.isInternal) {
      targetSummary = `External: ${rawHref}`
    } else if (resolved.broken) {
      targetSummary = `Broken link (${rawHref})`
    } else {
      const chDisplay = getChapterTocDisplayParts(
        resolved.targetChapter,
        resolved.targetChapterIndex,
        usesCustomNumbering,
      ).fullText
      if (resolved.targetPage) {
        targetSummary = `${chDisplay} · ${resolved.targetPage.displayTitle}`
      } else if (resolved.fragment) {
        targetSummary = `${chDisplay} (#${resolved.fragment})`
      } else {
        targetSummary = chDisplay
      }
    }

    const stageRect = stage.getBoundingClientRect()
    const sheetRect = root.getBoundingClientRect()
    const linkRect = anchorEl.getBoundingClientRect()
    const completelyOut =
      linkRect.bottom < sheetRect.top - 10 || linkRect.top > sheetRect.bottom + 10
    const preferBelow = linkRect.bottom - stageRect.top + 8
    const preferAbove = linkRect.top - stageRect.top - 74
    const top =
      preferBelow + 72 <= stageRect.height
        ? Math.max(8, preferBelow)
        : Math.max(8, Math.min(preferAbove, Math.max(8, stageRect.height - 76)))
    const maxLeft = Math.max(8, stageRect.width - 336)
    const left = Math.max(8, Math.min(linkRect.left - stageRect.left, maxLeft))

    setActiveLinkUi({
      ...resolved,
      linkText: (anchorEl.textContent || '').replace(/\s+/g, ' ').trim(),
      targetSummary,
      top,
      left,
      hiddenByScroll: completelyOut,
    })
  }

  function selectActiveLinkElement(anchorEl) {
    const root = visualRef.current
    if (!root || !anchorEl || !root.contains(anchorEl)) {
      clearActiveLinkPopover()
      return
    }
    clearActiveBlockHighlight()
    root.querySelectorAll('[data-epube-active-link]').forEach((el) => {
      if (el !== anchorEl) el.removeAttribute('data-epube-active-link')
    })
    anchorEl.setAttribute('data-epube-active-link', 'true')
    activeLinkElRef.current = anchorEl
    refreshActiveLinkPopover(anchorEl)
  }

  function findSuggestedLinkTargetChapterId(selectedText) {
    if (!project || project.chapters.length === 0) return ''
    const clean = String(selectedText || '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
    if (clean && clean.length >= 2) {
      for (let i = 0; i < project.chapters.length; i += 1) {
        const ch = project.chapters[i]
        const display = getChapterTocDisplayParts(ch, i, usesCustomNumbering)
          .fullText.toLowerCase()
          .replace(/[^a-z0-9\s]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
        const rawTitle = (ch.title || '')
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
        if (
          rawTitle === clean ||
          display === clean ||
          (clean.length >= 4 && (rawTitle.includes(clean) || clean.includes(rawTitle)))
        ) {
          return ch.id
        }
      }
    }
    const nextCh =
      project.chapters[activeChapterIndex + 1] ||
      project.chapters.find((c) => c.id !== activeChapter?.id) ||
      project.chapters[0]
    return nextCh?.id || project.chapters[0]?.id || ''
  }

  function openLinkTargetModalFromSelection(explicitRangeSnap = null, fallbackAnchorEl = null) {
    setEditorCtxMenu(null)
    setError('')
    if (!project || !activeChapter || !visualRef.current) return
    const root = visualRef.current
    const snap = explicitRangeSnap || resolveLiveOrSavedRangeSnapshot()

    if (!snap || snap.collapsed) {
      const existingAnchor =
        (fallbackAnchorEl && root.contains(fallbackAnchorEl) ? fallbackAnchorEl : null) ||
        (activeLinkElRef.current && root.contains(activeLinkElRef.current)
          ? activeLinkElRef.current
          : null)
      if (existingAnchor) {
        openEditLinkModalForAnchor(existingAnchor)
        return
      }
      setError('Highlight text in the chapter first (e.g. "Prologue" or "Chapter 1"), then click Link to Chapter / Page.')
      return
    }

    const startNode = resolveDomNodePath(root, snap.startPath)
    const endNode = resolveDomNodePath(root, snap.endPath)
    if (!startNode || !endNode) {
      setError('Could not locate your highlighted text. Please highlight it again.')
      return
    }
    let linkText = ''
    let existingStyleMode = 'subtle'
    let preTargetChId = ''
    let preTargetPageId = ''
    let preTargetPageLabel = ''
    try {
      const r = document.createRange()
      r.setStart(
        startNode,
        Math.min(snap.startOffset, startNode.nodeType === 3 ? (startNode.nodeValue || '').length : startNode.childNodes.length),
      )
      r.setEnd(
        endNode,
        Math.min(snap.endOffset, endNode.nodeType === 3 ? (endNode.nodeValue || '').length : endNode.childNodes.length),
      )
      const frag = r.cloneContents()
      linkText = (frag.textContent || '').replace(/\s+/g, ' ').trim()
      if (!linkText && !frag.querySelector('img, svg, figure')) {
        setError('Highlight some text (or an image) first to create a link.')
        return
      }
      const startEl = startNode.nodeType === 1 ? startNode : startNode.parentElement
      const enclosingA = startEl?.closest?.('a[href]')
      if (enclosingA && root.contains(enclosingA)) {
        const res = resolveInternalLinkTarget(
          enclosingA.getAttribute('href'),
          activeChapter.fullPath,
          project,
          enclosingA,
        )
        existingStyleMode = res.styleMode || 'subtle'
        if (res.targetChapter) {
          preTargetChId = res.targetChapter.id
          if (res.targetPage) {
            preTargetPageId = res.targetPage.id
            preTargetPageLabel = res.targetPage.displayTitle
          }
        }
      }
    } catch {
      setError('Could not read your text selection. Please highlight it again.')
      return
    }

    const defaultChapterId = preTargetChId || findSuggestedLinkTargetChapterId(linkText)
    clearActiveLinkPopover()
    setChapterModal({
      type: 'link-target',
      mode: 'create',
      rangeSnapshot: snap,
      linkText: linkText || '(Selected image)',
      targetChapterId: defaultChapterId,
      targetPageId: preTargetPageId,
      targetPageLabel: preTargetPageLabel,
      styleMode: existingStyleMode,
      expandedIds: preTargetPageId && defaultChapterId ? [defaultChapterId] : [],
      searchQuery: '',
    })
  }

  function openEditLinkModalForAnchor(anchorEl = activeLinkElRef.current) {
    setEditorCtxMenu(null)
    setError('')
    const root = visualRef.current
    if (!project || !activeChapter || !root || !anchorEl || !root.contains(anchorEl)) return
    const anchorPath = serializeDomNodePath(root, anchorEl)
    if (!anchorPath) return
    const resolved = resolveInternalLinkTarget(
      anchorEl.getAttribute('href'),
      activeChapter.fullPath,
      project,
      anchorEl,
    )
    const linkText = (anchorEl.textContent || '').replace(/\s+/g, ' ').trim() || '(Link)'
    const defaultChapterId =
      resolved.targetChapter?.id || findSuggestedLinkTargetChapterId(linkText)
    const targetPageId = resolved.targetPage?.id || ''
    const targetPageLabel = resolved.targetPage?.displayTitle || ''
    setChapterModal({
      type: 'link-target',
      mode: 'edit',
      anchorPath,
      linkText,
      targetChapterId: defaultChapterId,
      targetPageId,
      targetPageLabel,
      styleMode: resolved.styleMode || 'subtle',
      expandedIds: targetPageId && defaultChapterId ? [defaultChapterId] : [],
      searchQuery: '',
    })
  }

  function handleJumpToActiveLinkTarget() {
    if (!activeLinkUi || !activeLinkUi.isInternal || activeLinkUi.broken || !activeLinkUi.targetChapter) {
      return
    }
    const targetChId = activeLinkUi.targetChapter.id
    const targetPageIdx = activeLinkUi.targetPageIndex >= 0 ? activeLinkUi.targetPageIndex : 0
    const targetSummary = activeLinkUi.targetSummary
    clearActiveLinkPopover()
    if (activeLinkUi.targetPage) {
      ensureChapterExpanded(targetChId)
    }
    handleSelectPageInDropdown(targetChId, targetPageIdx)
    flashStatus(`Jumped to ${targetSummary}.`, 2600)
  }

  function handleRemoveActiveLink() {
    const root = visualRef.current
    const anchorEl = activeLinkElRef.current
    if (!root || !anchorEl || !root.contains(anchorEl)) {
      clearActiveLinkPopover()
      return
    }
    const text = (anchorEl.textContent || '').replace(/\s+/g, ' ').trim()
    recordVisualUndoStep(text ? `remove link "${text.slice(0, 32)}"` : 'remove internal link')
    unwrapInternalLinkInDom(anchorEl)
    clearActiveLinkPopover()
    syncActiveChapterHtmlAndSinglePageFlag()
    flashStatus('Removed link (your text was kept intact).', 3000)
  }

  // ---- Active Block Highlight, Floating Block Toolbar & Drag-and-Drop Reordering ----

  function clearDropIndicator() {
    const cur = dropIndicatorRef.current
    if (cur?.el) {
      cur.el.classList.remove('epube-drop-before', 'epube-drop-after')
    }
    dropIndicatorRef.current = { el: null, pos: 'before' }
  }

  function clearActiveBlockHighlight() {
    if (visualRef.current) {
      visualRef.current.querySelectorAll('[data-epube-active-block]').forEach((el) => {
        el.removeAttribute('data-epube-active-block')
      })
    }
    activeBlockElRef.current = null
    setActiveBlockUi(null)
  }

  function refreshActiveBlockToolbar(blockEl = activeBlockElRef.current) {
    const root = visualRef.current
    const stage = visualStageRef.current
    if (!root || !stage || !blockEl || !root.contains(blockEl)) {
      clearActiveBlockHighlight()
      return
    }
    const meta = getBlockLayoutMeta(blockEl, root)
    if (!meta) {
      clearActiveBlockHighlight()
      return
    }
    const stageRect = stage.getBoundingClientRect()
    const blockRect = blockEl.getBoundingClientRect()
    const sheetRect = root.getBoundingClientRect()
    const completelyOut =
      blockRect.bottom < sheetRect.top - 10 || blockRect.top > sheetRect.bottom + 10
    const rawTop = blockRect.top - stageRect.top - 46
    const top = Math.max(8, Math.min(rawTop, Math.max(8, stageRect.height - 62)))
    setActiveBlockUi({
      ...meta,
      top,
      hiddenByScroll: completelyOut,
    })
  }

  function selectActiveBlockElement(blockEl) {
    const root = visualRef.current
    if (!root || !blockEl || !root.contains(blockEl)) {
      clearActiveBlockHighlight()
      return
    }
    root.querySelectorAll('[data-epube-active-block]').forEach((el) => {
      if (el !== blockEl) el.removeAttribute('data-epube-active-block')
    })
    blockEl.setAttribute('data-epube-active-block', 'true')
    activeBlockElRef.current = blockEl
    refreshActiveBlockToolbar(blockEl)
  }

  function recordVisualUndoStep(label) {
    const snap = getLatestProjectSnapshot()
    if (!snap) return null
    pushUndo(snap.chapters, label, activeChapter?.id, Boolean(snap.customNumbering))
    return snap
  }

  function syncActiveChapterHtmlAndSinglePageFlag() {
    if (!activeChapter || !visualRef.current || !project) return
    const dehydrated = dehydrateVisualEditorHtml(visualRef.current, {
      chapterPath: activeChapter.fullPath,
      assetDataUrlMap: project.assetDataUrlMap,
    })
    const isSingle = chapterHasFullSinglePageWrapper(dehydrated)
    updateChapter(activeChapter.id, {
      bodyHtml: dehydrated,
      fitSinglePage: isSingle,
      dirty: true,
    })
  }

  function handleMoveActiveBlock(direction) {
    const root = visualRef.current
    const blockEl = activeBlockElRef.current
    if (!root || !blockEl || !root.contains(blockEl)) return
    recordVisualUndoStep(direction === 'up' ? 'move block up' : 'move block down')
    const moved = moveBlockInDom(blockEl, root, direction)
    if (!moved) return
    syncActiveChapterHtmlAndSinglePageFlag()
    blockEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    requestAnimationFrame(() => refreshActiveBlockToolbar(blockEl))
  }

  function handleAlignActiveBlock(align) {
    const blockEl = activeBlockElRef.current
    if (!blockEl || !visualRef.current?.contains(blockEl)) return
    recordVisualUndoStep(`align image ${align}`)
    applyBlockAlignment(blockEl, align)
    syncActiveChapterHtmlAndSinglePageFlag()
    refreshActiveBlockToolbar(blockEl)
  }

  function handleResizeActiveBlockImage(pct, isFullPagePreset = false, recordUndoNow = true) {
    const blockEl = activeBlockElRef.current
    if (!blockEl || !visualRef.current?.contains(blockEl)) return
    if (recordUndoNow) {
      recordVisualUndoStep(`resize image to ${Math.round(pct)}%`)
    }
    applyBlockImageMaxHeight(blockEl, pct, isFullPagePreset)
    syncActiveChapterHtmlAndSinglePageFlag()
    refreshActiveBlockToolbar(blockEl)
  }

  function handleInsertPageBreak(where) {
    const blockEl = activeBlockElRef.current
    const root = visualRef.current
    if (!blockEl || !root || !root.contains(blockEl) || !activeChapter || !project) return
    const snap = recordVisualUndoStep(`insert page break ${where} block`)
    if (!snap) return
    const inserted = insertPageBreakAroundBlock(blockEl, where)
    if (!inserted) return
    const dehydrated = dehydrateVisualEditorHtml(root, {
      chapterPath: activeChapter.fullPath,
      assetDataUrlMap: project.assetDataUrlMap,
    })
    const pages = parseChapterPages(dehydrated)
    const normalizedHtml = serializePagesToChapterHtml(pages)
    setProject({
      ...snap,
      chapters: snap.chapters.map((ch) =>
        ch.id === activeChapter.id
          ? { ...ch, bodyHtml: normalizedHtml, fitSinglePage: false, dirty: true }
          : ch,
      ),
    })
    ensureChapterExpanded(activeChapter.id)
    clearActiveBlockHighlight()
    lastLoadedVisualKey.current = ''
    setVisualSyncVersion((v) => v + 1)
    flashStatus(`Inserted page break ${where} block (${pages.length} pages in chapter).`, 3200)
  }

  // ---- Page Management inside Chapters (Dropdown, Split, Merge, Title, Per-Page Fit) ----

  function ensureChapterExpanded(chId) {
    if (!chId) return
    setExpandedChIds((prev) => (prev.includes(chId) ? prev : [...prev, chId]))
  }

  function handleToggleChapterExpand(chId) {
    setExpandedChIds((prev) =>
      prev.includes(chId) ? prev.filter((id) => id !== chId) : [...prev, chId],
    )
  }

  function scrollToPageInVisualEditor(pageIndex) {
    const root = visualRef.current
    if (!root) return
    const pageSections = [...root.children].filter(
      (el) => el.nodeType === 1 && el.classList.contains('hongakure-page'),
    )
    let targetEl = pageSections[pageIndex] || null

    if (!targetEl && pageIndex > 0) {
      const breakEls = [...root.querySelectorAll('hr, .hongakure-page-break, .hongakure-single-page')]
      const marker = breakEls[pageIndex - 1]
      if (marker) {
        targetEl = marker.classList?.contains('hongakure-single-page')
          ? marker
          : marker.nextElementSibling || marker
      }
    }
    if (!targetEl) targetEl = root.firstElementChild || root

    try {
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' })
      root.focus({ preventScroll: true })
      const sel = window.getSelection?.()
      if (sel) {
        const r = document.createRange()
        r.selectNodeContents(targetEl)
        r.collapse(true)
        sel.removeAllRanges()
        sel.addRange(r)
      }
      if (targetEl !== root) {
        targetEl.classList.add('epube-page-jump-flash')
        setTimeout(() => targetEl.classList.remove('epube-page-jump-flash'), 900)
      }
    } catch {
      /* Ignore focus/scroll quirks. */
    }
  }

  function handleSelectPageInDropdown(chId, pageIndex) {
    setEditorCtxMenu(null)
    if (editorMode === 'visual' && visualRef.current && activeChapter && activeChapter.id !== chId) {
      syncVisualDomToChapter()
    }
    if (activeChapter?.id === chId && editorMode === 'visual') {
      scrollToPageInVisualEditor(pageIndex)
      return
    }
    pendingScrollPageRef.current = { chapterId: chId, pageIndex }
    if (editorMode !== 'visual') setEditorMode('visual')
    if (activeChapter?.id !== chId) setActiveChapterId(chId)
    lastLoadedVisualKey.current = ''
    setVisualSyncVersion((v) => v + 1)
  }

  function beginPageTitleEditUndo() {
    if (!project) return
    const snap = getLatestProjectSnapshot()
    pageTitleUndoRef.current = {
      chapters: cloneChapters(snap.chapters),
      customNumbering: Boolean(snap.customNumbering),
      recorded: false,
    }
  }

  function handlePageTitleChange(chId, pageIndex, nextTitle) {
    if (!project) return
    if (pageTitleUndoRef.current && !pageTitleUndoRef.current.recorded) {
      pushUndo(
        pageTitleUndoRef.current.chapters,
        `rename Page ${pageIndex + 1}`,
        activeChapter?.id ?? activeChapterId,
        pageTitleUndoRef.current.customNumbering,
      )
      pageTitleUndoRef.current.recorded = true
    }
    const baseSnap =
      activeChapter?.id === chId && editorMode === 'visual' ? getLatestProjectSnapshot() : project
    const updatedChapters = baseSnap.chapters.map((ch) => {
      if (ch.id !== chId) return ch
      const nextHtml = updateChapterPageTitle(ch.bodyHtml, pageIndex, nextTitle)
      return { ...ch, bodyHtml: nextHtml, dirty: true }
    })
    setProject({ ...baseSnap, chapters: updatedChapters })
    if (activeChapter?.id === chId && visualRef.current) {
      const sec = [...visualRef.current.children].filter(
        (el) => el.nodeType === 1 && el.classList.contains('hongakure-page'),
      )[pageIndex]
      if (sec) {
        const clean = String(nextTitle || '').trim()
        if (clean) sec.setAttribute('data-page-title', clean)
        else sec.removeAttribute('data-page-title')
        const isSingle = sec.classList.contains('hongakure-single-page')
        const parts = [`Page ${pageIndex + 1}`]
        if (clean) parts.push(clean)
        if (isSingle) parts.push('1-Page Lock')
        sec.setAttribute('data-epube-page-badge', parts.join(' · '))
      } else {
        lastLoadedVisualKey.current = ''
        setVisualSyncVersion((v) => v + 1)
      }
    }
  }

  function finishPageTitleEditUndo() {
    pageTitleUndoRef.current = null
  }

  function handleTogglePageFitSinglePage(chId, pageIndex) {
    if (!project) return
    setError('')
    const snap = getLatestProjectSnapshot()
    const targetCh = snap.chapters.find((c) => c.id === chId)
    if (!targetCh) return
    const res = toggleChapterPageFitSinglePage(targetCh.bodyHtml, pageIndex)
    pushUndo(
      snap.chapters,
      res.fitSinglePage
        ? `Fit to 1 Page on Page ${pageIndex + 1}`
        : `disable Fit to 1 Page on Page ${pageIndex + 1}`,
      activeChapter?.id ?? chId,
      Boolean(snap.customNumbering),
    )
    setProject({
      ...snap,
      chapters: snap.chapters.map((ch) =>
        ch.id === chId
          ? {
              ...ch,
              bodyHtml: res.bodyHtml,
              fitSinglePage: res.chapterFitSinglePage,
              dirty: true,
            }
          : ch,
      ),
    })
    if (activeChapter?.id === chId) {
      clearActiveBlockHighlight()
      lastLoadedVisualKey.current = ''
      setVisualSyncVersion((v) => v + 1)
    }
    flashStatus(
      res.fitSinglePage
        ? `Page ${pageIndex + 1} locked to Fit 1 Page in the Reader.`
        : `Page ${pageIndex + 1} returned to normal reflowable flow.`,
      3000,
    )
  }

  function handleInsertPageBreakAtCursor(explicitCursorSnap = null) {
    setEditorCtxMenu(null)
    setError('')
    if (!project || !activeChapter || !visualRef.current) return
    const snapCursor = explicitCursorSnap || resolveLiveOrSavedRangeSnapshot()
    const result = splitPageAtCursorPreview(visualRef.current, snapCursor, {
      chapterPath: activeChapter.fullPath,
      assetDataUrlMap: project.assetDataUrlMap,
    })
    if (!result.ok) {
      setError(result.error)
      return
    }
    const latestProject = getLatestProjectSnapshot()
    pushUndo(
      latestProject.chapters,
      `insert page break in "${activeChapter.title}"`,
      activeChapter.id,
      Boolean(latestProject.customNumbering),
    )
    setProject({
      ...latestProject,
      chapters: latestProject.chapters.map((ch) =>
        ch.id === activeChapter.id
          ? { ...ch, bodyHtml: result.updatedHtml, fitSinglePage: false, dirty: true }
          : ch,
      ),
    })
    ensureChapterExpanded(activeChapter.id)
    pendingScrollPageRef.current = { chapterId: activeChapter.id, pageIndex: result.newPageIndex }
    clearActiveBlockHighlight()
    lastLoadedVisualKey.current = ''
    setVisualSyncVersion((v) => v + 1)
    flashStatus(
      `Split into ${result.pages.length} pages (created Page ${result.newPageIndex + 1}).`,
      3600,
    )
  }

  function handleRemovePageBreakAndMerge(pageIndex) {
    if (!project || !activeChapter) return
    setError('')
    const snap = getLatestProjectSnapshot()
    const cur = snap.chapters.find((c) => c.id === activeChapter.id)
    if (!cur) return
    const res = mergePageWithPrevious(cur.bodyHtml, pageIndex)
    if (!res.ok) return
    pushUndo(
      snap.chapters,
      `remove page break before ${res.removedTitle}`,
      cur.id,
      Boolean(snap.customNumbering),
    )
    setProject({
      ...snap,
      chapters: snap.chapters.map((ch) =>
        ch.id === cur.id
          ? {
              ...ch,
              bodyHtml: res.bodyHtml,
              fitSinglePage: chapterHasFullSinglePageWrapper(res.bodyHtml),
              dirty: true,
            }
          : ch,
      ),
    })
    clearActiveBlockHighlight()
    lastLoadedVisualKey.current = ''
    setVisualSyncVersion((v) => v + 1)
    flashStatus(`Removed page break — merged ${res.removedTitle} into ${res.mergedIntoTitle}.`, 3400)
  }

  function openCreatePageModal(explicitRangeSnap = null) {
    setEditorCtxMenu(null)
    setError('')
    if (!project || !activeChapter || !visualRef.current) return
    const snapRange = explicitRangeSnap || resolveLiveOrSavedRangeSnapshot()
    const preview = extractSelectionForPagePreview(visualRef.current, snapRange, {
      chapterPath: activeChapter.fullPath,
      assetDataUrlMap: project.assetDataUrlMap,
    })
    if (!preview.ok) {
      setError(preview.error)
      return
    }
    setChapterModal({
      type: 'create-page',
      preview,
      title: preview.suggestedTitle || '',
      position: 'after',
      fitSinglePage: false,
    })
  }

  function openMoveSelectionToPageModal(explicitRangeSnap = null) {
    setEditorCtxMenu(null)
    setError('')
    if (!project || !activeChapter || !visualRef.current) return
    const snapRange = explicitRangeSnap || resolveLiveOrSavedRangeSnapshot()
    const preview = extractSelectionForPagePreview(visualRef.current, snapRange, {
      chapterPath: activeChapter.fullPath,
      assetDataUrlMap: project.assetDataUrlMap,
    })
    if (!preview.ok) {
      setError(preview.error)
      return
    }
    const curPages = preview.remainingPages
    let defaultDestChId = activeChapter.id
    let defaultDestPageIdx = 0
    if (curPages.length > 1) {
      defaultDestPageIdx =
        preview.sourcePageIndex + 1 < curPages.length
          ? preview.sourcePageIndex + 1
          : Math.max(0, preview.sourcePageIndex - 1)
    } else if (project.chapters.length > 1) {
      const other =
        project.chapters[activeChapterIndex + 1] ||
        project.chapters[activeChapterIndex - 1] ||
        project.chapters.find((c) => c.id !== activeChapter.id)
      if (other) {
        defaultDestChId = other.id
        defaultDestPageIdx = 0
      }
    }

    setChapterModal({
      type: 'move-to-page',
      preview,
      destChapterId: defaultDestChId,
      destPageIndex: defaultDestPageIdx,
      placement: 'end',
      jumpAfter: false,
    })
  }

  function handleRemoveActivePageBreak() {
    const blockEl = activeBlockElRef.current
    if (!blockEl || !blockEl.classList.contains('hongakure-page-break')) return
    recordVisualUndoStep('remove page break')
    blockEl.remove()
    clearActiveBlockHighlight()
    syncActiveChapterHtmlAndSinglePageFlag()
    flashStatus('Removed page break.', 2200)
  }

  function handleUnlockSinglePageBox() {
    const blockEl = activeBlockElRef.current
    const root = visualRef.current
    if (!root || !blockEl) return
    const singleBox = blockEl.classList.contains('hongakure-single-page')
      ? blockEl
      : blockEl.closest('.hongakure-single-page')
    if (!singleBox || !root.contains(singleBox)) return
    recordVisualUndoStep('unlock 1-page container')
    const wasBoxItself = blockEl === singleBox
    unwrapSinglePageElement(singleBox)
    if (wasBoxItself) clearActiveBlockHighlight()
    else refreshActiveBlockToolbar(blockEl)
    syncActiveChapterHtmlAndSinglePageFlag()
    flashStatus('Unlocked 1-Page container — content now flows normally.', 3000)
  }

  function handleToggleChapterFitSinglePage() {
    if (!project || !activeChapter) return
    setError('')
    const snap = getLatestProjectSnapshot()
    const cur = snap.chapters.find((c) => c.id === activeChapter.id)
    if (!cur) return
    const currentlySingle = Boolean(cur.fitSinglePage || chapterHasFullSinglePageWrapper(cur.bodyHtml))
    const nextSingle = !currentlySingle
    pushUndo(
      snap.chapters,
      nextSingle ? `enable Fit to 1 Page on "${cur.title}"` : `disable Fit to 1 Page on "${cur.title}"`,
      cur.id,
      Boolean(snap.customNumbering),
    )
    const nextHtml = toggleChapterSinglePageHtml(cur.bodyHtml, nextSingle)
    const updatedChapters = snap.chapters.map((ch) =>
      ch.id === cur.id ? { ...ch, bodyHtml: nextHtml, fitSinglePage: nextSingle, dirty: true } : ch,
    )
    setProject({ ...snap, chapters: updatedChapters })
    clearActiveBlockHighlight()
    lastLoadedVisualKey.current = ''
    setVisualSyncVersion((v) => v + 1)
    flashStatus(
      nextSingle
        ? `“${cur.title}” is now locked to Fit 1 Page in the Reader.`
        : `“${cur.title}” returned to normal multi-page flow.`,
      3600,
    )
  }

  function handleLockSelectionToSinglePage(explicitRangeSnap = null) {
    setEditorCtxMenu(null)
    setError('')
    if (!project || !activeChapter || !visualRef.current) return
    const snapRange = explicitRangeSnap || resolveLiveOrSavedRangeSnapshot()
    const result = wrapSelectionInSinglePagePreview(visualRef.current, snapRange, {
      chapterPath: activeChapter.fullPath,
      assetDataUrlMap: project.assetDataUrlMap,
    })
    if (!result.ok) {
      setError(result.error)
      return
    }
    const latestProject = getLatestProjectSnapshot()
    pushUndo(
      latestProject.chapters,
      'lock selection to 1 page',
      activeChapter.id,
      Boolean(latestProject.customNumbering),
    )
    const isFullWrap = chapterHasFullSinglePageWrapper(result.updatedHtml)
    const updatedChapters = latestProject.chapters.map((ch) =>
      ch.id === activeChapter.id
        ? { ...ch, bodyHtml: result.updatedHtml, fitSinglePage: isFullWrap, dirty: true }
        : ch,
    )
    setProject({ ...latestProject, chapters: updatedChapters })
    clearActiveBlockHighlight()
    lastLoadedVisualKey.current = ''
    setVisualSyncVersion((v) => v + 1)
    flashStatus(
      `Locked selection (${formatContentCount(result.stats)}) to 1 exact page with breaks before & after.`,
      4200,
    )
  }

  function handleBlockDragStart(event) {
    const blockEl = activeBlockElRef.current
    if (!blockEl || !visualRef.current?.contains(blockEl)) return
    draggingBlockRef.current = blockEl
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', 'hongakure-block-reorder')
  }

  function handleVisualDragOver(event) {
    if (!draggingBlockRef.current || !visualRef.current) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
    const targetBlock = findActiveEditableBlock(event.target, visualRef.current)
    if (
      !targetBlock ||
      targetBlock === draggingBlockRef.current ||
      draggingBlockRef.current.contains(targetBlock)
    ) {
      clearDropIndicator()
      return
    }
    const rect = targetBlock.getBoundingClientRect()
    const pos = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
    if (dropIndicatorRef.current.el !== targetBlock || dropIndicatorRef.current.pos !== pos) {
      clearDropIndicator()
      targetBlock.classList.add(pos === 'before' ? 'epube-drop-before' : 'epube-drop-after')
      dropIndicatorRef.current = { el: targetBlock, pos }
    }
  }

  function handleVisualDrop(event) {
    const sourceEl = draggingBlockRef.current
    const root = visualRef.current
    if (!sourceEl || !root) return
    event.preventDefault()
    const { el: targetEl, pos } = dropIndicatorRef.current
    clearDropIndicator()
    draggingBlockRef.current = null
    if (!targetEl || targetEl === sourceEl || sourceEl.contains(targetEl)) return
    recordVisualUndoStep('reorder block')
    const moved = moveBlockRelativeToTarget(sourceEl, targetEl, root, pos)
    if (moved) {
      syncActiveChapterHtmlAndSinglePageFlag()
      selectActiveBlockElement(sourceEl)
    }
  }

  function handleBlockDragEnd() {
    draggingBlockRef.current = null
    clearDropIndicator()
  }

  function resolveLiveOrSavedRangeSnapshot() {
    const root = visualRef.current
    if (!root) return null
    const sel = window.getSelection?.()
    const live = getSelectionRangeSnapshot(root, sel)
    if (live) {
      savedRangeRef.current = live
      return live
    }
    return savedRangeRef.current
  }

  function selectMediaElementInEditor(mediaEl) {
    const root = visualRef.current
    if (!root || !mediaEl || !root.contains(mediaEl)) return null
    try {
      const range = document.createRange()
      range.selectNode(mediaEl)
      const sel = window.getSelection?.()
      if (sel) {
        sel.removeAllRanges()
        sel.addRange(range)
      }
      const snap = getSelectionRangeSnapshot(root, sel) || buildSnapshotForNode(root, mediaEl)
      if (snap) {
        savedRangeRef.current = snap
        const stats = describeDomContent(mediaEl)
        setSelectionInfo({
          hasSelection: stats.hasContent,
          hasCursor: true,
          wordCount: stats.wordCount,
          mediaCount: Math.max(1, stats.mediaCount),
        })
      }
      return snap
    } catch {
      return buildSnapshotForNode(root, mediaEl)
    }
  }

  function handleVisualMouseDown(event) {
    if (event.button !== 2) return
    const root = visualRef.current
    if (!root) return
    const sel = window.getSelection?.()
    if (sel && sel.rangeCount > 0) {
      const range = sel.getRangeAt(0)
      if (!range.collapsed && root.contains(range.startContainer) && root.contains(range.endContainer)) {
        const snap = getSelectionRangeSnapshot(root, sel)
        if (snap) {
          const hitInsideSelection =
            isPointNearRange(range, event.clientX, event.clientY) ||
            (event.target && sel.containsNode?.(event.target, true))
          preRightClickRangeRef.current = { snap, rangeClone: range.cloneRange(), hitInsideSelection }
          return
        }
      }
    }
    preRightClickRangeRef.current = null
  }

  function handleVisualClick(event) {
    const root = visualRef.current
    if (!root) return
    const removeBreakBtn = event.target?.closest?.('[data-epube-remove-break]')
    if (removeBreakBtn && root.contains(removeBreakBtn)) {
      event.preventDefault()
      event.stopPropagation()
      const pIdx = Number(removeBreakBtn.getAttribute('data-epube-remove-break'))
      if (Number.isInteger(pIdx) && pIdx > 0) {
        handleRemovePageBreakAndMerge(pIdx)
      }
      return
    }

    const clickedAnchor = event.target?.closest?.('a[href]')
    if (clickedAnchor && root.contains(clickedAnchor)) {
      event.preventDefault()
      const selNow = window.getSelection?.()
      if (!selNow || selNow.rangeCount === 0 || selNow.getRangeAt(0).collapsed) {
        selectActiveLinkElement(clickedAnchor)
        return
      }
    } else {
      clearActiveLinkPopover()
    }

    const blockEl = findActiveEditableBlock(event.target, root)
    if (blockEl) {
      selectActiveBlockElement(blockEl)
    } else {
      clearActiveBlockHighlight()
    }
    if (event.shiftKey) return
    const sel = window.getSelection?.()
    // Don't override a finished text+image drag selection
    if (sel && sel.rangeCount > 0 && !sel.getRangeAt(0).collapsed) return
    const mediaEl = findSelectableMediaElement(event.target, root)
    if (mediaEl) {
      selectMediaElementInEditor(mediaEl)
    }
  }

  function handleVisualContextMenu(event) {
    if (event.shiftKey) return // Power-user fallback: Shift+Right-Click opens native browser menu
    const root = visualRef.current
    if (!root || !activeChapter) return
    event.preventDefault()
    event.stopPropagation()

    let rangeSnapshot = null
    let cursorSnapshot = null
    let stats = { hasContent: false, wordCount: 0, mediaCount: 0 }

    const sel = window.getSelection?.()
    const liveSnap = getSelectionRangeSnapshot(root, sel)
    const preRight = preRightClickRangeRef.current
    preRightClickRangeRef.current = null

    if (liveSnap && !liveSnap.collapsed && sel && sel.rangeCount > 0) {
      const liveRange = sel.getRangeAt(0)
      const hitSelection =
        isPointNearRange(liveRange, event.clientX, event.clientY) ||
        (event.target && sel.containsNode?.(event.target, true))
      if (hitSelection) {
        rangeSnapshot = liveSnap
        cursorSnapshot = {
          startPath: liveSnap.startPath,
          startOffset: liveSnap.startOffset,
          endPath: liveSnap.startPath,
          endOffset: liveSnap.startOffset,
          collapsed: true,
        }
        stats = describeDomContent(liveRange.cloneContents())
      }
    } else if (preRight?.hitInsideSelection && preRight.snap && !preRight.snap.collapsed) {
      // Browser collapsed selection on right-click — restore what the user highlighted!
      rangeSnapshot = preRight.snap
      cursorSnapshot = {
        startPath: preRight.snap.startPath,
        startOffset: preRight.snap.startOffset,
        endPath: preRight.snap.startPath,
        endOffset: preRight.snap.startOffset,
        collapsed: true,
      }
      stats = describeDomContent(preRight.rangeClone.cloneContents())
      try {
        if (sel) {
          sel.removeAllRanges()
          sel.addRange(preRight.rangeClone)
        }
      } catch {
        /* Keep snapshot even if restoring live range fails. */
      }
    }

    if (!rangeSnapshot) {
      const mediaEl = findSelectableMediaElement(event.target, root)
      if (mediaEl) {
        const mediaSnap = selectMediaElementInEditor(mediaEl)
        if (mediaSnap) {
          rangeSnapshot = mediaSnap
          cursorSnapshot = {
            startPath: mediaSnap.startPath,
            startOffset: mediaSnap.startOffset,
            endPath: mediaSnap.startPath,
            endOffset: mediaSnap.startOffset,
            collapsed: true,
          }
          stats = describeDomContent(mediaEl)
        }
      }
    }

    if (!cursorSnapshot) {
      const pointRange =
        event.target === root ? null : getCaretRangeAtPoint(event.clientX, event.clientY, root)
      if (pointRange) {
        try {
          if (sel) {
            sel.removeAllRanges()
            sel.addRange(pointRange)
          }
        } catch {
          /* Non-fatal. */
        }
        const startPath = serializeDomNodePath(root, pointRange.startContainer)
        if (startPath) {
          cursorSnapshot = {
            startPath,
            startOffset: pointRange.startOffset,
            endPath: startPath,
            endOffset: pointRange.startOffset,
            collapsed: true,
          }
        }
      }
    }

    if (!cursorSnapshot) {
      const fallback = liveSnap || savedRangeRef.current
      if (fallback) {
        cursorSnapshot = {
          startPath: fallback.startPath,
          startOffset: fallback.startOffset,
          endPath: fallback.startPath,
          endOffset: fallback.startOffset,
          collapsed: true,
        }
      }
    }

    if (rangeSnapshot) savedRangeRef.current = rangeSnapshot
    else if (cursorSnapshot) savedRangeRef.current = cursorSnapshot

    const menuWidth = 296
    const menuHeight = undoStack.length > 0 ? 506 : 456
    const x = Math.max(8, Math.min(event.clientX, window.innerWidth - menuWidth - 8))
    const y = Math.max(8, Math.min(event.clientY, window.innerHeight - menuHeight - 8))
    const rightClickedAnchor = event.target?.closest?.('a[href]')
    const ctxAnchorEl =
      rightClickedAnchor && root.contains(rightClickedAnchor) ? rightClickedAnchor : null

    setEditorCtxMenu({
      x,
      y,
      rangeSnapshot,
      cursorSnapshot,
      anchorEl: ctxAnchorEl,
      hasSelection: Boolean(rangeSnapshot && stats.hasContent),
      wordCount: stats.wordCount,
      mediaCount: stats.mediaCount,
    })
  }

  function openCreateChapterModal(explicitRangeSnap = null) {
    setEditorCtxMenu(null)
    setError('')
    if (!project || !activeChapter || !visualRef.current) return
    const snap = explicitRangeSnap || resolveLiveOrSavedRangeSnapshot()
    const preview = extractSelectionPreview(visualRef.current, snap, {
      chapterPath: activeChapter.fullPath,
      assetDataUrlMap: project.assetDataUrlMap,
    })
    if (!preview.ok) {
      setError(preview.error)
      return
    }
    const nextNum = Math.max(2, activeChapterIndex + 2)
    setChapterModal({
      type: 'create',
      preview,
      title: preview.suggestedTitle || `Chapter ${nextNum}`,
      label: '',
      position: 'after-current',
      includeHeading: false,
      switchAfter: false,
    })
  }

  function openMoveSelectionModal(explicitRangeSnap = null) {
    setEditorCtxMenu(null)
    setError('')
    if (!project || !activeChapter || !visualRef.current) return
    const otherChapters = project.chapters.filter((ch) => ch.id !== activeChapter.id)
    if (otherChapters.length === 0) {
      setError('This EPUB only has 1 chapter so far. Use "Create New Chapter from Selection" instead!')
      return
    }
    const snap = explicitRangeSnap || resolveLiveOrSavedRangeSnapshot()
    const preview = extractSelectionPreview(visualRef.current, snap, {
      chapterPath: activeChapter.fullPath,
      assetDataUrlMap: project.assetDataUrlMap,
    })
    if (!preview.ok) {
      setError(preview.error)
      return
    }
    const defaultTarget =
      project.chapters[activeChapterIndex + 1]?.id ||
      project.chapters[activeChapterIndex - 1]?.id ||
      otherChapters[0].id
    setChapterModal({
      type: 'move',
      preview,
      targetChapterId: defaultTarget,
      placement: 'end',
      switchAfter: false,
    })
  }

  function openMergeChaptersModal() {
    if (!project) return
    setError('')
    const snap = getLatestProjectSnapshot()
    const selected = snap.chapters
      .map((ch, idx) => ({ ch, idx }))
      .filter(({ ch }) => checkedIdSet.has(ch.id))
    if (selected.length < 2) {
      setError('Check at least 2 chapters in the Spine & TOC list to merge them into 1 chapter.')
      return
    }
    const first = selected[0].ch
    setChapterModal({
      type: 'merge-chapters',
      selectedIds: selected.map(({ ch }) => ch.id),
      selectedList: selected.map(({ ch, idx }) => ({
        id: ch.id,
        order: idx + 1,
        display: getChapterTocDisplayParts(ch, idx, usesCustomNumbering).fullText,
      })),
      title: first.title || '',
      label: first.numberLabel ?? '',
      insertPageBreaks: false,
    })
  }

  function openMoveChaptersModal() {
    if (!project) return
    setError('')
    const snap = getLatestProjectSnapshot()
    const selected = snap.chapters
      .map((ch, idx) => ({ ch, idx }))
      .filter(({ ch }) => checkedIdSet.has(ch.id))
    const destinations = snap.chapters
      .map((ch, idx) => ({ ch, idx }))
      .filter(({ ch }) => !checkedIdSet.has(ch.id))
    if (selected.length === 0) {
      setError('Check at least 1 chapter in the Spine & TOC list first.')
      return
    }
    if (destinations.length === 0) {
      setError('Uncheck at least 1 chapter so you have an existing destination chapter to move into.')
      return
    }
    const firstSelectedIdx = selected[0].idx
    const beforeDest = [...destinations].reverse().find(({ idx }) => idx < firstSelectedIdx)
    const defaultTarget = (beforeDest || destinations[0]).ch.id

    setChapterModal({
      type: 'move-chapters',
      selectedIds: selected.map(({ ch }) => ch.id),
      selectedList: selected.map(({ ch, idx }) => ({
        id: ch.id,
        order: idx + 1,
        display: getChapterTocDisplayParts(ch, idx, usesCustomNumbering).fullText,
      })),
      destinations: destinations.map(({ ch, idx }) => ({
        id: ch.id,
        order: idx + 1,
        display: getChapterTocDisplayParts(ch, idx, usesCustomNumbering).fullText,
      })),
      targetChapterId: defaultTarget,
      placement: 'end',
      insertPageBreaks: false,
      switchAfter: true,
    })
  }

  function openSplitChapterModal(explicitCursorSnap = null) {
    setEditorCtxMenu(null)
    setError('')
    if (!project || !activeChapter || !visualRef.current) return
    const snap = explicitCursorSnap || resolveLiveOrSavedRangeSnapshot()
    const preview = splitChapterPreview(visualRef.current, snap, {
      chapterPath: activeChapter.fullPath,
      assetDataUrlMap: project.assetDataUrlMap,
    })
    if (!preview.ok) {
      setError(preview.error)
      return
    }
    const nextNum = Math.max(2, activeChapterIndex + 2)
    setChapterModal({
      type: 'split',
      preview,
      title: preview.suggestedTitle || `Chapter ${nextNum}`,
      label: suggestNextNumberLabel(activeChapter.numberLabel),
      includeHeading: false,
      switchAfter: true,
    })
  }

  function handleConfirmChapterModal(event) {
    event.preventDefault()
    if (!chapterModal || !project || !activeChapter) return
    setError('')

    const latestProject = getLatestProjectSnapshot()
    const currentIdx = latestProject.chapters.findIndex((c) => c.id === activeChapter.id)
    if (currentIdx < 0) {
      setChapterModal(null)
      return
    }
    const currentChapter = latestProject.chapters[currentIdx]

    if (chapterModal.type === 'create') {
      const { preview, title, label, position, includeHeading, switchAfter } = chapterModal
      let insertIdx = currentIdx + 1
      if (position === 'before-current') {
        insertIdx = currentIdx
      } else if (position === 'start') {
        insertIdx = 0
      } else if (position === 'end') {
        insertIdx = latestProject.chapters.length
      } else if (position.startsWith('after-id:')) {
        const refId = position.slice('after-id:'.length)
        const refIdx = latestProject.chapters.findIndex((c) => c.id === refId)
        insertIdx = refIdx >= 0 ? refIdx + 1 : currentIdx + 1
      }

      const newChapter = createChapterFromSource(latestProject, currentChapter, {
        title,
        label,
        bodyHtml: preview.extractedHtml,
        insertIndex: insertIdx,
        includeHeading,
      })

      const displayCreated = formatChapterTocDisplay(newChapter.numberLabel, newChapter.title)
      pushUndo(
        latestProject.chapters,
        `create "${displayCreated}" from selection`,
        currentChapter.id,
        Boolean(latestProject.customNumbering),
      )

      const updatedChapters = latestProject.chapters.map((ch) =>
        ch.id === currentChapter.id
          ? { ...ch, bodyHtml: preview.remainingHtml, dirty: true }
          : ch,
      )
      updatedChapters.splice(insertIdx, 0, newChapter)

      setProject({
        ...latestProject,
        customNumbering: Boolean(latestProject.customNumbering || newChapter.numberLabel),
        chapters: updatedChapters,
      })
      if (switchAfter) setActiveChapterId(newChapter.id)
      setChapterModal(null)
      lastLoadedVisualKey.current = ''
      setVisualSyncVersion((v) => v + 1)
      const imgNote =
        preview.extractedStats.mediaCount > 0
          ? ` (${preview.extractedStats.mediaCount} ${preview.extractedStats.mediaCount === 1 ? 'image' : 'images'} preserved)`
          : ''
      flashStatus(`Created "${displayCreated}"${imgNote} and added to Spine & TOC.`, 4500)
      return
    }

    if (chapterModal.type === 'move') {
      const { preview, targetChapterId, placement, switchAfter } = chapterModal
      const targetChapter = latestProject.chapters.find((c) => c.id === targetChapterId)
      if (!targetChapter || targetChapter.id === currentChapter.id) {
        setError('Please pick a different destination chapter.')
        return
      }

      const rebasedIncoming = rebaseChapterFragmentUrls(
        preview.extractedHtml,
        currentChapter.fullPath,
        targetChapter.fullPath,
        latestProject.assetDataUrlMap,
      )
      const mergedTargetBody = mergeChapterBodyHtml(targetChapter.bodyHtml, rebasedIncoming, placement)

      pushUndo(latestProject.chapters, `move selection to "${targetChapter.title}"`, currentChapter.id)

      const updatedChapters = latestProject.chapters.map((ch) => {
        if (ch.id === currentChapter.id) {
          return { ...ch, bodyHtml: preview.remainingHtml, dirty: true }
        }
        if (ch.id === targetChapter.id) {
          return { ...ch, bodyHtml: mergedTargetBody, dirty: true }
        }
        return ch
      })

      setProject({ ...latestProject, chapters: updatedChapters })
      if (switchAfter) setActiveChapterId(targetChapter.id)
      setChapterModal(null)
      lastLoadedVisualKey.current = ''
      setVisualSyncVersion((v) => v + 1)
      const whereText = placement === 'start' ? 'start' : 'end'
      const imgNote =
        preview.extractedStats.mediaCount > 0
          ? ` (${preview.extractedStats.mediaCount} ${preview.extractedStats.mediaCount === 1 ? 'image' : 'images'} preserved)`
          : ''
      flashStatus(`Moved selection to the ${whereText} of "${targetChapter.title}"${imgNote}.`, 4500)
      return
    }

    if (chapterModal.type === 'split') {
      const { preview, title, label, includeHeading, switchAfter } = chapterModal
      const insertIdx = currentIdx + 1
      const newChapter = createChapterFromSource(latestProject, currentChapter, {
        title,
        label,
        bodyHtml: preview.afterHtml,
        insertIndex: insertIdx,
        includeHeading,
      })

      const displaySplit = formatChapterTocDisplay(newChapter.numberLabel, newChapter.title)
      pushUndo(
        latestProject.chapters,
        `split into "${displaySplit}"`,
        currentChapter.id,
        Boolean(latestProject.customNumbering),
      )

      const updatedChapters = latestProject.chapters.map((ch) =>
        ch.id === currentChapter.id ? { ...ch, bodyHtml: preview.beforeHtml, dirty: true } : ch,
      )
      updatedChapters.splice(insertIdx, 0, newChapter)

      setProject({
        ...latestProject,
        customNumbering: Boolean(latestProject.customNumbering || newChapter.numberLabel),
        chapters: updatedChapters,
      })
      if (switchAfter) setActiveChapterId(newChapter.id)
      setChapterModal(null)
      lastLoadedVisualKey.current = ''
      setVisualSyncVersion((v) => v + 1)
      const imgNote =
        preview.afterStats.mediaCount > 0
          ? ` (${preview.afterStats.mediaCount} ${preview.afterStats.mediaCount === 1 ? 'image' : 'images'} preserved)`
          : ''
      flashStatus(`Split chapter into "${displaySplit}"${imgNote}.`, 4800)
      return
    }

    if (chapterModal.type === 'merge-chapters') {
      const { selectedIds, title, label, insertPageBreaks } = chapterModal
      try {
        const result = mergeChaptersIntoOne(latestProject, selectedIds, {
          title,
          numberLabel: label,
          insertPageBreaks,
        })
        const mergedDisplay = formatChapterTocDisplay(
          result.mergedChapter.numberLabel,
          result.mergedChapter.title,
        )
        pushUndo(
          latestProject.chapters,
          `merge ${result.mergedCount} chapters into "${mergedDisplay}"`,
          currentChapter.id,
          Boolean(latestProject.customNumbering),
        )
        setProject({
          ...latestProject,
          chapters: result.chapters,
          extraFiles: result.extraFiles,
          customNumbering: result.customNumbering,
        })
        setActiveChapterId(result.mergedChapter.id)
        setCheckedChIds([])
        lastClickedChapterIdxRef.current = null
        clearActiveBlockHighlight()
        setChapterModal(null)
        lastLoadedVisualKey.current = ''
        setVisualSyncVersion((v) => v + 1)
        const linkNote =
          result.rewrittenLinksCount > 0
            ? ` · ${result.rewrittenLinksCount} internal ${result.rewrittenLinksCount === 1 ? 'link' : 'links'} updated`
            : ''
        flashStatus(
          `Merged ${result.mergedCount} chapters into “${mergedDisplay}” (${result.removedCount} extra ${result.removedCount === 1 ? 'file' : 'files'} removed${linkNote}).`,
          4800,
        )
      } catch (err) {
        setError(err?.message || 'Could not merge those chapters.')
      }
      return
    }

    if (chapterModal.type === 'move-chapters') {
      const { selectedIds, targetChapterId, placement, insertPageBreaks, switchAfter } = chapterModal
      try {
        const result = moveChaptersIntoExisting(latestProject, selectedIds, targetChapterId, {
          placement,
          insertPageBreaks,
        })
        const targetDisplay = formatChapterTocDisplay(
          result.targetChapter.numberLabel,
          result.targetChapter.title,
        )
        pushUndo(
          latestProject.chapters,
          `move ${result.movedCount} ${result.movedCount === 1 ? 'chapter' : 'chapters'} into "${targetDisplay}"`,
          currentChapter.id,
          Boolean(latestProject.customNumbering),
        )
        setProject({
          ...latestProject,
          chapters: result.chapters,
          extraFiles: result.extraFiles,
        })
        const activeWasRemoved = selectedIds.includes(currentChapter.id)
        if (switchAfter || activeWasRemoved) {
          setActiveChapterId(result.targetChapter.id)
        }
        setCheckedChIds([])
        lastClickedChapterIdxRef.current = null
        clearActiveBlockHighlight()
        setChapterModal(null)
        lastLoadedVisualKey.current = ''
        setVisualSyncVersion((v) => v + 1)
        const whereText = placement === 'start' ? 'start' : 'end'
        const linkNote =
          result.rewrittenLinksCount > 0
            ? ` (${result.rewrittenLinksCount} internal ${result.rewrittenLinksCount === 1 ? 'link' : 'links'} updated automatically)`
            : ''
        flashStatus(
          `Moved ${result.movedCount} ${result.movedCount === 1 ? 'chapter' : 'chapters'} to the ${whereText} of “${targetDisplay}”${linkNote}.`,
          4800,
        )
      } catch (err) {
        setError(err?.message || 'Could not move those chapters.')
      }
      return
    }

    if (chapterModal.type === 'create-page') {
      const { preview, title, position, fitSinglePage } = chapterModal
      const created = createNewPageFromSelectionInChapter(preview.remainingHtml, preview.extractedHtml, {
        title,
        position,
        currentPageIndex: preview.sourcePageIndex,
        fitSinglePage,
      })
      const newPageObj = created.pages[created.insertedPageIndex]
      pushUndo(
        latestProject.chapters,
        `create new page "${newPageObj?.displayTitle || 'Page'}"`,
        currentChapter.id,
        Boolean(latestProject.customNumbering),
      )
      setProject({
        ...latestProject,
        chapters: latestProject.chapters.map((ch) =>
          ch.id === currentChapter.id
            ? {
                ...ch,
                bodyHtml: created.updatedHtml,
                fitSinglePage: chapterHasFullSinglePageWrapper(created.updatedHtml),
                dirty: true,
              }
            : ch,
        ),
      })
      ensureChapterExpanded(currentChapter.id)
      pendingScrollPageRef.current = {
        chapterId: currentChapter.id,
        pageIndex: created.insertedPageIndex,
      }
      clearActiveBlockHighlight()
      setChapterModal(null)
      lastLoadedVisualKey.current = ''
      setVisualSyncVersion((v) => v + 1)
      const imgNote =
        preview.extractedStats.mediaCount > 0
          ? ` (${preview.extractedStats.mediaCount} ${preview.extractedStats.mediaCount === 1 ? 'image' : 'images'} preserved)`
          : ''
      flashStatus(
        `Created “${newPageObj?.displayTitle || `Page ${created.insertedPageIndex + 1}`}”${imgNote} inside “${currentChapter.title}”.`,
        4200,
      )
      return
    }

    if (chapterModal.type === 'move-to-page') {
      const { preview, destChapterId, destPageIndex, placement, jumpAfter } = chapterModal
      try {
        const result = moveSelectionToExistingPage(
          latestProject,
          currentChapter.id,
          preview.remainingHtml,
          preview.extractedHtml,
          destChapterId,
          destPageIndex,
          { placement },
        )
        pushUndo(
          latestProject.chapters,
          `move selection to ${result.destPageTitle} in "${result.destChapter.title}"`,
          currentChapter.id,
          Boolean(latestProject.customNumbering),
        )
        setProject({ ...latestProject, chapters: result.chapters })
        ensureChapterExpanded(destChapterId)
        if (jumpAfter) {
          pendingScrollPageRef.current = { chapterId: destChapterId, pageIndex: result.destPageIndex }
          setActiveChapterId(destChapterId)
        }
        clearActiveBlockHighlight()
        setChapterModal(null)
        lastLoadedVisualKey.current = ''
        setVisualSyncVersion((v) => v + 1)
        const whereText = placement === 'start' ? 'start' : 'end'
        const imgNote =
          preview.extractedStats.mediaCount > 0
            ? ` (${preview.extractedStats.mediaCount} ${preview.extractedStats.mediaCount === 1 ? 'image' : 'images'} preserved)`
            : ''
        flashStatus(
          `Moved selection to the ${whereText} of ${result.destPageTitle} in “${result.destChapter.title}”${imgNote}.`,
          4400,
        )
      } catch (err) {
        setError(err?.message || 'Could not move that selection to the chosen page.')
      }
      return
    }

    if (chapterModal.type === 'link-target') {
      const { mode, rangeSnapshot, anchorPath, targetChapterId, targetPageId, targetPageLabel, styleMode } =
        chapterModal
      const destIdx = latestProject.chapters.findIndex((c) => c.id === targetChapterId)
      if (destIdx < 0) {
        setError('Please pick a destination chapter or page.')
        return
      }
      const destChapter = latestProject.chapters[destIdx]
      const href = buildInternalLinkHref(currentChapter.fullPath, destChapter.fullPath, targetPageId || '')
      if (!href) {
        setError('Could not build a link path to that destination.')
        return
      }

      let nextCurrentHtml = ''
      let linkedText = chapterModal.linkText || 'Link'

      if (mode === 'edit') {
        const root = visualRef.current
        const anchorEl =
          (activeLinkElRef.current && root?.contains(activeLinkElRef.current)
            ? activeLinkElRef.current
            : null) || (root && anchorPath ? resolveDomNodePath(root, anchorPath) : null)
        if (!anchorEl || anchorEl.nodeType !== 1 || anchorEl.tagName.toLowerCase() !== 'a') {
          setError('Could not locate that link anymore. Please click it again.')
          return
        }
        linkedText = (anchorEl.textContent || '').replace(/\s+/g, ' ').trim() || linkedText
        const clone = root.cloneNode(true)
        const cloneAnchor = anchorPath ? resolveDomNodePath(clone, anchorPath) : null
        if (!cloneAnchor || cloneAnchor.nodeType !== 1) {
          setError('Could not update that link. Please click it again.')
          return
        }
        updateInternalLinkInDom(cloneAnchor, { href, styleMode })
        nextCurrentHtml = dehydrateVisualEditorHtml(clone, {
          chapterPath: currentChapter.fullPath,
          assetDataUrlMap: latestProject.assetDataUrlMap,
        })
      } else {
        const wrapRes = wrapSelectionInInternalLinkPreview(visualRef.current, rangeSnapshot, {
          href,
          styleMode,
          chapterPath: currentChapter.fullPath,
          assetDataUrlMap: latestProject.assetDataUrlMap,
        })
        if (!wrapRes.ok) {
          setError(wrapRes.error)
          return
        }
        nextCurrentHtml = wrapRes.updatedHtml
        linkedText = wrapRes.linkText || linkedText
      }

      // If targeting a specific Page (#page-id), make sure that target chapter has the semantic section id materialized
      let materializedDestHtml = destChapter.bodyHtml
      let destMaterialized = false
      if (targetPageId) {
        if (destChapter.id === currentChapter.id) {
          const ens = ensureChapterHasPageAnchorHtml(nextCurrentHtml, targetPageId)
          if (ens.changed) nextCurrentHtml = ens.bodyHtml
        } else {
          const ens = ensureChapterHasPageAnchorHtml(destChapter.bodyHtml, targetPageId)
          if (ens.changed) {
            materializedDestHtml = ens.bodyHtml
            destMaterialized = true
          }
        }
      }

      const destDisplay = getChapterTocDisplayParts(
        destChapter,
        destIdx,
        usesCustomNumbering,
      ).fullText
      const fullDestLabel = targetPageId
        ? `${destDisplay} · ${targetPageLabel || `#${targetPageId}`}`
        : destDisplay

      pushUndo(
        latestProject.chapters,
        mode === 'edit' ? `change link to "${fullDestLabel}"` : `link "${linkedText.slice(0, 28)}" to "${fullDestLabel}"`,
        currentChapter.id,
        Boolean(latestProject.customNumbering),
      )

      const nextChapters = latestProject.chapters.map((ch) => {
        if (ch.id === currentChapter.id) {
          return {
            ...ch,
            bodyHtml: nextCurrentHtml,
            fitSinglePage: chapterHasFullSinglePageWrapper(nextCurrentHtml),
            rawXhtml: '',
            dirty: true,
          }
        }
        if (destMaterialized && ch.id === destChapter.id) {
          return {
            ...ch,
            bodyHtml: materializedDestHtml,
            fitSinglePage: chapterHasFullSinglePageWrapper(materializedDestHtml),
            rawXhtml: '',
            dirty: true,
          }
        }
        return ch
      })

      setProject({ ...latestProject, chapters: nextChapters })
      clearActiveLinkPopover()
      clearActiveBlockHighlight()
      setChapterModal(null)
      lastLoadedVisualKey.current = ''
      setVisualSyncVersion((v) => v + 1)
      flashStatus(
        `${mode === 'edit' ? 'Updated link' : 'Linked'} “${linkedText.slice(0, 42)}” → ${fullDestLabel} (${styleMode === 'standard' ? 'Standard' : 'Subtle'} style).`,
        4200,
      )
    }
  }

  // ---- Save / Export Actions ----

  function getLatestProjectSnapshot() {
    if (!project) return null
    if (editorMode === 'visual' && visualRef.current && activeChapter) {
      const latestHtml = dehydrateVisualEditorHtml(visualRef.current, {
        chapterPath: activeChapter.fullPath,
        assetDataUrlMap: project.assetDataUrlMap,
      })
      return {
        ...project,
        chapters: project.chapters.map((ch) =>
          ch.id === activeChapter.id
            ? { ...ch, bodyHtml: latestHtml, dirty: ch.dirty || latestHtml !== ch.bodyHtml }
            : ch,
        ),
      }
    }
    return project
  }

  async function handleDownloadEpub() {
    const snap = getLatestProjectSnapshot()
    if (!snap || busy) return
    setBusy(true)
    setError('')
    setStatusMsg('')
    try {
      const built = await rebuildEditedEpub(snap, (p) => setProgress(p))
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
      setError(err?.message || 'Could not rebuild that EPUB file.')
    } finally {
      setBusy(false)
      setProgress({ percent: 0, label: '' })
    }
  }

  async function handleUpdateCurrentLibraryBook() {
    const snap = getLatestProjectSnapshot()
    if (!snap || busy || !sourceBookId || !onOverwriteLibraryBook) return
    setBusy(true)
    setError('')
    setStatusMsg('')
    try {
      const built = await rebuildEditedEpub(snap, (p) => setProgress(p))
      const orig = sourceBookMetaRef.current
      const metaChanges = {
        titleEdited: orig ? snap.title.trim() !== orig.title.trim() : true,
        authorEdited: orig ? snap.author.trim() !== orig.author.trim() : true,
        descriptionEdited: orig ? snap.description.trim() !== orig.description.trim() : true,
        coverEdited: Boolean(userEditedCoverRef.current),
      }
      const chapterOriginMap = buildChapterOriginMap(snap.chapters)

      const result = await onOverwriteLibraryBook(sourceBookId, {
        libraryBookDraft: built.libraryBookDraft,
        epubBlob: built.blob,
        epubFileName: built.fileName,
        epubSize: built.fileSize,
        metaChanges,
        chapterOriginMap,
      })

      // Reset origin tracking & baseline metadata so repeated saves in this session stay exact
      sourceBookMetaRef.current = {
        bookId: sourceBookId,
        title: snap.title || '',
        author: snap.author || '',
        description: snap.description || '',
        coverImage: snap.coverImage || '',
      }
      userEditedCoverRef.current = false
      setProject((prev) =>
        prev ? { ...prev, chapters: resetChapterOriginIndices(prev.chapters) } : prev,
      )

      const savedTitle = result?.title || built.title
      const stats = result?.stats
      const totalKept =
        (stats?.highlightsCount || 0) + (stats?.notesCount || 0) + (stats?.bookmarksCount || 0)
      if (totalKept > 0) {
        const hlLabel = `${stats.highlightsCount} ${stats.highlightsCount === 1 ? 'highlight' : 'highlights'}`
        const noteLabel = `${stats.notesCount} ${stats.notesCount === 1 ? 'note' : 'notes'}`
        const bmLabel = `${stats.bookmarksCount} ${stats.bookmarksCount === 1 ? 'bookmark' : 'bookmarks'}`
        const unpinnedNote =
          stats.totalUnpinned > 0
            ? ` (${stats.totalUnpinned} unpinned — text edited)`
            : ''
        setStatusMsg(
          `Updated “${savedTitle}” in Library — kept ${hlLabel}, ${noteLabel}, and ${bmLabel}${unpinnedNote}.`,
        )
      } else {
        setStatusMsg(
          `Updated “${savedTitle}” in your Library (all book details, shelves & progress preserved).`,
        )
      }
    } catch (err) {
      setError(err?.message || 'Could not update that Library book.')
    } finally {
      setBusy(false)
      setProgress({ percent: 0, label: '' })
    }
  }

  async function handleSaveAsNewLibraryBook() {
    const snap = getLatestProjectSnapshot()
    if (!snap || busy) return
    setBusy(true)
    setError('')
    setStatusMsg('')
    try {
      const built = await rebuildEditedEpub(snap, (p) => setProgress(p))
      await onSaveEditedBook?.(built.libraryBookDraft, {
        epubBlob: built.blob,
        epubFileName: built.fileName,
        epubSize: built.fileSize,
      })
      setStatusMsg(
        sourceBookId
          ? `Saved “${built.title}” as a new book in your Bookshelves Library (original untouched)!`
          : `Saved “${built.title}” to your Bookshelves Library!`,
      )
    } catch (err) {
      setError(err?.message || 'Could not save this EPUB to your Library.')
    } finally {
      setBusy(false)
      setProgress({ percent: 0, label: '' })
    }
  }

  const isKnownLang = project
    ? EPUB_LANGUAGE_OPTIONS.some((opt) => opt.id === project.language)
    : true

  // ---- OPEN / EMPTY SCREEN ----
  if (!project) {
    return (
      <div className="epube-panel">
        <div className="convert-grid">
          <div className="convert-card">
            <div className="convert-card-head">
              <h3>Upload an EPUB to Edit</h3>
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
                if (f) handleOpenEpubFile(f)
              }}
            >
              <label className={`pixel-btn upload-btn${busy ? ' is-busy' : ''}`}>
                {busy ? 'Unpacking…' : '↑ Choose .epub File'}
                <input
                  type="file"
                  accept=".epub,application/epub+zip"
                  className="sr-only"
                  disabled={busy}
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    e.target.value = ''
                    if (f) handleOpenEpubFile(f)
                  }}
                />
              </label>
              <p className="muted convert-drop-hint">
                Edit book metadata, swap cover art, rename/reorder chapters, fix typos visually, or edit raw XHTML directly.
              </p>
            </div>
          </div>

          <div className="convert-card">
            <div className="convert-card-head">
              <h3>Open from Library</h3>
            </div>
            <div className="convert-lib-picker">
              {libraryBooks.length === 0 ? (
                <p className="muted">
                  No books in your Library yet. Upload an .epub on the left or add a book to your Bookshelves first.
                </p>
              ) : (
                <>
                  <label className="book-edit-field">
                    <span className="muted">Choose a Book from your Library</span>
                    <select
                      className="pixel-select"
                      disabled={busy}
                      value={libraryPickId}
                      onChange={(e) => setLibraryPickId(e.target.value)}
                    >
                      <option value="">— Select a Book —</option>
                      {libraryBooks.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.title}
                          {b.author ? ` — ${b.author}` : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    className="pixel-btn"
                    disabled={busy || !libraryPickId}
                    onClick={() => handleOpenLibraryBook(libraryPickId)}
                  >
                    ✎ Open in EPUB Editor
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        {busy && (
          <div className="convert-progress-box" role="status" aria-live="polite">
            <div className="convert-progress-head">
              <strong>{progress.label || 'Unpacking EPUB…'}</strong>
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
            <strong>EPUB Editor Error:</strong> {error}
          </div>
        )}
      </div>
    )
  }

  // ---- ACTIVE EPUB EDITOR WORKSPACE ----
  return (
    <div className="epube-panel">
      {/* Top Action Strip */}
      <div className="epube-top-bar">
        <div className="epube-top-left">
          <button
            type="button"
            className="pixel-btn shelf-compact-btn"
            aria-expanded={metaExpanded}
            onClick={() => setMetaExpanded((v) => !v)}
          >
            {metaExpanded ? '▾ Hide Metadata & Cover' : '▸ Metadata & Cover'}
          </button>
          <span className="tag">{project.chapters.length} {project.chapters.length === 1 ? 'chapter' : 'chapters'}</span>
        </div>

        <div className="tool-group pdfed-top-actions">
          <button
            type="button"
            className="pixel-btn shelf-compact-btn"
            disabled={undoStack.length === 0 || busy}
            title="Undo chapter structure change (Ctrl+Z)"
            onClick={handleUndo}
          >
            ↩ Undo{undoStack.length > 0 ? ` (${undoStack.length})` : ''}
          </button>
          <button
            type="button"
            className="pixel-btn shelf-compact-btn"
            disabled={busy}
            onClick={handleDownloadEpub}
          >
            ↓ Download .epub
          </button>
          {sourceBookId && onOverwriteLibraryBook ? (
            <>
              <button
                type="button"
                className="pixel-btn shelf-compact-btn epube-save-update-btn"
                disabled={busy}
                title="Update the existing Library book in place — preserves shelf, status, rating, reading tracker, highlights, notes & bookmarks"
                onClick={handleUpdateCurrentLibraryBook}
              >
                ♥ Save (Update Current Book)
              </button>
              <button
                type="button"
                className="pixel-btn shelf-compact-btn"
                disabled={busy}
                title="Save as a separate brand-new book in your Library, leaving the original untouched"
                onClick={handleSaveAsNewLibraryBook}
              >
                + Save as New Book
              </button>
            </>
          ) : (
            <button
              type="button"
              className="pixel-btn shelf-compact-btn epube-save-update-btn"
              disabled={busy}
              onClick={handleSaveAsNewLibraryBook}
            >
              ♥ Save to Library
            </button>
          )}
          <button
            type="button"
            className="pixel-btn shelf-compact-btn"
            disabled={busy}
            onClick={closeProject}
          >
            × Close EPUB
          </button>
        </div>
      </div>

      {sourceBookId && (
        <div className="epube-source-book-bar" role="note">
          <span className="tag epube-source-tag">Library Book</span>
          <span className="muted">
            Editing{' '}
            <strong>
              “
              {libraryBooks.find((b) => b.id === sourceBookId)?.title ||
                sourceBookMetaRef.current?.title ||
                project.title}
              ”
            </strong>{' '}
            — <strong>Save (Update Current Book)</strong> updates it in place while keeping your
            shelves, status, rating, tracker, highlights, notes &amp; bookmarks.
          </span>
        </div>
      )}

      {/* Metadata & Cover Panel */}
      {metaExpanded && (
        <div className="epube-meta-panel">
          <div className="epube-cover-col">
            <div className="cover-slot epube-cover-preview">
              <CoverArt tone="pink" coverImage={project.coverImage} title={project.title} />
            </div>
            <div className="epube-cover-btns">
              <label className="pixel-btn mini-btn upload-btn">
                ↑ {project.coverImage ? 'Swap Cover' : 'Upload Cover'}
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={handleUploadCover}
                />
              </label>
              {project.coverImage && (
                <button
                  type="button"
                  className="pixel-btn mini-btn"
                  onClick={() => {
                    userEditedCoverRef.current = true
                    updateProjectMeta({ coverImage: '', coverChanged: true })
                  }}
                >
                  Remove
                </button>
              )}
            </div>
          </div>

          <div className="epube-meta-form">
            <div className="book-edit-row">
              <label className="book-edit-field">
                <span className="muted">Title *</span>
                <input
                  type="text"
                  className="pixel-input"
                  value={project.title}
                  onChange={(e) => updateProjectMeta({ title: e.target.value })}
                  placeholder="Book title"
                />
              </label>
              <label className="book-edit-field">
                <span className="muted">Author</span>
                <input
                  type="text"
                  className="pixel-input"
                  value={project.author}
                  onChange={(e) => updateProjectMeta({ author: e.target.value })}
                  placeholder="Author name"
                />
              </label>
              <label className="book-edit-field">
                <span className="muted">Language</span>
                {isKnownLang ? (
                  <select
                    className="pixel-select"
                    value={project.language || 'en'}
                    onChange={(e) => updateProjectMeta({ language: e.target.value })}
                  >
                    {EPUB_LANGUAGE_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    className="pixel-input"
                    value={project.language}
                    onChange={(e) => updateProjectMeta({ language: e.target.value })}
                    placeholder="e.g. en"
                  />
                )}
              </label>
            </div>
            <label className="book-edit-field">
              <span className="muted">Description / Blurb</span>
              <textarea
                className="pixel-input book-edit-desc"
                rows="2"
                value={project.description}
                onChange={(e) => updateProjectMeta({ description: e.target.value })}
                placeholder="Book blurb or synopsis…"
              />
            </label>
          </div>
        </div>
      )}

      {busy && (
        <div className="convert-progress-box" role="status" aria-live="polite">
          <div className="convert-progress-head">
            <strong>{progress.label || 'Rebuilding EPUB…'}</strong>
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
          <div className="epube-banner-actions">
            {undoStack.length > 0 && !statusMsg.startsWith('Undid') && !statusMsg.includes('Downloaded') && (
              <button type="button" className="pixel-btn mini-btn" onClick={handleUndo}>
                ↩ Undo
              </button>
            )}
            {statusMsg.includes('Library') && onOpenBooksLibrary && (
              <button type="button" className="pixel-btn mini-btn" onClick={onOpenBooksLibrary}>
                Open Library →
              </button>
            )}
          </div>
        </div>
      )}

      {/* Two-Pane Spine/TOC + Chapter Content Editor */}
      <div className="epube-workspace">
        {/* LEFT: Chapter List (Spine & TOC) */}
        <aside className="epube-chapter-sidebar" aria-label="EPUB Spine and Table of Contents">
          <div className="epube-ch-head">
            <strong>Spine &amp; TOC</strong>
            <button
              type="button"
              className="pixel-btn mini-btn"
              onClick={handleAddBlankChapter}
            >
              + New Chapter
            </button>
          </div>

          {/* Quick Auto-Number Helper Bar */}
          <div className="epube-autonum-bar" aria-label="Chapter auto-numbering tools">
            <div className="epube-autonum-top">
              <span className="epube-autonum-label">Auto-Number</span>
              <div className="epube-autonum-sel">
                {checkedIdSet.size > 0 && (
                  <span className="epube-checked-count">{checkedIdSet.size} ✓</span>
                )}
                {checkedIdSet.size < project.chapters.length && (
                  <button
                    type="button"
                    className="pixel-btn mini-btn epube-tiny-btn"
                    title="Select all chapters (or Shift+Click checkboxes for a range)"
                    onClick={handleSelectAllChecks}
                  >
                    Select All
                  </button>
                )}
                {checkedIdSet.size > 0 && (
                  <button
                    type="button"
                    className="pixel-btn mini-btn epube-tiny-btn"
                    title="Clear all checked chapter selections"
                    onClick={handleClearAllChecks}
                  >
                    Clear Selection
                  </button>
                )}
              </div>
            </div>

            <div className="epube-autonum-btns">
              <button
                type="button"
                className="pixel-btn mini-btn epube-autonum-btn"
                title="Apply Roman numerals (I, II, III…) to checked chapters"
                onClick={handleAutoNumberRoman}
              >
                Roman (I, II, III…)
              </button>
              <button
                type="button"
                className="pixel-btn mini-btn epube-autonum-btn"
                title="Number from the currently selected chapter onward as 1, 2, 3…"
                onClick={handleAutoNumberArabicFromCurrent}
              >
                Numbers (1, 2, 3…)
              </button>
              <button
                type="button"
                className="pixel-btn mini-btn epube-autonum-btn"
                title="Clear number labels on checked chapters (or current chapter)"
                onClick={handleClearChapterNumbers}
              >
                Clear Numbers
              </button>
            </div>

            <p className="muted epube-autonum-hint">
              {checkedIdSet.size > 0
                ? `Shift+Click checkboxes for a range · 1, 2, 3… starts at “${activeChapter?.title || 'current'}”`
                : `Check boxes to merge, move, or Roman-number · 1, 2, 3… starts at “${activeChapter?.title || 'current'}”`}
            </p>
          </div>

          {/* Multi-Select Chapter Merge / Move Action Bar */}
          {checkedIdSet.size > 0 && (
            <div className="epube-multiselect-bar" role="region" aria-label="Selected chapters actions">
              <div className="epube-multiselect-head">
                <strong>
                  ✓ {checkedIdSet.size} {checkedIdSet.size === 1 ? 'chapter' : 'chapters'} selected
                </strong>
                <button
                  type="button"
                  className="pixel-btn mini-btn epube-tiny-btn"
                  onClick={handleClearAllChecks}
                >
                  Clear
                </button>
              </div>
              <div className="epube-multiselect-actions">
                <button
                  type="button"
                  className="pixel-btn mini-btn epube-multiselect-btn"
                  disabled={checkedIdSet.size < 2}
                  title={
                    checkedIdSet.size < 2
                      ? 'Check 2 or more chapters to combine them into 1 chapter'
                      : 'Combine selected chapters into 1 single chapter in spine order'
                  }
                  onClick={openMergeChaptersModal}
                >
                  <PixelNewPage />
                  <span>Merge into 1 Chapter</span>
                </button>
                <button
                  type="button"
                  className="pixel-btn mini-btn epube-multiselect-btn"
                  disabled={checkedIdSet.size >= project.chapters.length}
                  title={
                    checkedIdSet.size >= project.chapters.length
                      ? 'Uncheck at least 1 chapter to use as the destination'
                      : 'Move selected chapters’ contents into another existing chapter'
                  }
                  onClick={openMoveChaptersModal}
                >
                  <PixelMovePage />
                  <span>Move into Existing Chapter…</span>
                </button>
              </div>
            </div>
          )}

          <div
            className={`epube-ch-list${checkHintPulse ? ' is-check-hint' : ''}`}
            onMouseDown={(e) => {
              if (e.shiftKey && !e.target?.closest?.('input[type="text"]')) {
                e.preventDefault()
              }
            }}
          >
            {project.chapters.map((ch, idx) => {
              const isSelected = ch.id === activeChapter?.id
              const isRenaming = renamingChId === ch.id
              const isChecked = checkedIdSet.has(ch.id)
              const isExpanded = expandedIdSet.has(ch.id)
              const chPages = chapterPagesMap.get(ch.id) || []
              const previewParts = getChapterTocDisplayParts(ch, idx, usesCustomNumbering)
              return (
                <div
                  key={ch.id}
                  className={`epube-ch-card${isSelected ? ' active' : ''}${isChecked ? ' is-checked' : ''}${draggingChId === ch.id ? ' is-dragging' : ''}${dragTargetChId === ch.id ? ' is-drag-over' : ''}`}
                  draggable={!isRenaming}
                  onMouseDown={(e) => {
                    if (e.shiftKey && !e.target?.closest?.('input[type="text"]')) {
                      e.preventDefault()
                    }
                  }}
                  onDragStart={(e) => {
                    if (e.target?.closest?.('input, button, .epube-ch-check-wrap')) {
                      e.preventDefault()
                      return
                    }
                    setDraggingChId(ch.id)
                    e.dataTransfer.effectAllowed = 'move'
                    e.dataTransfer.setData('text/plain', ch.id)
                  }}
                  onDragOver={(e) => {
                    e.preventDefault()
                    if (draggingChId && draggingChId !== ch.id) setDragTargetChId(ch.id)
                  }}
                  onDragLeave={() => {
                    if (dragTargetChId === ch.id) setDragTargetChId(null)
                  }}
                  onDrop={(e) => {
                    e.preventDefault()
                    const srcId = draggingChId || e.dataTransfer.getData('text/plain')
                    handleReorderChapterDrop(srcId, ch.id)
                    setDraggingChId(null)
                    setDragTargetChId(null)
                  }}
                  onDragEnd={() => {
                    setDraggingChId(null)
                    setDragTargetChId(null)
                  }}
                >
                  {isRenaming ? (
                    <div className="epube-rename-row">
                      <input
                        type="text"
                        className="pixel-input"
                        autoFocus
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        onBlur={() => commitInlineRename(ch.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') commitInlineRename(ch.id)
                          if (e.key === 'Escape') setRenamingChId(null)
                        }}
                      />
                      <button
                        type="button"
                        className="pixel-btn mini-btn"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => commitInlineRename(ch.id)}
                      >
                        ✓
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="epube-ch-main-row">
                        <span
                          className="epube-ch-check-wrap"
                          title="Check to select chapter (hold Shift and click another for a range)"
                          onMouseDown={(e) => {
                            e.stopPropagation()
                            if (e.shiftKey) e.preventDefault()
                          }}
                          onDragStart={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation()
                            handleToggleChapterCheck(ch.id, idx, e.shiftKey)
                          }}
                        >
                          <input
                            type="checkbox"
                            className="epube-ch-check"
                            checked={isChecked}
                            aria-label={`Select ${ch.title || `Chapter ${idx + 1}`}`}
                            onMouseDown={(e) => {
                              e.stopPropagation()
                              if (e.shiftKey) e.preventDefault()
                            }}
                            onClick={(e) => {
                              e.stopPropagation()
                              handleToggleChapterCheck(ch.id, idx, e.shiftKey)
                            }}
                            onChange={() => {}}
                          />
                        </span>
                        <input
                          type="text"
                          className="pixel-input epube-ch-num-input"
                          value={ch.numberLabel ?? ''}
                          maxLength={16}
                          placeholder="—"
                          aria-label={`Number or label for ${ch.title || `Chapter ${idx + 1}`}`}
                          title="Number / Label (e.g. I, II, III, 1, 2, 3, or blank for unnumbered)"
                          onMouseDown={(e) => e.stopPropagation()}
                          onDragStart={(e) => e.stopPropagation()}
                          onFocus={beginNumberEditUndo}
                          onBlur={finishNumberEditUndo}
                          onChange={(e) => handleChapterNumberChange(ch.id, e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') e.currentTarget.blur()
                          }}
                        />
                        <button
                          type="button"
                          className="epube-ch-select"
                          onClick={() => {
                            setEditorCtxMenu(null)
                            if (editorMode === 'visual' && visualRef.current && activeChapter) {
                              syncVisualDomToChapter()
                            }
                            lastLoadedVisualKey.current = ''
                            setActiveChapterId(ch.id)
                          }}
                        >
                          <span className="epube-ch-title">{ch.title || `Chapter ${idx + 1}`}</span>
                          {ch.dirty && <span className="epube-dirty-dot" title="Edited" />}
                        </button>
                      </div>

                      <div
                        className="epube-ch-preview-line"
                        title={`Reader side tab preview: ${previewParts.fullText}`}
                      >
                        <span className="epube-ch-preview-badge">TOC</span>
                        <span className="epube-ch-preview-text">
                          {previewParts.prefix && (
                            <span className="epube-ch-preview-num">{previewParts.prefix} </span>
                          )}
                          {previewParts.title}
                        </span>
                      </div>

                      <div className="epube-ch-actions">
                        <button
                          type="button"
                          className={`pixel-btn mini-btn epube-ch-expand-btn${isExpanded ? ' is-open' : ''}`}
                          aria-expanded={isExpanded}
                          title={isExpanded ? 'Hide pages inside this chapter' : 'Show pages inside this chapter'}
                          onClick={(e) => {
                            e.stopPropagation()
                            handleToggleChapterExpand(ch.id)
                          }}
                        >
                          {isExpanded ? '▾' : '▸'} {chPages.length}{' '}
                          {chPages.length === 1 ? 'pg' : 'pgs'}
                        </button>
                        <button
                          type="button"
                          className="pixel-btn mini-btn"
                          title="Rename chapter"
                          aria-label={`Rename ${ch.title}`}
                          onClick={() => {
                            setRenamingChId(ch.id)
                            setRenameDraft(ch.title)
                          }}
                        >
                          <PixelPencil />
                        </button>
                        <button
                          type="button"
                          className="pixel-btn mini-btn"
                          disabled={idx === 0}
                          title="Move chapter up"
                          aria-label={`Move ${ch.title} up`}
                          onClick={() => handleMoveChapter(ch.id, -1)}
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          className="pixel-btn mini-btn"
                          disabled={idx === project.chapters.length - 1}
                          title="Move chapter down"
                          aria-label={`Move ${ch.title} down`}
                          onClick={() => handleMoveChapter(ch.id, 1)}
                        >
                          ↓
                        </button>
                        <button
                          type="button"
                          className="pixel-btn mini-btn danger-btn"
                          disabled={project.chapters.length <= 1}
                          title="Delete chapter"
                          aria-label={`Delete ${ch.title}`}
                          onClick={() => handleDeleteChapter(ch.id)}
                        >
                          ×
                        </button>
                      </div>

                      {isExpanded && (
                        <div className="epube-page-dropdown" aria-label={`Pages in ${ch.title}`}>
                          {chPages.map((pg, pIdx) => (
                            <div key={`${pg.id}-${pIdx}`} className="epube-page-item">
                              <button
                                type="button"
                                className="pixel-btn mini-btn epube-page-jump-btn"
                                title={`Scroll to ${pg.displayTitle} in Visual Editor`}
                                onClick={(e) => {
                                  e.stopPropagation()
                                  handleSelectPageInDropdown(ch.id, pIdx)
                                }}
                              >
                                P{pIdx + 1}
                              </button>
                              <input
                                type="text"
                                className="pixel-input epube-page-title-input"
                                value={pg.title}
                                maxLength={60}
                                placeholder={`Page ${pIdx + 1} (name…)`}
                                aria-label={`Title for Page ${pIdx + 1} in ${ch.title}`}
                                title="Click to name this page (saved in data-page-title)"
                                onMouseDown={(e) => e.stopPropagation()}
                                onDragStart={(e) => e.stopPropagation()}
                                onFocus={beginPageTitleEditUndo}
                                onBlur={finishPageTitleEditUndo}
                                onChange={(e) => handlePageTitleChange(ch.id, pIdx, e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') e.currentTarget.blur()
                                }}
                              />
                              <button
                                type="button"
                                className="pixel-btn mini-btn epube-page-fit-btn"
                                aria-pressed={pg.fitSinglePage}
                                title={
                                  pg.fitSinglePage
                                    ? 'Fit to 1 Page active on this page — click to turn off'
                                    : 'Fit this individual page to 1 Page in the Reader'
                                }
                                onClick={(e) => {
                                  e.stopPropagation()
                                  handleTogglePageFitSinglePage(ch.id, pIdx)
                                }}
                              >
                                1P
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )
            })}
          </div>
        </aside>

        {/* RIGHT: Chapter Content Editor */}
        <section className="epube-editor-col" aria-label="Chapter Content Editor">
          {activeChapter && (
            <>
              <div className="epube-editor-head">
                <input
                  type="text"
                  className="pixel-input epube-chapter-num-head-input"
                  aria-label="Active chapter number or label"
                  placeholder="No. (I, 1…)"
                  title="Optional chapter number or label (leave blank for unnumbered)"
                  maxLength={16}
                  value={activeChapter.numberLabel ?? ''}
                  onFocus={beginNumberEditUndo}
                  onBlur={finishNumberEditUndo}
                  onChange={(e) => handleChapterNumberChange(activeChapter.id, e.target.value)}
                />
                <input
                  type="text"
                  className="pixel-input epube-chapter-title-input"
                  aria-label="Active chapter title"
                  placeholder="Chapter title (shown in Table of Contents)…"
                  value={activeChapter.title}
                  onChange={(e) => updateChapter(activeChapter.id, { title: e.target.value })}
                />
                <div className="btn-segment" role="group" aria-label="Chapter editor mode">
                  <button
                    type="button"
                    className="pixel-btn"
                    aria-pressed={editorMode === 'visual'}
                    onClick={() => handleSwitchEditorMode('visual')}
                  >
                    Visual Editor
                  </button>
                  <button
                    type="button"
                    className="pixel-btn"
                    aria-pressed={editorMode === 'code'}
                    onClick={() => handleSwitchEditorMode('code')}
                  >
                    &lt;/&gt; HTML / Code
                  </button>
                </div>
              </div>

              {editorMode === 'visual' ? (
                <>
                  <div className="epube-format-bar">
                    <div className="btn-segment" role="group" aria-label="Text formatting">
                      <button
                        type="button"
                        className="pixel-btn"
                        title="Bold"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => applyVisualCmd('bold')}
                      >
                        <strong>B</strong>
                      </button>
                      <button
                        type="button"
                        className="pixel-btn"
                        title="Italic"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => applyVisualCmd('italic')}
                      >
                        <em>I</em>
                      </button>
                      <button
                        type="button"
                        className="pixel-btn"
                        title="Underline"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => applyVisualCmd('underline')}
                      >
                        <u>U</u>
                      </button>
                      <button
                        type="button"
                        className="pixel-btn"
                        title="Heading 1"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => applyVisualCmd('formatBlock', 'h1')}
                      >
                        H1
                      </button>
                      <button
                        type="button"
                        className="pixel-btn"
                        title="Heading 2"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => applyVisualCmd('formatBlock', 'h2')}
                      >
                        H2
                      </button>
                      <button
                        type="button"
                        className="pixel-btn"
                        title="Heading 3"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => applyVisualCmd('formatBlock', 'h3')}
                      >
                        H3
                      </button>
                      <button
                        type="button"
                        className="pixel-btn"
                        title="Normal Paragraph"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => applyVisualCmd('formatBlock', 'p')}
                      >
                        P
                      </button>
                      <button
                        type="button"
                        className="pixel-btn"
                        title="Blockquote"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => applyVisualCmd('formatBlock', 'blockquote')}
                      >
                        “ ”
                      </button>
                      <button
                        type="button"
                        className="pixel-btn"
                        title="Bullet List"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => applyVisualCmd('insertUnorderedList')}
                      >
                        • List
                      </button>
                      <button
                        type="button"
                        className="pixel-btn"
                        title="Horizontal Divider"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => applyVisualCmd('insertHorizontalRule')}
                      >
                        —
                      </button>
                    </div>
                    <span className="muted epube-mode-tip">
                      Right-click anywhere inside the chapter (or use the buttons below) to split chapters or move selected text &amp; images.
                    </span>
                  </div>

                  {/* Mirrored Chapter Untangling Toolbar (touch / Android + quick desktop access) */}
                  <div className="epube-chapter-tools-bar" role="toolbar" aria-label="Chapter splitting and moving tools">
                    <div className="epube-chapter-tools-btns">
                      <button
                        type="button"
                        className={`pixel-btn mini-btn epube-tool-btn${selectionInfo.hasSelection ? ' is-ready' : ''}`}
                        title="Cut selected text & images into a brand-new chapter"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => openCreateChapterModal()}
                      >
                        <PixelNewPage />
                        <span>New Chapter from Selection</span>
                      </button>
                      <button
                        type="button"
                        className={`pixel-btn mini-btn epube-tool-btn${selectionInfo.hasSelection && project.chapters.length > 1 ? ' is-ready' : ''}`}
                        title="Cut selected text & images and move them into another chapter"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => openMoveSelectionModal()}
                      >
                        <PixelMovePage />
                        <span>Move Selection…</span>
                      </button>
                      <button
                        type="button"
                        className={`pixel-btn mini-btn epube-tool-btn${selectionInfo.hasCursor ? ' is-ready' : ''}`}
                        title="Split everything from your cursor to the end into a new chapter right after this one"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => openSplitChapterModal()}
                      >
                        <PixelScissors />
                        <span>Split Chapter Here</span>
                      </button>
                      <button
                        type="button"
                        className={`pixel-btn mini-btn epube-tool-btn${selectionInfo.hasCursor ? ' is-ready' : ''}`}
                        title="Split the current page at your cursor into two separate pages"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => handleInsertPageBreakAtCursor()}
                      >
                        <span>⤒ Insert Page Break</span>
                      </button>
                      <button
                        type="button"
                        className={`pixel-btn mini-btn epube-tool-btn${selectionInfo.hasSelection ? ' is-ready' : ''}`}
                        title="Cut selected text & images into a new page inside this chapter"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => openCreatePageModal()}
                      >
                        <PixelNewPage />
                        <span>New Page from Selection</span>
                      </button>
                      <button
                        type="button"
                        className={`pixel-btn mini-btn epube-tool-btn${selectionInfo.hasSelection ? ' is-ready' : ''}`}
                        title="Cut selected text & images and move them into any chapter & page"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => openMoveSelectionToPageModal()}
                      >
                        <PixelMovePage />
                        <span>Move Selection to Page…</span>
                      </button>
                      <button
                        type="button"
                        className={`pixel-btn mini-btn epube-tool-btn${selectionInfo.hasSelection || activeLinkUi ? ' is-ready' : ''}`}
                        title="Turn highlighted text into an internal link to any chapter or titled page"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => openLinkTargetModalFromSelection()}
                      >
                        <PixelLink />
                        <span>Link to Chapter / Page…</span>
                      </button>
                      <button
                        type="button"
                        className={`pixel-btn mini-btn epube-tool-btn${selectionInfo.hasSelection ? ' is-ready' : ''}`}
                        title="Wrap selected images & text in a 1-Page Lock box with page breaks before and after"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => handleLockSelectionToSinglePage()}
                      >
                        <PixelPageLock />
                        <span>Lock Selection to 1 Page</span>
                      </button>
                      <label
                        className={`pixel-btn mini-btn epube-fit-toggle${activeChapter.fitSinglePage || chapterHasFullSinglePageWrapper(activeChapter.bodyHtml) ? ' is-active' : ''}`}
                        title="Lock this entire chapter onto 1 exact page in the Reader (great for Contents, Character sheets, or Title pages)"
                      >
                        <input
                          type="checkbox"
                          checked={Boolean(
                            activeChapter.fitSinglePage ||
                              chapterHasFullSinglePageWrapper(activeChapter.bodyHtml),
                          )}
                          onChange={handleToggleChapterFitSinglePage}
                        />
                        <span>Fit to 1 Page</span>
                      </label>
                    </div>
                    <span
                      className={`epube-sel-pill${selectionInfo.hasSelection ? ' has-selection' : ''}`}
                      aria-live="polite"
                    >
                      {selectionInfo.hasSelection
                        ? `Selected: ${formatContentCount(selectionInfo)}`
                        : selectionInfo.hasCursor
                          ? 'Cursor placed · Click any image/block to reorder'
                          : 'Click any image/block to reorder · Highlight or right-click'}
                    </span>
                  </div>

                  <div ref={visualStageRef} className="epube-visual-stage">
                    {activeLinkUi && !activeLinkUi.hiddenByScroll && (
                      <div
                        className="epube-link-popover"
                        role="dialog"
                        aria-label="Internal link details"
                        style={{ top: `${activeLinkUi.top}px`, left: `${activeLinkUi.left}px` }}
                        onMouseDown={(e) => e.preventDefault()}
                      >
                        <div className="epube-link-pop-head">
                          <PixelLink />
                          <span
                            className={`epube-link-pop-target${activeLinkUi.broken ? ' is-broken' : ''}`}
                            title={activeLinkUi.rawHref}
                          >
                            {activeLinkUi.broken ? '⚠ ' : '→ '}
                            {activeLinkUi.targetSummary}
                          </span>
                          <span className="epube-link-pop-style">
                            {activeLinkUi.styleMode === 'standard' ? 'Standard' : 'Subtle'}
                          </span>
                          <button
                            type="button"
                            className="pixel-btn mini-btn epube-float-close"
                            aria-label="Close link popover"
                            title="Close"
                            onClick={clearActiveLinkPopover}
                          >
                            ×
                          </button>
                        </div>
                        <div className="epube-link-pop-actions">
                          <button
                            type="button"
                            className="pixel-btn mini-btn epube-float-btn"
                            title="Change which chapter or page this link points to"
                            onClick={() => openEditLinkModalForAnchor()}
                          >
                            Change Target
                          </button>
                          <button
                            type="button"
                            className="pixel-btn mini-btn epube-float-btn"
                            disabled={!activeLinkUi.isInternal || activeLinkUi.broken}
                            title="Jump straight to the linked chapter or page in the editor"
                            onClick={handleJumpToActiveLinkTarget}
                          >
                            Jump to Target
                          </button>
                          <button
                            type="button"
                            className="pixel-btn mini-btn epube-float-btn danger-btn"
                            title="Remove link formatting while keeping your text"
                            onClick={handleRemoveActiveLink}
                          >
                            Remove Link
                          </button>
                        </div>
                      </div>
                    )}

                    {activeBlockUi && !activeBlockUi.hiddenByScroll && (
                      <div
                        className="epube-block-floatbar"
                        role="toolbar"
                        aria-label="Selected block layout controls"
                        style={{ top: `${activeBlockUi.top}px` }}
                      >
                        <span
                          className="epube-float-drag"
                          draggable
                          title="Drag to reorder this block above or below other blocks"
                          onDragStart={handleBlockDragStart}
                          onDragEnd={handleBlockDragEnd}
                        >
                          ⋮⋮
                        </span>
                        <span className="epube-float-badge">{activeBlockUi.label}</span>

                        <div className="epube-float-group">
                          <button
                            type="button"
                            className="pixel-btn mini-btn epube-float-btn"
                            disabled={!activeBlockUi.canMoveUp}
                            title="Move this block up"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => handleMoveActiveBlock('up')}
                          >
                            ↑ Move Up
                          </button>
                          <button
                            type="button"
                            className="pixel-btn mini-btn epube-float-btn"
                            disabled={!activeBlockUi.canMoveDown}
                            title="Move this block down"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => handleMoveActiveBlock('down')}
                          >
                            ↓ Move Down
                          </button>
                        </div>

                        {activeBlockUi.isImageBlock && (
                          <>
                            <div className="epube-float-group" role="group" aria-label="Image alignment">
                              <button
                                type="button"
                                className="pixel-btn mini-btn epube-float-btn"
                                aria-pressed={activeBlockUi.align === 'left'}
                                title="Align Left"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => handleAlignActiveBlock('left')}
                              >
                                Left
                              </button>
                              <button
                                type="button"
                                className="pixel-btn mini-btn epube-float-btn"
                                aria-pressed={activeBlockUi.align === 'center'}
                                title="Align Center"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => handleAlignActiveBlock('center')}
                              >
                                Center
                              </button>
                              <button
                                type="button"
                                className="pixel-btn mini-btn epube-float-btn"
                                aria-pressed={activeBlockUi.align === 'right'}
                                title="Align Right"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => handleAlignActiveBlock('right')}
                              >
                                Right
                              </button>
                            </div>

                            <div className="epube-float-group epube-float-size-group">
                              <button
                                type="button"
                                className="pixel-btn mini-btn epube-float-btn"
                                aria-pressed={activeBlockUi.maxHeightPct <= 35}
                                title="Small image (30% height)"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => handleResizeActiveBlockImage(30, false, true)}
                              >
                                Small
                              </button>
                              <button
                                type="button"
                                className="pixel-btn mini-btn epube-float-btn"
                                aria-pressed={
                                  activeBlockUi.maxHeightPct > 35 && activeBlockUi.maxHeightPct < 85
                                }
                                title="Medium image (55% height)"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => handleResizeActiveBlockImage(55, false, true)}
                              >
                                Medium
                              </button>
                              <button
                                type="button"
                                className="pixel-btn mini-btn epube-float-btn"
                                aria-pressed={activeBlockUi.maxHeightPct >= 85}
                                title="Full Page image (92% height)"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => handleResizeActiveBlockImage(92, true, true)}
                              >
                                Full Page
                              </button>
                              <label className="epube-float-slider-wrap" title="Max image height %">
                                <span className="muted">H:</span>
                                <input
                                  type="range"
                                  className="epube-float-slider"
                                  min="15"
                                  max="100"
                                  step="5"
                                  value={activeBlockUi.maxHeightPct}
                                  onPointerDown={() => {
                                    sliderUndoRecordedRef.current = false
                                  }}
                                  onChange={(e) => {
                                    const nextH = Number(e.target.value)
                                    const shouldRecord = !sliderUndoRecordedRef.current
                                    sliderUndoRecordedRef.current = true
                                    handleResizeActiveBlockImage(nextH, nextH >= 90, shouldRecord)
                                  }}
                                />
                                <span className="epube-float-pct">{activeBlockUi.maxHeightPct}%</span>
                              </label>
                            </div>
                          </>
                        )}

                        {activeBlockUi.isPageBreak ? (
                          <button
                            type="button"
                            className="pixel-btn mini-btn epube-float-btn danger-btn"
                            title="Remove this page break"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={handleRemoveActivePageBreak}
                          >
                            × Remove Break
                          </button>
                        ) : (
                          <div className="epube-float-group">
                            <button
                              type="button"
                              className="pixel-btn mini-btn epube-float-btn"
                              title="Insert a forced page break right before this block"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => handleInsertPageBreak('before')}
                            >
                              ⤒ Break Before
                            </button>
                            <button
                              type="button"
                              className="pixel-btn mini-btn epube-float-btn"
                              title="Insert a forced page break right after this block"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => handleInsertPageBreak('after')}
                            >
                              ⤓ Break After
                            </button>
                          </div>
                        )}

                        {activeBlockUi.insideSinglePage && (
                          <button
                            type="button"
                            className="pixel-btn mini-btn epube-float-btn"
                            title="Unwrap the 1-Page Lock box so elements flow across pages normally"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={handleUnlockSinglePageBox}
                          >
                            Unlock 1-Page
                          </button>
                        )}

                        <button
                          type="button"
                          className="pixel-btn mini-btn epube-float-close"
                          aria-label="Hide block toolbar"
                          title="Hide block toolbar"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={clearActiveBlockHighlight}
                        >
                          ×
                        </button>
                      </div>
                    )}

                    <div
                      ref={visualRef}
                      className="epube-visual-sheet"
                      contentEditable
                      suppressContentEditableWarning
                      role="textbox"
                      aria-multiline="true"
                      aria-label="Chapter visual editor"
                      onInput={() => {
                        syncActiveChapterHtmlAndSinglePageFlag()
                        if (activeBlockElRef.current) {
                          requestAnimationFrame(() => refreshActiveBlockToolbar())
                        }
                        if (activeLinkElRef.current) {
                          requestAnimationFrame(() => refreshActiveLinkPopover())
                        }
                      }}
                      onScroll={() => {
                        if (activeBlockElRef.current) refreshActiveBlockToolbar()
                        if (activeLinkElRef.current) refreshActiveLinkPopover()
                      }}
                      onMouseDown={handleVisualMouseDown}
                      onClick={handleVisualClick}
                      onContextMenu={handleVisualContextMenu}
                      onDragStart={(e) => {
                        if (e.target?.closest?.('img, svg, figure')) {
                          e.preventDefault()
                        }
                      }}
                      onDragOver={handleVisualDragOver}
                      onDragLeave={(e) => {
                        if (!e.currentTarget.contains(e.relatedTarget)) clearDropIndicator()
                      }}
                      onDrop={handleVisualDrop}
                    />
                  </div>
                </>
              ) : (
                <div className="epube-code-wrap">
                  <p className="muted epube-mode-tip">
                    Editing raw chapter &lt;body&gt; markup directly — all CSS links, classes, and custom tags are preserved verbatim when rebuilt to XHTML.
                  </p>
                  <textarea
                    className="pixel-input epube-code-textarea"
                    aria-label="Chapter HTML code editor"
                    spellCheck={false}
                    value={activeChapter.bodyHtml}
                    onChange={(e) =>
                      updateChapter(activeChapter.id, { bodyHtml: e.target.value, dirty: true })
                    }
                  />
                </div>
              )}
            </>
          )}
        </section>
      </div>

      {/* Custom Retro Pixel Context Menu for Visual Editor */}
      {editorCtxMenu && (
        <div
          className="context-menu epube-context-menu"
          role="menu"
          aria-label="Chapter editing actions"
          style={{ left: `${editorCtxMenu.x}px`, top: `${editorCtxMenu.y}px` }}
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => e.stopPropagation()}
        >
          <p className="context-label epube-ctx-header">
            {editorCtxMenu.hasSelection
              ? `Selection · ${formatContentCount(editorCtxMenu)}`
              : 'Chapter Tools · At Cursor'}
          </p>

          <button
            type="button"
            role="menuitem"
            className="context-item epube-ctx-item"
            disabled={!editorCtxMenu.hasSelection}
            onClick={() => openCreateChapterModal(editorCtxMenu.rangeSnapshot)}
          >
            <PixelNewPage />
            <span className="epube-ctx-text">
              <strong>Create New Chapter from Selection</strong>
              {!editorCtxMenu.hasSelection && (
                <span className="epube-ctx-sub muted">Highlight text or click an image first</span>
              )}
            </span>
          </button>

          <button
            type="button"
            role="menuitem"
            className="context-item epube-ctx-item"
            disabled={!editorCtxMenu.hasSelection || project.chapters.length < 2}
            onClick={() => openMoveSelectionModal(editorCtxMenu.rangeSnapshot)}
          >
            <PixelMovePage />
            <span className="epube-ctx-text">
              <strong>Move Selection to Chapter…</strong>
              {!editorCtxMenu.hasSelection ? (
                <span className="epube-ctx-sub muted">Highlight text or click an image first</span>
              ) : project.chapters.length < 2 ? (
                <span className="epube-ctx-sub muted">Add or create another chapter first</span>
              ) : null}
            </span>
          </button>

          <button
            type="button"
            role="menuitem"
            className="context-item epube-ctx-item"
            disabled={!editorCtxMenu.hasSelection}
            onClick={() => openCreatePageModal(editorCtxMenu.rangeSnapshot)}
          >
            <PixelNewPage />
            <span className="epube-ctx-text">
              <strong>Create New Page from Selection</strong>
              <span className="epube-ctx-sub muted">
                {editorCtxMenu.hasSelection
                  ? 'Wraps selection into a separate page in this chapter'
                  : 'Highlight text or images first'}
              </span>
            </span>
          </button>

          <button
            type="button"
            role="menuitem"
            className="context-item epube-ctx-item"
            disabled={!editorCtxMenu.hasSelection}
            onClick={() => openMoveSelectionToPageModal(editorCtxMenu.rangeSnapshot)}
          >
            <PixelMovePage />
            <span className="epube-ctx-text">
              <strong>Move Selection to Existing Page…</strong>
              <span className="epube-ctx-sub muted">
                {editorCtxMenu.hasSelection
                  ? 'Pick any Chapter → Page (Start or End)'
                  : 'Highlight text or images first'}
              </span>
            </span>
          </button>

          <button
            type="button"
            role="menuitem"
            className="context-item epube-ctx-item"
            disabled={!editorCtxMenu.hasSelection && !editorCtxMenu.anchorEl}
            onClick={() =>
              openLinkTargetModalFromSelection(editorCtxMenu.rangeSnapshot, editorCtxMenu.anchorEl)
            }
          >
            <PixelLink />
            <span className="epube-ctx-text">
              <strong>
                {editorCtxMenu.anchorEl && !editorCtxMenu.hasSelection
                  ? 'Edit Link Target…'
                  : 'Link to Chapter / Page…'}
              </strong>
              <span className="epube-ctx-sub muted">
                {editorCtxMenu.hasSelection
                  ? 'Turn selected text into a clickable internal link'
                  : editorCtxMenu.anchorEl
                    ? 'Change target chapter/page or link style'
                    : 'Highlight text first (e.g. a Contents item)'}
              </span>
            </span>
          </button>

          <button
            type="button"
            role="menuitem"
            className="context-item epube-ctx-item"
            disabled={!editorCtxMenu.hasSelection}
            onClick={() => handleLockSelectionToSinglePage(editorCtxMenu.rangeSnapshot)}
          >
            <PixelPageLock />
            <span className="epube-ctx-text">
              <strong>Lock Selection to 1 Page</strong>
              <span className="epube-ctx-sub muted">
                {editorCtxMenu.hasSelection
                  ? 'Fits selected images & text onto 1 exact page'
                  : 'Highlight text or images first'}
              </span>
            </span>
          </button>

          <div className="epube-ctx-sep" role="separator" />

          <button
            type="button"
            role="menuitem"
            className="context-item epube-ctx-item"
            disabled={!editorCtxMenu.cursorSnapshot}
            onClick={() => handleInsertPageBreakAtCursor(editorCtxMenu.cursorSnapshot)}
          >
            <span className="epube-ctx-glyph" aria-hidden="true">⤒</span>
            <span className="epube-ctx-text">
              <strong>Insert Page Break (at Cursor)</strong>
              <span className="epube-ctx-sub muted">Splits current page into two separate pages</span>
            </span>
          </button>

          <button
            type="button"
            role="menuitem"
            className="context-item epube-ctx-item"
            disabled={!editorCtxMenu.cursorSnapshot}
            onClick={() => openSplitChapterModal(editorCtxMenu.cursorSnapshot)}
          >
            <PixelScissors />
            <span className="epube-ctx-text">
              <strong>Split Chapter Here (at Cursor)</strong>
              <span className="epube-ctx-sub muted">Moves cursor → end into a new chapter</span>
            </span>
          </button>

          {undoStack.length > 0 && (
            <>
              <div className="epube-ctx-sep" role="separator" />
              <button
                type="button"
                role="menuitem"
                className="context-item epube-ctx-item"
                onClick={handleUndo}
              >
                <span className="epube-ctx-glyph" aria-hidden="true">↩</span>
                <span className="epube-ctx-text">
                  <strong>Undo Last Chapter Change</strong>
                </span>
              </button>
            </>
          )}
        </div>
      )}

      {/* Retro Pixel Modals: Create Chapter from Selection / Move Selection / Split Chapter */}
      {chapterModal && activeChapter && (
        <div className="modal-backdrop" onClick={() => setChapterModal(null)}>
          <div
            className="modal-slot epube-action-dialog-slot"
            role="dialog"
            aria-modal="true"
            aria-labelledby="epube-action-dialog-title"
            onClick={(e) => e.stopPropagation()}
          >
            <PixelWindow
              title={
                chapterModal.type === 'create'
                  ? 'new_chapter.dlg'
                  : chapterModal.type === 'move'
                    ? 'move_selection.dlg'
                    : chapterModal.type === 'merge-chapters'
                      ? 'merge_chapters.dlg'
                      : chapterModal.type === 'move-chapters'
                        ? 'move_chapters.dlg'
                        : chapterModal.type === 'create-page'
                          ? 'new_page.dlg'
                          : chapterModal.type === 'move-to-page'
                            ? 'move_to_page.dlg'
                            : chapterModal.type === 'link-target'
                              ? 'link_target.dlg'
                              : 'split_chapter.dlg'
              }
              onClose={() => setChapterModal(null)}
            >
              <form className="shelf-dialog-form" onSubmit={handleConfirmChapterModal}>
                {chapterModal.type === 'create' && (
                  <>
                    <h2 id="epube-action-dialog-title">Create New Chapter from Selection</h2>

                    <div className="epube-preview-card">
                      <div className="epube-preview-head">
                        <span className="muted">Cutting from “{activeChapter.title}”</span>
                        <span className="tag">{formatContentCount(chapterModal.preview.extractedStats)}</span>
                      </div>
                      {chapterModal.preview.extractedStats.startSnippet ? (
                        <p className="epube-preview-snippet">
                          “{chapterModal.preview.extractedStats.startSnippet}”
                        </p>
                      ) : (
                        <p className="epube-preview-snippet muted">
                          Visual illustration / media selection (all image paths preserved)
                        </p>
                      )}
                      {!chapterModal.preview.remainingStats.hasContent && (
                        <p className="epube-preview-warn">
                          Heads up: this cuts all remaining content out of “{activeChapter.title}”.
                        </p>
                      )}
                    </div>

                    <div className="epube-dialog-two-col">
                      <label className="book-edit-field">
                        <span className="muted">Number / Label (optional)</span>
                        <input
                          type="text"
                          className="pixel-input"
                          placeholder="e.g. Chapter 2, Prologue"
                          value={chapterModal.label}
                          onChange={(e) =>
                            setChapterModal((prev) => (prev ? { ...prev, label: e.target.value } : prev))
                          }
                        />
                      </label>
                      <label className="book-edit-field">
                        <span className="muted">Chapter Title *</span>
                        <input
                          type="text"
                          className="pixel-input"
                          placeholder="e.g. The Awakening"
                          value={chapterModal.title}
                          onChange={(e) =>
                            setChapterModal((prev) => (prev ? { ...prev, title: e.target.value } : prev))
                          }
                          autoFocus
                          required={!chapterModal.label.trim()}
                        />
                      </label>
                    </div>

                    <p className="muted epube-toc-preview">
                      Side tab &amp; TOC preview:{' '}
                      <strong>
                        {formatChapterTocDisplay(
                          chapterModal.label,
                          chapterModal.title,
                          `Chapter ${Math.max(2, activeChapterIndex + 2)}`,
                        )}
                      </strong>
                    </p>

                    <label className="book-edit-field">
                      <span className="muted">Insert Position in Book</span>
                      <select
                        className="pixel-select"
                        value={chapterModal.position}
                        onChange={(e) =>
                          setChapterModal((prev) => (prev ? { ...prev, position: e.target.value } : prev))
                        }
                      >
                        <option value="after-current">
                          Right after current chapter (“{activeChapter.title}”)
                        </option>
                        <option value="before-current">
                          Right before current chapter (“{activeChapter.title}”)
                        </option>
                        <option value="start">At the very beginning (Chapter 1)</option>
                        <option value="end">At the very end of the book</option>
                        {project.chapters.length > 1 && (
                          <optgroup label="After another chapter">
                            {project.chapters.map((ch, idx) =>
                              ch.id === activeChapter.id ? null : (
                                <option key={ch.id} value={`after-id:${ch.id}`}>
                                  After {idx + 1}. {ch.title}
                                </option>
                              ),
                            )}
                          </optgroup>
                        )}
                      </select>
                    </label>

                    <label className="epube-check-row">
                      <input
                        type="checkbox"
                        checked={chapterModal.includeHeading}
                        onChange={(e) =>
                          setChapterModal((prev) =>
                            prev ? { ...prev, includeHeading: e.target.checked } : prev,
                          )
                        }
                      />
                      <span className="muted">Insert chapter title as heading at top of new chapter</span>
                    </label>

                    <label className="epube-check-row">
                      <input
                        type="checkbox"
                        checked={chapterModal.switchAfter}
                        onChange={(e) =>
                          setChapterModal((prev) =>
                            prev ? { ...prev, switchAfter: e.target.checked } : prev,
                          )
                        }
                      />
                      <span className="muted">Open the new chapter immediately after creating</span>
                    </label>

                    <div className="modal-actions">
                      <button type="submit" className="pixel-btn">
                        ♥ Create Chapter
                      </button>
                      <button
                        type="button"
                        className="pixel-btn"
                        onClick={() => setChapterModal(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  </>
                )}

                {chapterModal.type === 'move' && (
                  <>
                    <h2 id="epube-action-dialog-title">Move Selection to Chapter</h2>

                    <div className="epube-preview-card">
                      <div className="epube-preview-head">
                        <span className="muted">Cutting from “{activeChapter.title}”</span>
                        <span className="tag">{formatContentCount(chapterModal.preview.extractedStats)}</span>
                      </div>
                      {chapterModal.preview.extractedStats.startSnippet ? (
                        <p className="epube-preview-snippet">
                          “{chapterModal.preview.extractedStats.startSnippet}”
                        </p>
                      ) : (
                        <p className="epube-preview-snippet muted">
                          Visual illustration / media selection (all image paths preserved)
                        </p>
                      )}
                    </div>

                    <label className="book-edit-field">
                      <span className="muted">Destination Chapter</span>
                      <select
                        className="pixel-select"
                        value={chapterModal.targetChapterId}
                        onChange={(e) =>
                          setChapterModal((prev) =>
                            prev ? { ...prev, targetChapterId: e.target.value } : prev,
                          )
                        }
                        autoFocus
                      >
                        {project.chapters.map((ch, idx) =>
                          ch.id === activeChapter.id ? null : (
                            <option key={ch.id} value={ch.id}>
                              {idx + 1}. {ch.title}
                            </option>
                          ),
                        )}
                      </select>
                    </label>

                    <div className="book-edit-field">
                      <span className="muted">Where to Insert</span>
                      <div className="btn-segment epube-placement-seg" role="group" aria-label="Insert placement">
                        <button
                          type="button"
                          className="pixel-btn"
                          aria-pressed={chapterModal.placement === 'start'}
                          onClick={() =>
                            setChapterModal((prev) => (prev ? { ...prev, placement: 'start' } : prev))
                          }
                        >
                          ↑ Add to Start
                        </button>
                        <button
                          type="button"
                          className="pixel-btn"
                          aria-pressed={chapterModal.placement === 'end'}
                          onClick={() =>
                            setChapterModal((prev) => (prev ? { ...prev, placement: 'end' } : prev))
                          }
                        >
                          ↓ Add to End
                        </button>
                      </div>
                    </div>

                    <label className="epube-check-row">
                      <input
                        type="checkbox"
                        checked={chapterModal.switchAfter}
                        onChange={(e) =>
                          setChapterModal((prev) =>
                            prev ? { ...prev, switchAfter: e.target.checked } : prev,
                          )
                        }
                      />
                      <span className="muted">Switch to destination chapter after moving</span>
                    </label>

                    <div className="modal-actions">
                      <button type="submit" className="pixel-btn">
                        → Move Selection
                      </button>
                      <button
                        type="button"
                        className="pixel-btn"
                        onClick={() => setChapterModal(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  </>
                )}

                {chapterModal.type === 'split' && (
                  <>
                    <h2 id="epube-action-dialog-title">Split Chapter at Cursor</h2>

                    <div className="epube-split-preview">
                      <div className="epube-preview-card">
                        <div className="epube-preview-head">
                          <strong>Stays in “{activeChapter.title}”</strong>
                          <span className="tag">{formatContentCount(chapterModal.preview.beforeStats)}</span>
                        </div>
                        <p className="epube-preview-snippet">
                          <span className="muted">Ends with: </span>
                          {chapterModal.preview.beforeStats.endSnippet
                            ? `“${chapterModal.preview.beforeStats.endSnippet}”`
                            : '(Media / illustration)'}
                        </p>
                      </div>

                      <div className="epube-split-divider" aria-hidden="true">
                        <span>✂ Split Point</span>
                      </div>

                      <div className="epube-preview-card">
                        <div className="epube-preview-head">
                          <strong>Moves to New Chapter</strong>
                          <span className="tag">{formatContentCount(chapterModal.preview.afterStats)}</span>
                        </div>
                        <p className="epube-preview-snippet">
                          <span className="muted">Starts with: </span>
                          {chapterModal.preview.afterStats.startSnippet
                            ? `“${chapterModal.preview.afterStats.startSnippet}”`
                            : '(Media / illustration)'}
                        </p>
                      </div>
                    </div>

                    <div className="epube-dialog-two-col">
                      <label className="book-edit-field">
                        <span className="muted">Number / Label (optional)</span>
                        <input
                          type="text"
                          className="pixel-input"
                          placeholder="e.g. Chapter 2, Part II"
                          value={chapterModal.label}
                          onChange={(e) =>
                            setChapterModal((prev) => (prev ? { ...prev, label: e.target.value } : prev))
                          }
                        />
                      </label>
                      <label className="book-edit-field">
                        <span className="muted">New Chapter Title *</span>
                        <input
                          type="text"
                          className="pixel-input"
                          placeholder="e.g. Chapter 2"
                          value={chapterModal.title}
                          onChange={(e) =>
                            setChapterModal((prev) => (prev ? { ...prev, title: e.target.value } : prev))
                          }
                          autoFocus
                          required={!chapterModal.label.trim()}
                        />
                      </label>
                    </div>

                    <p className="muted epube-toc-preview">
                      Will be placed right after “{activeChapter.title}” as:{' '}
                      <strong>
                        {formatChapterTocDisplay(
                          chapterModal.label,
                          chapterModal.title,
                          `Chapter ${Math.max(2, activeChapterIndex + 2)}`,
                        )}
                      </strong>
                    </p>

                    <label className="epube-check-row">
                      <input
                        type="checkbox"
                        checked={chapterModal.includeHeading}
                        onChange={(e) =>
                          setChapterModal((prev) =>
                            prev ? { ...prev, includeHeading: e.target.checked } : prev,
                          )
                        }
                      />
                      <span className="muted">Insert chapter title as heading at top of new chapter</span>
                    </label>

                    <label className="epube-check-row">
                      <input
                        type="checkbox"
                        checked={chapterModal.switchAfter}
                        onChange={(e) =>
                          setChapterModal((prev) =>
                            prev ? { ...prev, switchAfter: e.target.checked } : prev,
                          )
                        }
                      />
                      <span className="muted">Open the new chapter after splitting (great for splitting Ch 1 → 2 → 3)</span>
                    </label>

                    <p className="muted epube-undo-hint">
                      Split in the wrong spot? You can click <strong>↩ Undo</strong> anytime to put it back together.
                    </p>

                    <div className="modal-actions">
                      <button type="submit" className="pixel-btn">
                        ✂ Split Chapter
                      </button>
                      <button
                        type="button"
                        className="pixel-btn"
                        onClick={() => setChapterModal(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  </>
                )}

                {chapterModal.type === 'merge-chapters' && (
                  <>
                    <h2 id="epube-action-dialog-title">Merge Chapters into 1 Chapter</h2>

                    <div className="epube-preview-card">
                      <div className="epube-preview-head">
                        <strong>Chapters to combine (in spine order)</strong>
                        <span className="tag">{chapterModal.selectedList.length} chapters → 1</span>
                      </div>
                      <ol className="epube-merge-list">
                        {chapterModal.selectedList.map((item, i) => (
                          <li key={item.id} className="epube-merge-item">
                            <span className="epube-merge-order">{i + 1}.</span>
                            <span className="epube-merge-name">{item.display}</span>
                          </li>
                        ))}
                      </ol>
                      <p className="muted epube-undo-hint">
                        The first chapter stays in place and the extra {chapterModal.selectedList.length - 1}{' '}
                        {chapterModal.selectedList.length - 1 === 1 ? 'chapter file is' : 'chapter files are'}{' '}
                        removed cleanly from the EPUB.
                      </p>
                    </div>

                    <div className="epube-dialog-two-col">
                      <label className="book-edit-field">
                        <span className="muted">Number / Label (optional)</span>
                        <input
                          type="text"
                          className="pixel-input"
                          placeholder="e.g. I, 1, or blank"
                          value={chapterModal.label}
                          onChange={(e) =>
                            setChapterModal((prev) => (prev ? { ...prev, label: e.target.value } : prev))
                          }
                        />
                      </label>
                      <label className="book-edit-field">
                        <span className="muted">Merged Chapter Title *</span>
                        <input
                          type="text"
                          className="pixel-input"
                          placeholder="Chapter title"
                          value={chapterModal.title}
                          onChange={(e) =>
                            setChapterModal((prev) => (prev ? { ...prev, title: e.target.value } : prev))
                          }
                          autoFocus
                          required={!chapterModal.label.trim()}
                        />
                      </label>
                    </div>

                    <p className="muted epube-toc-preview">
                      Side tab &amp; TOC preview:{' '}
                      <strong>
                        {formatChapterTocDisplay(
                          chapterModal.label,
                          chapterModal.title,
                          'Merged Chapter',
                        )}
                      </strong>
                    </p>

                    <label className="epube-check-row">
                      <input
                        type="checkbox"
                        checked={chapterModal.insertPageBreaks}
                        onChange={(e) =>
                          setChapterModal((prev) =>
                            prev ? { ...prev, insertPageBreaks: e.target.checked } : prev,
                          )
                        }
                      />
                      <span className="muted">Insert a page break between each merged chapter</span>
                    </label>

                    <p className="muted epube-undo-hint">
                      All images, CSS stylesheets, and 1-Page Lock boxes are preserved. You can click{' '}
                      <strong>↩ Undo</strong> anytime to revert.
                    </p>

                    <div className="modal-actions">
                      <button type="submit" className="pixel-btn">
                        ♥ Merge into 1 Chapter
                      </button>
                      <button
                        type="button"
                        className="pixel-btn"
                        onClick={() => setChapterModal(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  </>
                )}

                {chapterModal.type === 'move-chapters' && (
                  <>
                    <h2 id="epube-action-dialog-title">Move Chapters into Existing Chapter</h2>

                    <div className="epube-preview-card">
                      <div className="epube-preview-head">
                        <strong>Chapters being moved (in spine order)</strong>
                        <span className="tag">
                          {chapterModal.selectedList.length}{' '}
                          {chapterModal.selectedList.length === 1 ? 'chapter' : 'chapters'}
                        </span>
                      </div>
                      <ol className="epube-merge-list">
                        {chapterModal.selectedList.map((item, i) => (
                          <li key={item.id} className="epube-merge-item">
                            <span className="epube-merge-order">{i + 1}.</span>
                            <span className="epube-merge-name">{item.display}</span>
                          </li>
                        ))}
                      </ol>
                      <p className="muted epube-undo-hint">
                        Their text &amp; images will be moved into the destination chapter and the emptied source{' '}
                        {chapterModal.selectedList.length === 1 ? 'file will be' : 'files will be'} removed from
                        the EPUB.
                      </p>
                    </div>

                    <label className="book-edit-field">
                      <span className="muted">Destination Chapter</span>
                      <select
                        className="pixel-select"
                        value={chapterModal.targetChapterId}
                        onChange={(e) =>
                          setChapterModal((prev) =>
                            prev ? { ...prev, targetChapterId: e.target.value } : prev,
                          )
                        }
                        autoFocus
                      >
                        {chapterModal.destinations.map((dest) => (
                          <option key={dest.id} value={dest.id}>
                            #{dest.order} — {dest.display}
                          </option>
                        ))}
                      </select>
                    </label>

                    <div className="book-edit-field">
                      <span className="muted">Where to Place Content</span>
                      <div className="btn-segment epube-placement-seg" role="group" aria-label="Insert placement">
                        <button
                          type="button"
                          className="pixel-btn"
                          aria-pressed={chapterModal.placement === 'end'}
                          onClick={() =>
                            setChapterModal((prev) => (prev ? { ...prev, placement: 'end' } : prev))
                          }
                        >
                          ↓ Append to End
                        </button>
                        <button
                          type="button"
                          className="pixel-btn"
                          aria-pressed={chapterModal.placement === 'start'}
                          onClick={() =>
                            setChapterModal((prev) => (prev ? { ...prev, placement: 'start' } : prev))
                          }
                        >
                          ↑ Insert at Start
                        </button>
                      </div>
                    </div>

                    <label className="epube-check-row">
                      <input
                        type="checkbox"
                        checked={chapterModal.insertPageBreaks}
                        onChange={(e) =>
                          setChapterModal((prev) =>
                            prev ? { ...prev, insertPageBreaks: e.target.checked } : prev,
                          )
                        }
                      />
                      <span className="muted">Separate with Page Break</span>
                    </label>

                    <label className="epube-check-row">
                      <input
                        type="checkbox"
                        checked={chapterModal.switchAfter}
                        onChange={(e) =>
                          setChapterModal((prev) =>
                            prev ? { ...prev, switchAfter: e.target.checked } : prev,
                          )
                        }
                      />
                      <span className="muted">Open destination chapter after moving</span>
                    </label>

                    <p className="muted epube-undo-hint">
                      All images, CSS stylesheets, and 1-Page Lock boxes are preserved. You can click{' '}
                      <strong>↩ Undo</strong> anytime to revert.
                    </p>

                    <div className="modal-actions">
                      <button type="submit" className="pixel-btn">
                        → Move into Chapter
                      </button>
                      <button
                        type="button"
                        className="pixel-btn"
                        onClick={() => setChapterModal(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  </>
                )}

                {chapterModal.type === 'create-page' && (
                  <>
                    <h2 id="epube-action-dialog-title">Create New Page from Selection</h2>

                    <div className="epube-preview-card">
                      <div className="epube-preview-head">
                        <span className="muted">
                          Cutting from Page {chapterModal.preview.sourcePageIndex + 1} of “{activeChapter.title}”
                        </span>
                        <span className="tag">{formatContentCount(chapterModal.preview.extractedStats)}</span>
                      </div>
                      {chapterModal.preview.extractedStats.startSnippet ? (
                        <p className="epube-preview-snippet">
                          “{chapterModal.preview.extractedStats.startSnippet}”
                        </p>
                      ) : (
                        <p className="epube-preview-snippet muted">
                          Visual illustration / media selection (all image paths preserved)
                        </p>
                      )}
                    </div>

                    <label className="book-edit-field">
                      <span className="muted">Page Title (optional — saved in EPUB metadata)</span>
                      <input
                        type="text"
                        className="pixel-input"
                        placeholder="e.g. Character Art, Contents, Scene 1"
                        value={chapterModal.title}
                        onChange={(e) =>
                          setChapterModal((prev) => (prev ? { ...prev, title: e.target.value } : prev))
                        }
                        autoFocus
                      />
                    </label>

                    <label className="book-edit-field">
                      <span className="muted">Insert Position inside Chapter</span>
                      <select
                        className="pixel-select"
                        value={chapterModal.position}
                        onChange={(e) =>
                          setChapterModal((prev) => (prev ? { ...prev, position: e.target.value } : prev))
                        }
                      >
                        <option value="after">
                          After Current Page (Page {chapterModal.preview.sourcePageIndex + 1})
                        </option>
                        <option value="before">
                          Before Current Page (Page {chapterModal.preview.sourcePageIndex + 1})
                        </option>
                        <option value="end">At End of Chapter</option>
                      </select>
                    </label>

                    <label className="epube-check-row">
                      <input
                        type="checkbox"
                        checked={chapterModal.fitSinglePage}
                        onChange={(e) =>
                          setChapterModal((prev) =>
                            prev ? { ...prev, fitSinglePage: e.target.checked } : prev,
                          )
                        }
                      />
                      <span className="muted">Fit this new page to 1 exact page in the Reader (1-Page Lock)</span>
                    </label>

                    <p className="muted epube-undo-hint">
                      Wrapped in a semantic <code>.hongakure-page</code> section with page breaks. Click{' '}
                      <strong>↩ Undo</strong> anytime to revert.
                    </p>

                    <div className="modal-actions">
                      <button type="submit" className="pixel-btn">
                        ♥ Create New Page
                      </button>
                      <button
                        type="button"
                        className="pixel-btn"
                        onClick={() => setChapterModal(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  </>
                )}

                {chapterModal.type === 'move-to-page' &&
                  (() => {
                    const destCh =
                      project.chapters.find((c) => c.id === chapterModal.destChapterId) ||
                      project.chapters[0]
                    const destPages =
                      destCh.id === activeChapter.id
                        ? chapterModal.preview.remainingPages
                        : chapterPagesMap.get(destCh.id) || parseChapterPages(destCh.bodyHtml)
                    return (
                      <>
                        <h2 id="epube-action-dialog-title">Move Selection to Existing Page</h2>

                        <div className="epube-preview-card">
                          <div className="epube-preview-head">
                            <span className="muted">
                              Cutting from Page {chapterModal.preview.sourcePageIndex + 1} of “{activeChapter.title}”
                            </span>
                            <span className="tag">
                              {formatContentCount(chapterModal.preview.extractedStats)}
                            </span>
                          </div>
                          {chapterModal.preview.extractedStats.startSnippet ? (
                            <p className="epube-preview-snippet">
                              “{chapterModal.preview.extractedStats.startSnippet}”
                            </p>
                          ) : (
                            <p className="epube-preview-snippet muted">
                              Visual illustration / media selection (all image paths preserved)
                            </p>
                          )}
                        </div>

                        <div className="epube-dialog-two-col">
                          <label className="book-edit-field">
                            <span className="muted">Destination Chapter</span>
                            <select
                              className="pixel-select"
                              value={chapterModal.destChapterId}
                              onChange={(e) =>
                                setChapterModal((prev) =>
                                  prev
                                    ? { ...prev, destChapterId: e.target.value, destPageIndex: 0 }
                                    : prev,
                                )
                              }
                              autoFocus
                            >
                              {project.chapters.map((ch, idx) => (
                                <option key={ch.id} value={ch.id}>
                                  {getChapterTocDisplayParts(ch, idx, usesCustomNumbering).fullText}
                                </option>
                              ))}
                            </select>
                          </label>

                          <label className="book-edit-field">
                            <span className="muted">Destination Page</span>
                            <select
                              className="pixel-select"
                              value={Math.min(chapterModal.destPageIndex, Math.max(0, destPages.length - 1))}
                              onChange={(e) =>
                                setChapterModal((prev) =>
                                  prev ? { ...prev, destPageIndex: Number(e.target.value) } : prev,
                                )
                              }
                            >
                              {destPages.map((pg, pIdx) => (
                                <option key={`${pg.id}-${pIdx}`} value={pIdx}>
                                  Page {pIdx + 1}
                                  {pg.title ? ` — ${pg.title}` : ''}
                                  {destCh.id === activeChapter.id &&
                                  pIdx === chapterModal.preview.sourcePageIndex
                                    ? ' (current)'
                                    : ''}
                                </option>
                              ))}
                            </select>
                          </label>
                        </div>

                        <div className="book-edit-field">
                          <span className="muted">Where to Insert on That Page</span>
                          <div className="btn-segment epube-placement-seg" role="group" aria-label="Insert placement">
                            <button
                              type="button"
                              className="pixel-btn"
                              aria-pressed={chapterModal.placement === 'start'}
                              onClick={() =>
                                setChapterModal((prev) => (prev ? { ...prev, placement: 'start' } : prev))
                              }
                            >
                              ↑ Add to Start
                            </button>
                            <button
                              type="button"
                              className="pixel-btn"
                              aria-pressed={chapterModal.placement === 'end'}
                              onClick={() =>
                                setChapterModal((prev) => (prev ? { ...prev, placement: 'end' } : prev))
                              }
                            >
                              ↓ Add to End
                            </button>
                          </div>
                        </div>

                        <label className="epube-check-row">
                          <input
                            type="checkbox"
                            checked={chapterModal.jumpAfter}
                            onChange={(e) =>
                              setChapterModal((prev) =>
                                prev ? { ...prev, jumpAfter: e.target.checked } : prev,
                              )
                            }
                          />
                          <span className="muted">Jump to destination page after moving</span>
                        </label>

                        <p className="muted epube-undo-hint">
                          All <code>&lt;img&gt;</code> relative paths are preserved even across chapters. Click{' '}
                          <strong>↩ Undo</strong> anytime to revert.
                        </p>

                        <div className="modal-actions">
                          <button type="submit" className="pixel-btn">
                            → Move to Page
                          </button>
                          <button
                            type="button"
                            className="pixel-btn"
                            onClick={() => setChapterModal(null)}
                          >
                            Cancel
                          </button>
                        </div>
                      </>
                    )
                  })()}

                {chapterModal.type === 'link-target' &&
                  (() => {
                    const query = (chapterModal.searchQuery || '').trim().toLowerCase()
                    const expandedSet = new Set(chapterModal.expandedIds || [])
                    const selectedChIdx = project.chapters.findIndex(
                      (c) => c.id === chapterModal.targetChapterId,
                    )
                    const selectedCh = selectedChIdx >= 0 ? project.chapters[selectedChIdx] : null
                    const previewHref = selectedCh
                      ? buildInternalLinkHref(
                          activeChapter.fullPath,
                          selectedCh.fullPath,
                          chapterModal.targetPageId || '',
                        )
                      : ''
                    const selectedChDisplay = selectedCh
                      ? getChapterTocDisplayParts(selectedCh, selectedChIdx, usesCustomNumbering)
                          .fullText
                      : 'Choose a chapter'
                    const filteredEntries = project.chapters
                      .map((ch, idx) => ({
                        ch,
                        idx,
                        display: getChapterTocDisplayParts(ch, idx, usesCustomNumbering).fullText,
                        pages: chapterPagesMap.get(ch.id) || parseChapterPages(ch.bodyHtml),
                      }))
                      .filter(({ display, pages }) => {
                        if (!query) return true
                        if (display.toLowerCase().includes(query)) return true
                        return pages.some((pg) => pg.displayTitle.toLowerCase().includes(query))
                      })

                    const togglePickerExpand = (chId) => {
                      setChapterModal((prev) => {
                        if (!prev) return prev
                        const cur = prev.expandedIds || []
                        const next = cur.includes(chId)
                          ? cur.filter((id) => id !== chId)
                          : [...cur, chId]
                        return { ...prev, expandedIds: next }
                      })
                    }

                    return (
                      <>
                        <h2 id="epube-action-dialog-title">
                          {chapterModal.mode === 'edit'
                            ? 'Change Link Destination'
                            : 'Link to Chapter / Page'}
                        </h2>

                        <div className="epube-preview-card">
                          <div className="epube-preview-head">
                            <span className="muted">Linked text</span>
                            <span className="tag">
                              {chapterModal.styleMode === 'standard'
                                ? 'Standard Link'
                                : 'Subtle Link'}
                            </span>
                          </div>
                          <p className="epube-preview-snippet">
                            <span
                              className={
                                chapterModal.styleMode === 'standard'
                                  ? 'epube-link-demo is-standard'
                                  : 'epube-link-demo is-subtle'
                              }
                            >
                              {chapterModal.linkText}
                            </span>
                          </p>
                          <p className="muted epube-link-href-preview">
                            Target:{' '}
                            <strong>
                              {selectedChDisplay}
                              {chapterModal.targetPageId
                                ? ` · ${chapterModal.targetPageLabel || `#${chapterModal.targetPageId}`}`
                                : ''}
                            </strong>
                            {previewHref && <code className="epube-href-pill">{previewHref}</code>}
                          </p>
                        </div>

                        <div className="book-edit-field">
                          <div className="epube-link-picker-head">
                            <span className="muted">
                              Pick a Chapter (or click ▸ to pick a specific Page)
                            </span>
                            {project.chapters.length > 6 && (
                              <input
                                type="search"
                                className="pixel-input epube-link-search"
                                placeholder="Filter chapters…"
                                aria-label="Filter chapters and pages"
                                value={chapterModal.searchQuery || ''}
                                onChange={(e) =>
                                  setChapterModal((prev) =>
                                    prev ? { ...prev, searchQuery: e.target.value } : prev,
                                  )
                                }
                              />
                            )}
                          </div>

                          <div
                            className="epube-link-picker-list"
                            role="tree"
                            aria-label="Chapters and pages"
                          >
                            {filteredEntries.length === 0 ? (
                              <p className="muted epube-link-picker-empty">
                                No chapters match “{chapterModal.searchQuery}”.
                              </p>
                            ) : (
                              filteredEntries.map(({ ch, display, pages }) => {
                                const isExpanded = expandedSet.has(ch.id) || Boolean(query)
                                const isChSelected =
                                  chapterModal.targetChapterId === ch.id &&
                                  !chapterModal.targetPageId
                                return (
                                  <div key={ch.id} className="epube-link-tree-group" role="treeitem" aria-expanded={isExpanded}>
                                    <div
                                      className={`epube-link-ch-row${isChSelected ? ' is-selected' : ''}`}
                                    >
                                      <button
                                        type="button"
                                        className="epube-link-exp-btn"
                                        aria-label={
                                          isExpanded
                                            ? `Collapse pages in ${display}`
                                            : `Show ${pages.length} ${pages.length === 1 ? 'page' : 'pages'} in ${display}`
                                        }
                                        title={`Show pages inside ${display}`}
                                        onClick={() => togglePickerExpand(ch.id)}
                                      >
                                        {isExpanded ? '▾' : '▸'}
                                      </button>
                                      <button
                                        type="button"
                                        className="epube-link-ch-pick"
                                        onClick={() =>
                                          setChapterModal((prev) =>
                                            prev
                                              ? {
                                                  ...prev,
                                                  targetChapterId: ch.id,
                                                  targetPageId: '',
                                                  targetPageLabel: '',
                                                }
                                              : prev,
                                          )
                                        }
                                      >
                                        <span className="epube-link-ch-title">{display}</span>
                                        <span className="epube-link-pg-count">
                                          {pages.length} {pages.length === 1 ? 'page' : 'pages'}
                                        </span>
                                      </button>
                                    </div>

                                    {isExpanded && (
                                      <div className="epube-link-pages-sub" role="group">
                                        {pages.map((pg, pIdx) => {
                                          const isPgSelected =
                                            chapterModal.targetChapterId === ch.id &&
                                            chapterModal.targetPageId === pg.id
                                          return (
                                            <button
                                              key={`${ch.id}-${pg.id}-${pIdx}`}
                                              type="button"
                                              className={`epube-link-page-row${isPgSelected ? ' is-selected' : ''}`}
                                              onClick={() =>
                                                setChapterModal((prev) =>
                                                  prev
                                                    ? {
                                                        ...prev,
                                                        targetChapterId: ch.id,
                                                        targetPageId: pg.id,
                                                        targetPageLabel: pg.displayTitle,
                                                      }
                                                    : prev,
                                                )
                                              }
                                            >
                                              <span className="epube-link-pg-num">
                                                Page {pIdx + 1}
                                              </span>
                                              <span className="epube-link-pg-name">
                                                {pg.title || 'Untitled Page'}
                                              </span>
                                              <span className="epube-link-pg-hash muted">
                                                #{pg.id}
                                              </span>
                                            </button>
                                          )
                                        })}
                                      </div>
                                    )}
                                  </div>
                                )
                              })
                            )}
                          </div>
                        </div>

                        <div className="book-edit-field">
                          <span className="muted">Link Appearance</span>
                          <div
                            className="btn-segment epube-placement-seg"
                            role="group"
                            aria-label="Link style"
                          >
                            <button
                              type="button"
                              className="pixel-btn"
                              aria-pressed={chapterModal.styleMode === 'subtle'}
                              onClick={() =>
                                setChapterModal((prev) =>
                                  prev ? { ...prev, styleMode: 'subtle' } : prev,
                                )
                              }
                            >
                              Subtle Link Style
                            </button>
                            <button
                              type="button"
                              className="pixel-btn"
                              aria-pressed={chapterModal.styleMode === 'standard'}
                              onClick={() =>
                                setChapterModal((prev) =>
                                  prev ? { ...prev, styleMode: 'standard' } : prev,
                                )
                              }
                            >
                              Standard Link Style
                            </button>
                          </div>
                          <p className="muted epube-undo-hint">
                            {chapterModal.styleMode === 'subtle'
                              ? 'Matches your book’s text color with a neat dotted underline — keeps Contents pages clean.'
                              : 'Uses a classic highlighted accent link color and solid underline.'}
                          </p>
                        </div>

                        <div className="modal-actions">
                          <button
                            type="submit"
                            className="pixel-btn"
                            disabled={!chapterModal.targetChapterId}
                          >
                            ♥ {chapterModal.mode === 'edit' ? 'Update Link' : 'Create Link'}
                          </button>
                          <button
                            type="button"
                            className="pixel-btn"
                            onClick={() => setChapterModal(null)}
                          >
                            Cancel
                          </button>
                        </div>
                      </>
                    )
                  })()}
              </form>
            </PixelWindow>
          </div>
        </div>
      )}
    </div>
  )
}
