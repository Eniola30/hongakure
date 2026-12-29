import { useMemo, useState } from 'react'
import { mapMalStatusToHongakure, previewMalImport } from './malImport.js'
import { PixelWindow } from './PixelWindow.jsx'

export function MalImportModal({
  parsedExport,
  lists,
  defaultExistingListId = '',
  onConfirm,
  onPickDifferentFile,
  onClose,
}) {
  const hasExistingLists = Array.isArray(lists) && lists.length > 0
  const initialExistingId =
    hasExistingLists && lists.some((list) => list.id === defaultExistingListId)
      ? defaultExistingListId
      : (lists[0]?.id ?? '')

  const [targetMode, setTargetMode] = useState('new')
  const [newListName, setNewListName] = useState(parsedExport.defaultListName)
  const [existingListId, setExistingListId] = useState(initialExistingId)
  const [includedStatuses, setIncludedStatuses] = useState(() => [...parsedExport.statuses])
  const [duplicateMode, setDuplicateMode] = useState('skip')
  const [ratingMode, setRatingMode] = useState('five-star')

  const typeLabel = parsedExport.malType === 'anime' ? 'Anime' : 'Manga'
  const allChecked = includedStatuses.length === parsedExport.statuses.length

  const options = useMemo(
    () => ({
      targetMode,
      newListName,
      existingListId,
      includedStatuses,
      duplicateMode,
      ratingMode,
    }),
    [targetMode, newListName, existingListId, includedStatuses, duplicateMode, ratingMode],
  )

  const preview = useMemo(
    () => previewMalImport(lists, parsedExport, options),
    [lists, parsedExport, options],
  )

  const statusPreviewListNames = useMemo(() => {
    if (targetMode !== 'by-status') return []
    const prefix = newListName.trim() || parsedExport.defaultListName
    const includedSet = new Set(includedStatuses)
    return parsedExport.statuses
      .filter((st) => includedSet.has(st) && (parsedExport.statusCounts[st] || 0) > 0)
      .map((st) => `${prefix} — ${st}`)
  }, [targetMode, newListName, parsedExport, includedStatuses])

  function toggleStatus(status) {
    setIncludedStatuses((prev) =>
      prev.includes(status) ? prev.filter((item) => item !== status) : [...prev, status],
    )
  }

  function handleSubmit(event) {
    event.preventDefault()
    if (preview.selectedCount === 0) return
    onConfirm(options)
  }

  const actionableCount = preview.added + preview.updated
  const submitLabel =
    preview.selectedCount === 0
      ? 'Select at least 1 status'
      : actionableCount === 0
        ? 'Nothing new to import'
        : preview.updated > 0 && preview.added === 0
          ? `♥ Update ${preview.updated} ${preview.updated === 1 ? 'Title' : 'Titles'}`
          : `♥ Import ${actionableCount} ${actionableCount === 1 ? 'Title' : 'Titles'}`

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-slot edit-dialog-slot mal-modal-slot"
        role="dialog"
        aria-modal="true"
        aria-labelledby="mal-import-title"
        onClick={(event) => event.stopPropagation()}
      >
        <PixelWindow title="import_mal.dlg" onClose={onClose}>
          <form className="shelf-dialog-form mal-import-form" onSubmit={handleSubmit}>
            <div className="mal-modal-head">
              <div>
                <h2 id="mal-import-title">Import from MyAnimeList</h2>
                <p className="muted">
                  Review your export and choose how to save it into Hongakure.
                </p>
              </div>
              {onPickDifferentFile && (
                <button
                  type="button"
                  className="pixel-btn mini-btn"
                  onClick={onPickDifferentFile}
                >
                  Change File
                </button>
              )}
            </div>

            <div className="mal-summary-box">
              <div className="mal-summary-top">
                <div className="mal-summary-badges">
                  <span className="tag">MAL {typeLabel}</span>
                  <span className="tag">
                    {parsedExport.totalCount}{' '}
                    {parsedExport.totalCount === 1 ? 'title' : 'titles'} found
                  </span>
                  {parsedExport.username && (
                    <span className="muted mal-summary-user">
                      Account: <strong>{parsedExport.username}</strong>
                    </span>
                  )}
                </div>
                {parsedExport.fileName && (
                  <span className="muted mal-summary-file" title={parsedExport.fileName}>
                    {parsedExport.fileName}
                  </span>
                )}
              </div>
            </div>

            <fieldset className="mal-section">
              <div className="mal-section-head">
                <legend className="mal-section-title">1. Include MAL Statuses</legend>
                <div className="mal-section-links">
                  <button
                    type="button"
                    className="pixel-btn mini-btn"
                    disabled={allChecked}
                    onClick={() => setIncludedStatuses([...parsedExport.statuses])}
                  >
                    All
                  </button>
                  <button
                    type="button"
                    className="pixel-btn mini-btn"
                    disabled={includedStatuses.length === 0}
                    onClick={() => setIncludedStatuses([])}
                  >
                    None
                  </button>
                </div>
              </div>

              <div className="mal-status-grid">
                {parsedExport.statuses.map((malStatus) => {
                  const count = parsedExport.statusCounts[malStatus] || 0
                  const checked = includedStatuses.includes(malStatus)
                  const mapped = mapMalStatusToHongakure(malStatus, parsedExport.malType)
                  return (
                    <label
                      key={malStatus}
                      className={`mal-status-check${checked ? ' checked' : ''}${count === 0 ? ' is-empty' : ''}`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleStatus(malStatus)}
                      />
                      <span className="mal-status-copy">
                        <span className="mal-status-name">{malStatus}</span>
                        <span className="muted mal-status-map">→ {mapped}</span>
                      </span>
                      <span className="tag mal-status-count">{count}</span>
                    </label>
                  )
                })}
              </div>
            </fieldset>

            <fieldset className="mal-section">
              <legend className="mal-section-title">2. Target Reading List</legend>
              <div className="mal-choice-list" role="radiogroup" aria-label="Target reading list">
                <label className={`mal-choice-card${targetMode === 'new' ? ' active' : ''}`}>
                  <input
                    type="radio"
                    name="mal-target-mode"
                    value="new"
                    checked={targetMode === 'new'}
                    onChange={() => setTargetMode('new')}
                  />
                  <span className="mal-choice-copy">
                    <strong>Create a new Reading List</strong>
                    <span className="muted">Put all selected titles into one fresh list.</span>
                  </span>
                </label>

                <label
                  className={`mal-choice-card${targetMode === 'existing' ? ' active' : ''}${!hasExistingLists ? ' disabled' : ''}`}
                >
                  <input
                    type="radio"
                    name="mal-target-mode"
                    value="existing"
                    checked={targetMode === 'existing'}
                    disabled={!hasExistingLists}
                    onChange={() => setTargetMode('existing')}
                  />
                  <span className="mal-choice-copy">
                    <strong>Add to an existing Reading List</strong>
                    <span className="muted">
                      {hasExistingLists
                        ? 'Merge into a list you already created.'
                        : 'Create a reading list first to use this option.'}
                    </span>
                  </span>
                </label>

                <label className={`mal-choice-card${targetMode === 'by-status' ? ' active' : ''}`}>
                  <input
                    type="radio"
                    name="mal-target-mode"
                    value="by-status"
                    checked={targetMode === 'by-status'}
                    onChange={() => setTargetMode('by-status')}
                  />
                  <span className="mal-choice-copy">
                    <strong>Separate lists by MAL status</strong>
                    <span className="muted">
                      Auto-creates one list per selected status (e.g. “{parsedExport.defaultListName} — Completed”).
                    </span>
                  </span>
                </label>
              </div>

              {targetMode === 'new' && (
                <label className="field mal-sub-field">
                  <span>New List Name</span>
                  <input
                    type="text"
                    className="pixel-input"
                    value={newListName}
                    placeholder={parsedExport.defaultListName}
                    onChange={(event) => setNewListName(event.target.value)}
                  />
                </label>
              )}

              {targetMode === 'existing' && hasExistingLists && (
                <label className="field mal-sub-field">
                  <span>Choose Existing List</span>
                  <select
                    className="pixel-select"
                    value={existingListId}
                    onChange={(event) => setExistingListId(event.target.value)}
                  >
                    {lists.map((list) => (
                      <option key={list.id} value={list.id}>
                        {list.name} ({list.items.length})
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {targetMode === 'by-status' && (
                <div className="mal-sub-field">
                  <label className="field">
                    <span>List Name Prefix</span>
                    <input
                      type="text"
                      className="pixel-input"
                      value={newListName}
                      placeholder={parsedExport.defaultListName}
                      onChange={(event) => setNewListName(event.target.value)}
                    />
                  </label>
                  {statusPreviewListNames.length > 0 && (
                    <p className="muted mal-sub-hint">
                      Lists: {statusPreviewListNames.join(', ')}
                    </p>
                  )}
                </div>
              )}
            </fieldset>

            <div className="mal-options-two-col">
              <fieldset className="mal-section">
                <legend className="mal-section-title">3. Duplicate Handling</legend>
                <div className="mal-choice-list" role="radiogroup" aria-label="Duplicate handling">
                  <label className={`mal-choice-card${duplicateMode === 'skip' ? ' active' : ''}`}>
                    <input
                      type="radio"
                      name="mal-dup-mode"
                      value="skip"
                      checked={duplicateMode === 'skip'}
                      onChange={() => setDuplicateMode('skip')}
                    />
                    <span className="mal-choice-copy">
                      <strong>Skip duplicates</strong>
                      <span className="muted">Matched by MAL ID or title.</span>
                    </span>
                  </label>

                  <label className={`mal-choice-card${duplicateMode === 'update' ? ' active' : ''}`}>
                    <input
                      type="radio"
                      name="mal-dup-mode"
                      value="update"
                      checked={duplicateMode === 'update'}
                      onChange={() => setDuplicateMode('update')}
                    />
                    <span className="mal-choice-copy">
                      <strong>Update existing items</strong>
                      <span className="muted">Refreshes status, progress, score &amp; notes.</span>
                    </span>
                  </label>

                  <label className={`mal-choice-card${duplicateMode === 'import' ? ' active' : ''}`}>
                    <input
                      type="radio"
                      name="mal-dup-mode"
                      value="import"
                      checked={duplicateMode === 'import'}
                      onChange={() => setDuplicateMode('import')}
                    />
                    <span className="mal-choice-copy">
                      <strong>Import anyway</strong>
                      <span className="muted">Adds every title as a new entry.</span>
                    </span>
                  </label>
                </div>
              </fieldset>

              <fieldset className="mal-section">
                <legend className="mal-section-title">4. Rating Scale</legend>
                <div className="mal-choice-list" role="radiogroup" aria-label="Rating scale">
                  <label className={`mal-choice-card${ratingMode === 'five-star' ? ' active' : ''}`}>
                    <input
                      type="radio"
                      name="mal-rating-mode"
                      value="five-star"
                      checked={ratingMode === 'five-star'}
                      onChange={() => setRatingMode('five-star')}
                    />
                    <span className="mal-choice-copy">
                      <strong>Convert to 1–5 ★ (MAL ÷ 2)</strong>
                      <span className="muted">
                        Matches Hongakure&apos;s 5-star scale (e.g. 9 → ★ 4.5). Score 0 stays unrated.
                      </span>
                    </span>
                  </label>

                  <label className={`mal-choice-card${ratingMode === 'ten-point' ? ' active' : ''}`}>
                    <input
                      type="radio"
                      name="mal-rating-mode"
                      value="ten-point"
                      checked={ratingMode === 'ten-point'}
                      onChange={() => setRatingMode('ten-point')}
                    />
                    <span className="mal-choice-copy">
                      <strong>Keep MAL 1–10 scale</strong>
                      <span className="muted">
                        Keeps original MAL scores (e.g. 9 → ★ 9). Score 0 stays unrated.
                      </span>
                    </span>
                  </label>
                </div>
              </fieldset>
            </div>

            <div className="mal-preview-footer" aria-live="polite">
              <strong>Ready to save:</strong>{' '}
              <span>
                {preview.added} new
                {preview.updated > 0 ? ` · ${preview.updated} updated` : ''}
                {preview.skipped > 0 ? ` · ${preview.skipped} skipped` : ''}
              </span>
            </div>

            <div className="modal-actions">
              <button
                type="submit"
                className="pixel-btn"
                disabled={preview.selectedCount === 0 || actionableCount === 0}
              >
                {submitLabel}
              </button>
              <button type="button" className="pixel-btn" onClick={onClose}>
                Cancel
              </button>
            </div>
          </form>
        </PixelWindow>
      </div>
    </div>
  )
}
