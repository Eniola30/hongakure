/**
 * MyAnimeList (.xml and .xml.gz) import engine for Hongakure Reading Lists.
 *
 * - Static imports only (zero dynamic import()).
 * - Uses built-in DecompressionStream('gzip') for .xml.gz exports and DOMParser
 *   for parsing both Manga and Anime MyAnimeList XML formats.
 * - Maps entries cleanly into Hongakure's Reading Lists item schema while
 *   preserving structured MAL metadata (`malId`, `malType`, `progress`,
 *   `startDate`, `finishDate`, `tags`, `comments`) for duplicate detection,
 *   future cover fetching, backups, and Google Drive sync.
 */

export const MAL_MANGA_STATUSES = [
  'Reading',
  'Completed',
  'On-Hold',
  'Dropped',
  'Plan to Read',
]

export const MAL_ANIME_STATUSES = [
  'Watching',
  'Completed',
  'On-Hold',
  'Dropped',
  'Plan to Watch',
]

const STATUS_CODE_MAP_MANGA = {
  '1': 'Reading',
  '2': 'Completed',
  '3': 'On-Hold',
  '4': 'Dropped',
  '6': 'Plan to Read',
}

const STATUS_CODE_MAP_ANIME = {
  '1': 'Watching',
  '2': 'Completed',
  '3': 'On-Hold',
  '4': 'Dropped',
  '6': 'Plan to Watch',
}

const GZIP_MAGIC_0 = 0x1f
const GZIP_MAGIC_1 = 0x8b

function isGzipBytes(bytes) {
  return bytes && bytes.length >= 2 && bytes[0] === GZIP_MAGIC_0 && bytes[1] === GZIP_MAGIC_1
}

function parseNonNegInt(raw) {
  const n = Number.parseInt(String(raw ?? '').trim(), 10)
  return Number.isFinite(n) && n > 0 ? n : 0
}

/**
 * Cleans a MAL date string, ignoring blank values and placeholder dates such as
 * "0000-00-00". Preserves valid YYYY-MM-DD dates (and clean partial dates like
 * YYYY or YYYY-MM if only day/month is 00).
 */
export function cleanMalDate(raw) {
  const value = String(raw ?? '').trim()
  if (!value || value === '0000-00-00') return ''

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return ''
  const [, year, month, day] = match
  const y = Number.parseInt(year, 10)
  const m = Number.parseInt(month, 10)
  const d = Number.parseInt(day, 10)

  if (!y || y <= 0) return ''
  if (m >= 1 && m <= 12 && d >= 1 && d <= 31) return `${year}-${month}-${day}`
  if (m >= 1 && m <= 12) return `${year}-${month}`
  return year
}

/**
 * Normalizes a raw MAL <my_status> value (text or numeric code) into a
 * canonical MAL status label for either 'manga' or 'anime'.
 */
export function normalizeMalStatus(raw, malType = 'manga') {
  const trimmed = String(raw ?? '').trim()
  const isAnime = malType === 'anime'
  const fallback = isAnime ? 'Plan to Watch' : 'Plan to Read'
  if (!trimmed) return fallback

  const codeMap = isAnime ? STATUS_CODE_MAP_ANIME : STATUS_CODE_MAP_MANGA
  if (codeMap[trimmed]) return codeMap[trimmed]

  const lower = trimmed.toLowerCase().replace(/[\s_-]+/g, ' ')
  if (lower === 'reading') return isAnime ? 'Watching' : 'Reading'
  if (lower === 'watching') return isAnime ? 'Watching' : 'Reading'
  if (lower === 'completed' || lower === 'complete' || lower === 'finished') return 'Completed'
  if (lower === 'on hold' || lower === 'onhold') return 'On-Hold'
  if (lower === 'dropped') return 'Dropped'
  if (lower === 'plan to read' || lower === 'plantoread' || lower === 'planned') {
    return isAnime ? 'Plan to Watch' : 'Plan to Read'
  }
  if (lower === 'plan to watch' || lower === 'plantowatch') {
    return isAnime ? 'Plan to Watch' : 'Plan to Read'
  }
  return fallback
}

/**
 * Maps a canonical MAL status into Hongakure's existing Reading Lists
 * LIST_STATUS_OPTIONS: ['Planned', 'Watching', 'Reading', 'Finished', 'On Hold', 'Dropped'].
 */
export function mapMalStatusToHongakure(malStatus, malType = 'manga') {
  const canonical = normalizeMalStatus(malStatus, malType)
  if (canonical === 'Reading') return 'Reading'
  if (canonical === 'Watching') return 'Watching'
  if (canonical === 'Completed') return 'Finished'
  if (canonical === 'On-Hold') return 'On Hold'
  if (canonical === 'Dropped') return 'Dropped'
  return 'Planned'
}

/**
 * Formats a MAL 0–10 score into Hongakure's rating string.
 * Score 0 (or invalid) is treated as unrated ('—').
 * - 'five-star': divides MAL 1–10 score by 2 (e.g., 9 -> '4.5', 8 -> '4.0', 10 -> '5.0')
 * - 'ten-point': keeps MAL 1–10 score as-is (e.g., 9 -> '9', 10 -> '10')
 */
export function formatMalScore(score, ratingMode = 'five-star') {
  const n = Number(score)
  if (!Number.isFinite(n) || n <= 0) return '—'
  const clamped = Math.min(10, Math.max(1, Math.round(n)))
  if (ratingMode === 'ten-point') {
    return String(clamped)
  }
  return (clamped / 2).toFixed(1)
}

/**
 * Formats human-readable progress text for a MAL entry (chapters/volumes or episodes).
 */
export function formatMalProgress(entry) {
  if (!entry) return ''
  if (entry.malType === 'anime') {
    const watched = parseNonNegInt(entry.watchedEpisodes)
    const total = parseNonNegInt(entry.totalEpisodes)
    if (watched > 0 && total > 0) return `Ep. ${watched}/${total}`
    if (watched > 0) return `Ep. ${watched}/?`
    if (total > 0) return `0/${total} ep`
    return ''
  }

  const readCh = parseNonNegInt(entry.readChapters)
  const totalCh = parseNonNegInt(entry.totalChapters)
  const readVol = parseNonNegInt(entry.readVolumes)
  const totalVol = parseNonNegInt(entry.totalVolumes)
  const parts = []

  if (readCh > 0 && totalCh > 0) parts.push(`Ch. ${readCh}/${totalCh}`)
  else if (readCh > 0) parts.push(`Ch. ${readCh}/?`)
  else if (totalCh > 0) parts.push(`0/${totalCh} ch`)

  if (readVol > 0 && totalVol > 0) parts.push(`Vol. ${readVol}/${totalVol}`)
  else if (readVol > 0) parts.push(`Vol. ${readVol}/?`)
  else if (totalVol > 0) parts.push(`0/${totalVol} vol`)

  return parts.join(' · ')
}

/**
 * Formats the total series length for Hongakure's `length` field.
 */
export function formatMalLength(entry) {
  if (!entry) return ''
  if (entry.malType === 'anime') {
    const total = parseNonNegInt(entry.totalEpisodes)
    if (total > 0) return `${total} ${total === 1 ? 'Episode' : 'Episodes'}`
    return ''
  }
  const totalCh = parseNonNegInt(entry.totalChapters)
  const totalVol = parseNonNegInt(entry.totalVolumes)
  const parts = []
  if (totalVol > 0) parts.push(`${totalVol} ${totalVol === 1 ? 'vol' : 'vols'}`)
  if (totalCh > 0) parts.push(`${totalCh} ${totalCh === 1 ? 'ch' : 'ch'}`)
  return parts.join(', ')
}

/**
 * Builds a clean human-readable `notes` summary from MAL comments, tags, and dates
 * so all imported details show up immediately in Hongakure's Reading List UI.
 */
export function buildMalNotesSummary(entry) {
  const parts = []
  if (entry.comments) parts.push(entry.comments)
  if (entry.tags) parts.push(`Tags: ${entry.tags}`)
  if (entry.startDate && entry.finishDate) {
    parts.push(`Dates: ${entry.startDate} → ${entry.finishDate}`)
  } else if (entry.startDate) {
    parts.push(`Started: ${entry.startDate}`)
  } else if (entry.finishDate) {
    parts.push(`Finished: ${entry.finishDate}`)
  }
  return parts.join(' · ')
}

function getDirectChildText(parentEl, tagName) {
  if (!parentEl) return ''
  const list = parentEl.getElementsByTagName(tagName)
  if (!list || list.length === 0) return ''
  return String(list[0].textContent ?? '').trim()
}

/**
 * Reads an uploaded .xml or .xml.gz File/Blob into a UTF-8 XML string.
 * Uses the built-in browser DecompressionStream('gzip') API for .gz files.
 */
export async function readMalExportFile(file) {
  if (!file) {
    throw new Error('Please choose a MyAnimeList .xml or .xml.gz export file.')
  }

  const name = String(file.name || '').trim()
  const lowerName = name.toLowerCase()
  const buffer = await file.arrayBuffer()
  const bytes = new Uint8Array(buffer)

  if (bytes.length === 0) {
    throw new Error('That file is empty. Please upload a valid MyAnimeList export.')
  }

  const looksGzipped = lowerName.endsWith('.gz') || isGzipBytes(bytes)
  if (looksGzipped) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error(
        'Your browser does not support automatic .xml.gz decompression. Please unzip the file first, then upload the extracted .xml file.',
      )
    }
    try {
      const sourceStream = new Blob([bytes]).stream()
      const decompressedStream = sourceStream.pipeThrough(new DecompressionStream('gzip'))
      const text = await new Response(decompressedStream).text()
      if (!text.trim()) {
        throw new Error('The decompressed .xml.gz file was empty.')
      }
      return text
    } catch (error) {
      if (error?.message?.includes('decompressed') || error?.message?.includes('browser')) {
        throw error
      }
      throw new Error(
        'Could not decompress this .xml.gz file. Make sure it is an unmodified MyAnimeList export, or unzip it and upload the .xml file directly.',
      )
    }
  }

  return new TextDecoder('utf-8').decode(bytes)
}

/**
 * Parses a MyAnimeList XML export string (Manga or Anime) using DOMParser.
 */
export function parseMalXmlText(xmlText, fileName = '') {
  const cleanText = String(xmlText ?? '')
    .replace(/^\uFEFF/, '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
    .trim()
  if (!cleanText) {
    throw new Error('The selected file is empty.')
  }

  if (typeof DOMParser === 'undefined') {
    throw new Error('XML parsing (DOMParser) is unavailable in this environment.')
  }

  const parser = new DOMParser()
  const doc = parser.parseFromString(cleanText, 'application/xml')
  const parseErr = doc.getElementsByTagName('parsererror')
  if (parseErr && parseErr.length > 0) {
    throw new Error(
      'This file could not be read as valid XML. Please upload an unmodified MyAnimeList .xml or .xml.gz export.',
    )
  }

  const mangaNodes = Array.from(doc.getElementsByTagName('manga'))
  const animeNodes = Array.from(doc.getElementsByTagName('anime'))
  const myInfoNode = doc.getElementsByTagName('myinfo')[0] ?? null
  const username = getDirectChildText(myInfoNode, 'user_name')
  const exportTypeCode = getDirectChildText(myInfoNode, 'user_export_type')

  let malType = ''
  let rawNodes = []
  if (mangaNodes.length > 0 && animeNodes.length === 0) {
    malType = 'manga'
    rawNodes = mangaNodes
  } else if (animeNodes.length > 0 && mangaNodes.length === 0) {
    malType = 'anime'
    rawNodes = animeNodes
  } else if (mangaNodes.length > 0 && animeNodes.length > 0) {
    malType = mangaNodes.length >= animeNodes.length ? 'manga' : 'anime'
    rawNodes = malType === 'manga' ? mangaNodes : animeNodes
  } else if (doc.getElementsByTagName('myanimelist').length > 0) {
    malType = exportTypeCode === '2' ? 'manga' : 'anime'
    throw new Error(
      `This MyAnimeList ${malType} export does not contain any titles yet.`,
    )
  } else {
    throw new Error(
      'No MyAnimeList <manga> or <anime> entries were found in this file. Make sure you uploaded an official MAL list export.',
    )
  }

  const canonicalStatuses = malType === 'anime' ? MAL_ANIME_STATUSES : MAL_MANGA_STATUSES
  const statusCounts = Object.fromEntries(canonicalStatuses.map((st) => [st, 0]))
  const entries = []

  for (const node of rawNodes) {
    if (malType === 'manga') {
      const malId = getDirectChildText(node, 'manga_mangadb_id')
      const title = getDirectChildText(node, 'manga_title')
      if (!title) continue
      const malStatus = normalizeMalStatus(getDirectChildText(node, 'my_status'), 'manga')
      const score = Math.min(10, Math.max(0, parseNonNegInt(getDirectChildText(node, 'my_score'))))
      const entry = {
        malType: 'manga',
        malId,
        title,
        totalChapters: parseNonNegInt(getDirectChildText(node, 'manga_chapters')),
        totalVolumes: parseNonNegInt(getDirectChildText(node, 'manga_volumes')),
        readChapters: parseNonNegInt(getDirectChildText(node, 'my_read_chapters')),
        readVolumes: parseNonNegInt(getDirectChildText(node, 'my_read_volumes')),
        malStatus,
        score,
        startDate: cleanMalDate(getDirectChildText(node, 'my_start_date')),
        finishDate: cleanMalDate(getDirectChildText(node, 'my_finish_date')),
        tags: getDirectChildText(node, 'my_tags'),
        comments: getDirectChildText(node, 'my_comments'),
      }
      entries.push(entry)
      statusCounts[malStatus] = (statusCounts[malStatus] || 0) + 1
    } else {
      const malId = getDirectChildText(node, 'series_animedb_id')
      const title = getDirectChildText(node, 'series_title')
      if (!title) continue
      const malStatus = normalizeMalStatus(getDirectChildText(node, 'my_status'), 'anime')
      const score = Math.min(10, Math.max(0, parseNonNegInt(getDirectChildText(node, 'my_score'))))
      const entry = {
        malType: 'anime',
        malId,
        title,
        totalEpisodes: parseNonNegInt(getDirectChildText(node, 'series_episodes')),
        watchedEpisodes: parseNonNegInt(getDirectChildText(node, 'my_watched_episodes')),
        malStatus,
        score,
        startDate: cleanMalDate(getDirectChildText(node, 'my_start_date')),
        finishDate: cleanMalDate(getDirectChildText(node, 'my_finish_date')),
        tags: getDirectChildText(node, 'my_tags'),
        comments: getDirectChildText(node, 'my_comments'),
      }
      entries.push(entry)
      statusCounts[malStatus] = (statusCounts[malStatus] || 0) + 1
    }
  }

  if (entries.length === 0) {
    throw new Error('No titled entries could be read from this MyAnimeList export.')
  }

  return {
    malType,
    fileName,
    username,
    defaultListName: malType === 'anime' ? 'MAL Anime' : 'MAL Manga',
    statuses: canonicalStatuses,
    statusCounts,
    entries,
    totalCount: entries.length,
  }
}

export async function parseMalExportFile(file) {
  const xmlText = await readMalExportFile(file)
  return parseMalXmlText(xmlText, file.name || '')
}

function normalizeTitleKey(title) {
  return String(title ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
}

function findMatchingItemIndex(items, entry) {
  const entryMalId = String(entry.malId ?? '').trim()
  if (entryMalId) {
    const byId = items.findIndex(
      (item) =>
        item &&
        String(item.malId ?? '').trim() === entryMalId &&
        (!item.malType || item.malType === entry.malType),
    )
    if (byId !== -1) return byId
  }

  const titleKey = normalizeTitleKey(entry.title)
  if (!titleKey) return -1
  return items.findIndex((item) => item && normalizeTitleKey(item.title) === titleKey)
}

function statusToneForList(malStatus, malType) {
  if (malStatus === 'Reading' || malStatus === 'Watching') return 'pink'
  if (malStatus === 'Completed') return 'mint'
  if (malStatus === 'On-Hold') return 'butter'
  if (malStatus === 'Dropped') return 'berry'
  return malType === 'anime' ? 'sky' : 'lavender'
}

export function malEntryToReadingListItem(entry, { ratingMode = 'five-star', id } = {}) {
  const status = mapMalStatusToHongakure(entry.malStatus, entry.malType)
  const progress = formatMalProgress(entry)
  const length = formatMalLength(entry) || progress
  const notes = buildMalNotesSummary(entry)

  const item = {
    id:
      id ||
      `mal-${entry.malType}-${entry.malId || 'item'}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    title: entry.title,
    author: '',
    status,
    genre: entry.malType === 'anime' ? 'Anime' : 'Manga',
    releaseStatus: 'Unconfirmed',
    length,
    progress,
    releaseDate: '',
    startDate: entry.startDate || '',
    finishDate: entry.finishDate || '',
    tags: entry.tags || '',
    comments: entry.comments || '',
    description: '',
    rating: formatMalScore(entry.score, ratingMode),
    tone: entry.malType === 'anime' ? 'sky' : 'pink',
    coverImage: '',
    coverFrame: 'classic',
    notes,
    malId: entry.malId || '',
    malType: entry.malType,
  }

  if (entry.malType === 'manga') {
    item.malReadChapters = entry.readChapters
    item.malTotalChapters = entry.totalChapters
    item.malReadVolumes = entry.readVolumes
    item.malTotalVolumes = entry.totalVolumes
  } else {
    item.malWatchedEpisodes = entry.watchedEpisodes
    item.malTotalEpisodes = entry.totalEpisodes
  }

  return item
}

function mergeUpdatedItem(existing, incoming) {
  return {
    ...existing,
    title: incoming.title || existing.title,
    status: incoming.status,
    rating: incoming.rating,
    length: incoming.length || existing.length || '',
    progress: incoming.progress,
    startDate: incoming.startDate || existing.startDate || '',
    finishDate: incoming.finishDate || existing.finishDate || '',
    tags: incoming.tags || existing.tags || '',
    comments: incoming.comments || existing.comments || '',
    notes: incoming.notes || existing.notes || '',
    malId: incoming.malId || existing.malId || '',
    malType: incoming.malType || existing.malType || '',
    ...(incoming.malType === 'manga'
      ? {
          malReadChapters: incoming.malReadChapters,
          malTotalChapters: incoming.malTotalChapters,
          malReadVolumes: incoming.malReadVolumes,
          malTotalVolumes: incoming.malTotalVolumes,
        }
      : {
          malWatchedEpisodes: incoming.malWatchedEpisodes,
          malTotalEpisodes: incoming.malTotalEpisodes,
        }),
  }
}

/**
 * Applies a MAL import to `existingLists` (pure function, does not mutate inputs).
 * Returns `{ lists, summary }` where `summary` contains `{ added, updated, skipped, targetListId, createdListNames, selectedCount }`.
 */
export function applyMalImport(existingLists, parsedExport, options = {}) {
  const safeLists = Array.isArray(existingLists) ? existingLists : []
  const {
    targetMode = 'new',
    newListName = parsedExport.defaultListName,
    existingListId = '',
    includedStatuses = parsedExport.statuses,
    duplicateMode = 'skip',
    ratingMode = 'five-star',
  } = options

  const includedSet = new Set(includedStatuses)
  const selectedEntries = parsedExport.entries.filter((entry) => includedSet.has(entry.malStatus))

  let added = 0
  let updated = 0
  let skipped = 0
  const createdListNames = []
  let focusListId = null

  // Shallow clone lists & items arrays so we never mutate React state directly
  const nextLists = safeLists.map((list) => ({
    ...list,
    items: Array.isArray(list.items) ? [...list.items] : [],
  }))

  const baseDesc = parsedExport.username
    ? `Imported from ${parsedExport.username}'s MyAnimeList (${parsedExport.malType === 'anime' ? 'Anime' : 'Manga'})`
    : `Imported from MyAnimeList (${parsedExport.malType === 'anime' ? 'Anime' : 'Manga'})`

  const stamp = Date.now().toString(36)
  let seq = 0

  const importEntriesIntoList = (targetList, entriesForList) => {
    const newlyAdded = []
    for (const entry of entriesForList) {
      seq += 1
      const incoming = malEntryToReadingListItem(entry, {
        ratingMode,
        id: `mal-${entry.malType}-${entry.malId || seq}-${stamp}-${seq}`,
      })
      const existingIdx =
        duplicateMode === 'import'
          ? -1
          : findMatchingItemIndex(targetList.items, entry)

      if (existingIdx !== -1) {
        if (duplicateMode === 'skip') {
          skipped += 1
        } else if (duplicateMode === 'update') {
          targetList.items[existingIdx] = mergeUpdatedItem(targetList.items[existingIdx], incoming)
          updated += 1
        }
        continue
      }

      const pendingIdx =
        duplicateMode === 'import'
          ? -1
          : findMatchingItemIndex(newlyAdded, entry)

      if (pendingIdx !== -1) {
        if (duplicateMode === 'skip') {
          skipped += 1
        } else if (duplicateMode === 'update') {
          newlyAdded[pendingIdx] = mergeUpdatedItem(newlyAdded[pendingIdx], incoming)
          updated += 1
        }
      } else {
        newlyAdded.push(incoming)
        added += 1
      }
    }
    if (newlyAdded.length > 0) {
      targetList.items = [...newlyAdded, ...targetList.items]
    }
  }

  if (selectedEntries.length === 0) {
    return {
      lists: nextLists,
      summary: {
        selectedCount: 0,
        added: 0,
        updated: 0,
        skipped: 0,
        targetListId: null,
        createdListNames: [],
      },
    }
  }

  if (targetMode === 'existing') {
    const target = nextLists.find((list) => list.id === existingListId)
    if (!target) {
      throw new Error('Please pick an existing Reading List to import into.')
    }
    importEntriesIntoList(target, selectedEntries)
    focusListId = target.id
  } else if (targetMode === 'by-status') {
    const prefix = String(newListName || parsedExport.defaultListName).trim() || parsedExport.defaultListName
    for (const malStatus of parsedExport.statuses) {
      const bucket = selectedEntries.filter((entry) => entry.malStatus === malStatus)
      if (bucket.length === 0) continue

      const listTitle = `${prefix} — ${malStatus}`
      let target = nextLists.find((list) => normalizeTitleKey(list.name) === normalizeTitleKey(listTitle))
      if (!target) {
        target = {
          id: `list-mal-${stamp}-${nextLists.length + 1}`,
          name: listTitle,
          description: `${baseDesc} · ${malStatus}`,
          tone: statusToneForList(malStatus, parsedExport.malType),
          coverImage: '',
          coverFrame: 'classic',
          items: [],
        }
        nextLists.push(target)
        createdListNames.push(listTitle)
      }
      importEntriesIntoList(target, bucket)
      if (!focusListId) focusListId = target.id
    }
  } else {
    // targetMode === 'new'
    const cleanName = String(newListName || '').trim() || parsedExport.defaultListName
    const created = {
      id: `list-mal-${stamp}-${nextLists.length + 1}`,
      name: cleanName,
      description: baseDesc,
      tone: parsedExport.malType === 'anime' ? 'sky' : 'pink',
      coverImage: '',
      coverFrame: 'classic',
      items: [],
    }
    importEntriesIntoList(created, selectedEntries)
    nextLists.push(created)
    createdListNames.push(cleanName)
    focusListId = created.id
  }

  return {
    lists: nextLists,
    summary: {
      selectedCount: selectedEntries.length,
      added,
      updated,
      skipped,
      targetListId: targetMode === 'by-status' ? null : focusListId,
      createdListNames,
    },
  }
}

/**
 * Computes a live preview of what `applyMalImport` will do without saving.
 */
export function previewMalImport(existingLists, parsedExport, options = {}) {
  try {
    return applyMalImport(existingLists, parsedExport, options).summary
  } catch {
    return {
      selectedCount: 0,
      added: 0,
      updated: 0,
      skipped: 0,
      targetListId: null,
      createdListNames: [],
    }
  }
}
