import { normalizeGenres } from './books.js'

/**
 * Rate-limit-safe Jikan API v4 fetcher for MyAnimeList covers & metadata.
 *
 * - Static imports only (zero dynamic import()).
 * - Uses public Jikan API v4 endpoints (no API key required):
 *     Manga: https://api.jikan.moe/v4/manga/{malId}
 *     Anime: https://api.jikan.moe/v4/anime/{malId}
 * - Keeps cover URLs lightweight (`https://cdn.myanimelist.net/...`) so
 *   `hongakure-data.json` stays small and fast to sync with Google Drive.
 * - Fetches sequentially with a ~1.1s delay between requests and automatic
 *   HTTP 429 retry/backoff, supporting clean Pause/Stop at any point.
 */

export const JIKAN_API_BASE = 'https://api.jikan.moe/v4'
export const JIKAN_REQUEST_DELAY_MS = 1100
export const JIKAN_MAX_RETRIES = 4

const GENERIC_GENRE_RE = /^(general|manga|anime)$/i
const MAL_PLACEHOLDER_IMG_RE = /questionmark|qm_23|apple-touch-icon/i

export function hasMalId(item) {
  return Boolean(item && String(item.malId ?? '').trim())
}

export function itemNeedsMalDetails(item) {
  if (!hasMalId(item)) return false
  const missingCover = !String(item.coverImage ?? '').trim()
  const missingBlurb = !String(item.description ?? '').trim()
  const genreStr = String(item.genre ?? '').trim()
  const missingGenres = !genreStr || GENERIC_GENRE_RE.test(genreStr)
  return missingCover || missingBlurb || missingGenres
}

export function getMalFetchQueue(items, { overwrite = false } = {}) {
  if (!Array.isArray(items)) return []
  return items.filter((item) => {
    if (!hasMalId(item)) return false
    return overwrite ? true : itemNeedsMalDetails(item)
  })
}

export function buildJikanUrl(malId, malType = 'manga') {
  const kind = malType === 'anime' ? 'anime' : 'manga'
  return `${JIKAN_API_BASE}/${kind}/${encodeURIComponent(String(malId).trim())}`
}

/**
 * Maps Jikan's `status` string into Hongakure's Reading Lists releaseStatus options:
 * ['Unconfirmed', 'Confirmed', 'New Release', 'Airing', 'Hiatus', 'Complete', 'Cancelled']
 */
export function mapJikanReleaseStatus(rawStatus) {
  const lower = String(rawStatus ?? '').trim().toLowerCase()
  if (!lower) return ''
  if (lower.includes('hiatus')) return 'Hiatus'
  if (lower.includes('publishing') || lower.includes('currently airing') || lower === 'airing' || lower === 'ongoing') {
    return 'Airing'
  }
  if (lower.includes('finished') || lower === 'complete' || lower === 'completed') {
    return 'Complete'
  }
  if (lower.includes('discontinued') || lower.includes('cancelled') || lower.includes('canceled')) {
    return 'Cancelled'
  }
  if (lower.includes('not yet') || lower.includes('upcoming')) {
    return 'Confirmed'
  }
  return ''
}

function formatPersonName(rawName) {
  const name = String(rawName ?? '').trim()
  if (!name) return ''
  const parts = name.split(',')
  if (parts.length === 2) {
    const last = parts[0].trim()
    const first = parts[1].trim()
    if (first && last) return `${first} ${last}`
  }
  return name
}

function extractReleaseDateFromJikan(dateObj) {
  if (!dateObj || typeof dateObj !== 'object') return ''
  const fromProp = dateObj.prop?.from
  if (fromProp && typeof fromProp === 'object') {
    const y = Number(fromProp.year)
    const m = Number(fromProp.month)
    const d = Number(fromProp.day)
    if (Number.isFinite(y) && y > 0) {
      const yStr = String(Math.floor(y)).padStart(4, '0')
      if (Number.isFinite(m) && m >= 1 && m <= 12) {
        const mStr = String(Math.floor(m)).padStart(2, '0')
        if (Number.isFinite(d) && d >= 1 && d <= 31) {
          return `${yStr}-${mStr}-${String(Math.floor(d)).padStart(2, '0')}`
        }
        return `${yStr}-${mStr}`
      }
      return yStr
    }
  }

  const iso = String(dateObj.from ?? '').trim()
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  if (match) {
    const [, y, m, d] = match
    if (y !== '0000' && m !== '00' && d !== '00') return `${y}-${m}-${d}`
    if (y !== '0000' && m !== '00') return `${y}-${m}`
    if (y !== '0000') return y
  }
  return ''
}

function cleanSynopsis(raw) {
  const text = String(raw ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/\s*\[Written by MAL Rewrite\]\s*$/i, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  return text
}

function pickCoverUrl(images) {
  if (!images || typeof images !== 'object') return ''
  const candidates = [
    images.jpg?.large_image_url,
    images.jpg?.image_url,
    images.webp?.large_image_url,
    images.webp?.image_url,
  ]
  for (const raw of candidates) {
    const url = String(raw ?? '').trim()
    if (!url || !/^https:\/\//i.test(url)) continue
    if (MAL_PLACEHOLDER_IMG_RE.test(url)) continue
    return url
  }
  return ''
}

function formatJikanLength(data, malType) {
  if (!data || typeof data !== 'object') return ''
  if (malType === 'anime') {
    const eps = Number(data.episodes)
    if (Number.isFinite(eps) && eps > 0) {
      return `${Math.floor(eps)} ${Math.floor(eps) === 1 ? 'Episode' : 'Episodes'}`
    }
    return ''
  }
  const parts = []
  const vols = Number(data.volumes)
  const chs = Number(data.chapters)
  if (Number.isFinite(vols) && vols > 0) {
    parts.push(`${Math.floor(vols)} ${Math.floor(vols) === 1 ? 'vol' : 'vols'}`)
  }
  if (Number.isFinite(chs) && chs > 0) {
    parts.push(`${Math.floor(chs)} ch`)
  }
  return parts.join(', ')
}

/**
 * Extracts normalized Hongakure Reading List fields from a Jikan v4 response.
 */
export function extractJikanDetails(payload, malType = 'manga') {
  const data = payload?.data && typeof payload.data === 'object' ? payload.data : payload
  if (!data || typeof data !== 'object') {
    throw new Error('Unexpected empty response from Jikan API.')
  }

  const coverImage = pickCoverUrl(data.images)
  const description = cleanSynopsis(data.synopsis)

  const rawGenreNames = [
    ...(Array.isArray(data.genres) ? data.genres : []),
    ...(Array.isArray(data.explicit_genres) ? data.explicit_genres : []),
    ...(Array.isArray(data.themes) ? data.themes : []),
    ...(Array.isArray(data.demographics) ? data.demographics : []),
  ]
    .map((entry) => String(entry?.name ?? '').trim())
    .filter(Boolean)

  const genre = normalizeGenres(rawGenreNames.join(', '))

  let author = ''
  if (malType === 'anime') {
    const studios = Array.isArray(data.studios) ? data.studios : []
    const studioNames = Array.from(
      new Set(studios.map((s) => String(s?.name ?? '').trim()).filter(Boolean)),
    )
    author = studioNames.join(', ')
  } else {
    const authors = Array.isArray(data.authors) ? data.authors : []
    const authorNames = Array.from(
      new Set(authors.map((a) => formatPersonName(a?.name)).filter(Boolean)),
    )
    author = authorNames.join(', ')
  }

  const releaseDate = extractReleaseDateFromJikan(
    malType === 'anime' ? data.aired : data.published,
  )
  const releaseStatus = mapJikanReleaseStatus(data.status)
  const length = formatJikanLength(data, malType)

  return {
    coverImage,
    description,
    genre,
    author,
    releaseDate,
    releaseStatus,
    length,
  }
}

/**
 * Merges fetched Jikan details into an existing Reading List item without
 * clobbering user data unless `overwrite` is true.
 */
export function mergeJikanDetailsIntoItem(item, details, { overwrite = false } = {}) {
  if (!item || !details) return item

  const hasCustomCover = Boolean(String(item.coverImage ?? '').trim())
  const hasDesc = Boolean(String(item.description ?? '').trim())
  const curGenre = String(item.genre ?? '').trim()
  const hasRealGenre = Boolean(curGenre) && !GENERIC_GENRE_RE.test(curGenre)
  const curAuthor = String(item.author ?? '').trim()
  const hasAuthor = Boolean(curAuthor) && curAuthor !== 'Unknown Creator'
  const hasReleaseDate = Boolean(String(item.releaseDate ?? '').trim())
  const hasReleaseStatus =
    Boolean(item.releaseStatus) && item.releaseStatus !== 'Unconfirmed'
  const hasLength = Boolean(String(item.length ?? '').trim())

  const next = { ...item }

  if (details.coverImage && (overwrite || !hasCustomCover)) {
    next.coverImage = details.coverImage
  }
  if (details.description && (overwrite || !hasDesc)) {
    next.description = details.description
  }
  if (details.genre && (overwrite || !hasRealGenre)) {
    next.genre = details.genre
  }
  if (details.author && (overwrite || !hasAuthor)) {
    next.author = details.author
  }
  if (details.releaseDate && (overwrite || !hasReleaseDate)) {
    next.releaseDate = details.releaseDate
  }
  if (details.releaseStatus && (overwrite || !hasReleaseStatus)) {
    next.releaseStatus = details.releaseStatus
  }
  if (details.length && (overwrite || !hasLength)) {
    next.length = details.length
  }

  return next
}

export function abortableSleep(ms, signal) {
  if (ms <= 0) return Promise.resolve()
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(createAbortError())
      return
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener?.('abort', onAbort)
      resolve()
    }, ms)
    function onAbort() {
      clearTimeout(timer)
      reject(createAbortError())
    }
    signal?.addEventListener?.('abort', onAbort, { once: true })
  })
}

function createAbortError() {
  const err = new Error('Fetch paused.')
  err.name = 'AbortError'
  return err
}

function parseRetryAfterMs(res, attempt) {
  const header = res?.headers?.get?.('Retry-After')
  if (header) {
    const secs = Number.parseFloat(header)
    if (Number.isFinite(secs) && secs > 0) {
      return Math.min(20000, Math.max(1500, Math.ceil(secs * 1000)))
    }
  }
  const backoffTable = [2500, 4000, 6000, 8500]
  return backoffTable[Math.min(attempt, backoffTable.length - 1)]
}

/**
 * Fetches Jikan API v4 metadata for a single MAL-linked item, with automatic
 * retry/backoff on HTTP 429 (rate limit) or transient HTTP 503/504 errors.
 */
export async function fetchJikanDetailsForItem(
  item,
  { signal, onRateLimitWait, fetchImpl = fetch } = {},
) {
  if (!hasMalId(item)) {
    throw new Error('This item does not have a saved MyAnimeList ID.')
  }
  const malType = item.malType === 'anime' ? 'anime' : 'manga'
  const url = buildJikanUrl(item.malId, malType)

  for (let attempt = 0; attempt <= JIKAN_MAX_RETRIES; attempt += 1) {
    if (signal?.aborted) throw createAbortError()

    let res
    try {
      res = await fetchImpl(url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal,
      })
    } catch (error) {
      if (error?.name === 'AbortError' || signal?.aborted) {
        throw createAbortError()
      }
      if (attempt < JIKAN_MAX_RETRIES) {
        const waitMs = 2500 + attempt * 1500
        onRateLimitWait?.(Math.ceil(waitMs / 1000), attempt + 1, 'network')
        await abortableSleep(waitMs, signal)
        continue
      }
      throw new Error(
        'Could not reach api.jikan.moe. Check your internet connection and try again.',
      )
    }

    if (res.status === 429 || res.status === 503 || res.status === 504) {
      if (attempt >= JIKAN_MAX_RETRIES) {
        throw new Error(
          'Jikan API is temporarily rate-limiting requests (HTTP 429). Please wait a moment and try again.',
        )
      }
      const waitMs = parseRetryAfterMs(res, attempt)
      onRateLimitWait?.(Math.ceil(waitMs / 1000), attempt + 1, 'rate-limit')
      await abortableSleep(waitMs, signal)
      continue
    }

    if (res.status === 404) {
      const err = new Error(`MAL #${item.malId} was not found on Jikan (404).`)
      err.notFound = true
      throw err
    }

    if (!res.ok) {
      throw new Error(`Jikan API returned HTTP ${res.status} for MAL #${item.malId}.`)
    }

    const json = await res.json()
    return extractJikanDetails(json, malType)
  }

  throw new Error('Could not fetch details from Jikan API.')
}

/**
 * Sequentially fetches Jikan details for a queue of items with a ~1.1s delay
 * between requests. Saves progress via `onItemUpdated(updatedItem)` after each
 * title so stopping partway preserves everything already fetched.
 */
export async function runMalDetailsBatch(
  queue,
  {
    overwrite = false,
    delayMs = JIKAN_REQUEST_DELAY_MS,
    signal,
    fetchImpl = fetch,
    onProgress,
    onItemUpdated,
    onItemError,
    onRateLimitWait,
  } = {},
) {
  const total = queue.length
  let completed = 0
  let updated = 0
  let failed = 0
  let aborted = false

  for (let idx = 0; idx < total; idx += 1) {
    if (signal?.aborted) {
      aborted = true
      break
    }

    const item = queue[idx]
    onProgress?.({
      current: idx + 1,
      total,
      completed,
      updated,
      failed,
      title: item.title,
      malId: item.malId,
    })

    try {
      const details = await fetchJikanDetailsForItem(item, {
        signal,
        fetchImpl,
        onRateLimitWait: (seconds, attempt, reason) =>
          onRateLimitWait?.({
            seconds,
            attempt,
            reason,
            title: item.title,
            current: idx + 1,
            total,
          }),
      })
      const merged = mergeJikanDetailsIntoItem(item, details, { overwrite })
      updated += 1
      completed += 1
      onItemUpdated?.(merged, { index: idx, completed, total, updated, failed })
    } catch (error) {
      if (error?.name === 'AbortError' || signal?.aborted) {
        aborted = true
        break
      }
      failed += 1
      completed += 1
      onItemError?.({
        itemId: item.id,
        malId: item.malId,
        title: item.title,
        message: error?.message || 'Failed to fetch details.',
      })
    }

    onProgress?.({
      current: idx + 1,
      total,
      completed,
      updated,
      failed,
      title: item.title,
      malId: item.malId,
    })

    if (idx < total - 1 && delayMs > 0) {
      try {
        await abortableSleep(delayMs, signal)
      } catch (error) {
        if (error?.name === 'AbortError' || signal?.aborted) {
          aborted = true
          break
        }
      }
    }
  }

  return {
    total,
    completed,
    updated,
    failed,
    aborted,
  }
}
