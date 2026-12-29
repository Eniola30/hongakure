import { useEffect, useMemo, useRef, useState } from 'react'
import {
  getMalFetchQueue,
  hasMalId,
  runMalDetailsBatch,
} from './malDetailsFetch.js'
import { PixelWindow } from './PixelWindow.jsx'

function formatDurationEstimate(count) {
  const secs = Math.max(1, Math.round(count * 1.15))
  if (secs < 60) return `~${secs}s`
  const mins = Math.floor(secs / 60)
  const rem = secs % 60
  return rem > 0 ? `~${mins}m ${rem}s` : `~${mins}m`
}

export function MalDetailsModal({ list, onUpdateItem, onClose }) {
  const [overwrite, setOverwrite] = useState(false)
  const [phase, setPhase] = useState('idle') // 'idle' | 'running' | 'paused' | 'done'
  const [progress, setProgress] = useState({
    current: 0,
    total: 0,
    completed: 0,
    updated: 0,
    failed: 0,
    title: '',
  })
  const [rateLimitMsg, setRateLimitMsg] = useState('')
  const [errors, setErrors] = useState([])

  const abortRef = useRef(null)
  const processedIdsRef = useRef(new Set())
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      abortRef.current?.abort()
    }
  }, [])

  const malItems = useMemo(
    () => (Array.isArray(list?.items) ? list.items.filter(hasMalId) : []),
    [list],
  )
  const missingQueue = useMemo(
    () => getMalFetchQueue(list?.items, { overwrite: false }),
    [list],
  )
  const fullQueue = useMemo(
    () => getMalFetchQueue(list?.items, { overwrite }),
    [list, overwrite],
  )
  const remainingQueue = useMemo(
    () => fullQueue.filter((item) => !processedIdsRef.current.has(item.id)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fullQueue, phase, progress.completed],
  )

  async function startFetching({ resume = false } = {}) {
    if (phase === 'running') return
    if (!resume) {
      processedIdsRef.current = new Set()
      setErrors([])
    }

    const queue = resume
      ? fullQueue.filter((item) => !processedIdsRef.current.has(item.id))
      : fullQueue

    if (queue.length === 0) {
      setPhase('done')
      return
    }

    const controller = new AbortController()
    abortRef.current = controller
    const priorUpdated = resume ? progress.updated : 0
    const priorFailed = resume ? progress.failed : 0
    const priorCompleted = resume ? progress.completed : 0
    const overallTotal = resume ? priorCompleted + queue.length : queue.length

    setRateLimitMsg('')
    setPhase('running')
    setProgress({
      current: priorCompleted + 1,
      total: overallTotal,
      completed: priorCompleted,
      updated: priorUpdated,
      failed: priorFailed,
      title: queue[0]?.title || '',
    })

    const result = await runMalDetailsBatch(queue, {
      overwrite,
      signal: controller.signal,
      onProgress: (info) => {
        if (!mountedRef.current) return
        setRateLimitMsg('')
        setProgress({
          current: Math.min(overallTotal, priorCompleted + info.current),
          total: overallTotal,
          completed: priorCompleted + info.completed,
          updated: priorUpdated + info.updated,
          failed: priorFailed + info.failed,
          title: info.title,
        })
      },
      onItemUpdated: (updatedItem) => {
        processedIdsRef.current.add(updatedItem.id)
        onUpdateItem(updatedItem)
      },
      onItemError: (errInfo) => {
        processedIdsRef.current.add(errInfo.itemId)
        if (!mountedRef.current) return
        setErrors((prev) => [...prev, errInfo])
      },
      onRateLimitWait: ({ seconds, reason }) => {
        if (!mountedRef.current) return
        setRateLimitMsg(
          reason === 'network'
            ? `Connection hiccup — retrying in ${seconds}s…`
            : `Jikan rate-limit pause (HTTP 429) — retrying in ${seconds}s…`,
        )
      },
    })

    if (!mountedRef.current) return
    abortRef.current = null
    setRateLimitMsg('')
    setProgress((prev) => ({
      ...prev,
      completed: priorCompleted + result.completed,
      updated: priorUpdated + result.updated,
      failed: priorFailed + result.failed,
    }))
    setPhase(result.aborted ? 'paused' : 'done')
  }

  function handleStop() {
    abortRef.current?.abort()
  }

  function handleClose() {
    abortRef.current?.abort()
    onClose()
  }

  const pct =
    progress.total > 0
      ? Math.min(100, Math.round((progress.completed / progress.total) * 100))
      : 0

  return (
    <div className="modal-backdrop" onClick={handleClose}>
      <div
        className="modal-slot edit-dialog-slot mal-fetch-slot"
        role="dialog"
        aria-modal="true"
        aria-labelledby="mal-fetch-title"
        onClick={(event) => event.stopPropagation()}
      >
        <PixelWindow title="fetch_mal_details.dlg" onClose={handleClose}>
          <div className="shelf-dialog-form mal-fetch-form">
            <div>
              <h2 id="mal-fetch-title">Fetch MAL Covers &amp; Details</h2>
              <p className="muted">
                Pulls cover art URLs, synopses, genres, authors/studios, and release info from
                MyAnimeList (via Jikan API) for <strong>{list?.name}</strong>.
              </p>
            </div>

            <div className="mal-summary-box">
              <div className="mal-summary-badges">
                <span className="tag">
                  {malItems.length} MAL {malItems.length === 1 ? 'title' : 'titles'}
                </span>
                <span className="tag">
                  {missingQueue.length} missing cover/blurb/genres
                </span>
              </div>
              <p className="muted mal-fetch-hint">
                Fetches one title at a time (~1.1s pause between requests) to stay safely under
                rate limits. Progress is saved after every title so you can stop anytime.
              </p>
            </div>

            {phase === 'idle' && (
              <>
                <label className={`mal-status-check mal-overwrite-toggle${overwrite ? ' checked' : ''}`}>
                  <input
                    type="checkbox"
                    checked={overwrite}
                    onChange={(event) => {
                      processedIdsRef.current = new Set()
                      setOverwrite(event.target.checked)
                    }}
                  />
                  <span className="mal-status-copy">
                    <span className="mal-status-name">Overwrite existing details</span>
                    <span className="muted mal-status-map">
                      {overwrite
                        ? `Will refresh all ${fullQueue.length} MAL titles in this list.`
                        : 'Only fills in titles missing a cover, blurb, or genres.'}
                    </span>
                  </span>
                </label>

                <div className="mal-preview-footer">
                  {fullQueue.length === 0 ? (
                    <span>
                      All {malItems.length} MAL titles already have covers, blurbs, and genres!
                      Check <strong>Overwrite existing details</strong> above if you want to refresh
                      them.
                    </span>
                  ) : (
                    <span>
                      <strong>Ready to fetch:</strong> {fullQueue.length}{' '}
                      {fullQueue.length === 1 ? 'title' : 'titles'} (
                      {formatDurationEstimate(fullQueue.length)})
                    </span>
                  )}
                </div>

                <div className="modal-actions">
                  <button
                    type="button"
                    className="pixel-btn"
                    disabled={fullQueue.length === 0}
                    onClick={() => startFetching({ resume: false })}
                  >
                    ✦ Fetch {fullQueue.length} {fullQueue.length === 1 ? 'Title' : 'Titles'}
                  </button>
                  <button type="button" className="pixel-btn" onClick={handleClose}>
                    Cancel
                  </button>
                </div>
              </>
            )}

            {phase !== 'idle' && (
              <>
                <div className="mal-fetch-progress-box" aria-live="polite">
                  <div className="goal-bar-label">
                    <strong>
                      {phase === 'running'
                        ? `Fetching ${progress.current} of ${progress.total}…`
                        : phase === 'paused'
                          ? `Paused at ${progress.completed} of ${progress.total}`
                          : `Finished ${progress.completed} of ${progress.total}`}
                    </strong>
                    <span className="muted">{pct}%</span>
                  </div>

                  <div className="goal-track">
                    <div className="goal-fill" style={{ width: `${pct}%` }} />
                  </div>

                  {phase === 'running' && progress.title && (
                    <p className="muted mal-fetch-current" title={progress.title}>
                      Current: <strong>{progress.title}</strong>
                    </p>
                  )}

                  {rateLimitMsg && (
                    <p className="mal-rate-limit-note" role="status">
                      ⏳ {rateLimitMsg}
                    </p>
                  )}

                  <div className="mal-fetch-stats">
                    <span className="tag">♥ {progress.updated} updated</span>
                    {progress.failed > 0 && (
                      <span className="tag">! {progress.failed} skipped/failed</span>
                    )}
                    {phase === 'paused' && (
                      <span className="muted">
                        Everything fetched so far has been saved.
                      </span>
                    )}
                  </div>
                </div>

                {errors.length > 0 && (
                  <div className="mal-fetch-errors">
                    <p className="mal-section-title">Skipped / Failed Titles ({errors.length})</p>
                    <ul className="mal-fetch-error-list">
                      {errors.map((err, idx) => (
                        <li key={`${err.itemId}-${idx}`}>
                          <strong>{err.title}</strong>: <span className="muted">{err.message}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="modal-actions">
                  {phase === 'running' ? (
                    <button type="button" className="pixel-btn" onClick={handleStop}>
                      ■ Pause / Stop
                    </button>
                  ) : (
                    <>
                      {phase === 'paused' && remainingQueue.length > 0 && (
                        <button
                          type="button"
                          className="pixel-btn"
                          onClick={() => startFetching({ resume: true })}
                        >
                          ▶ Resume ({remainingQueue.length} left)
                        </button>
                      )}
                      <button type="button" className="pixel-btn" onClick={handleClose}>
                        ♥ Done
                      </button>
                    </>
                  )}
                </div>
              </>
            )}
          </div>
        </PixelWindow>
      </div>
    </div>
  )
}
