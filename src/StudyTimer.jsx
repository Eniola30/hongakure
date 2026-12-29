import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  MIN_TRACKED_SESSION_SECONDS,
  TRACKER_UPDATED_EVENT,
  formatDurationClock,
  loadTrackerSessions,
  logStudySessionToTracker,
} from './trackerStorage.js'
import { formatTimestamp, useTimeFormat } from './timeFormat.js'

const TIMER_PREFS_KEY = 'pink-shelf-study-timer-prefs'
const TIMER_LIVE_KEY = 'pink-shelf-study-timer-live'

const POMODORO_PRESETS = [
  { label: '25 / 5', work: 25, breakMin: 5 },
  { label: '50 / 10', work: 50, breakMin: 10 },
  { label: '15 / 3', work: 15, breakMin: 3 },
]

function loadTimerPrefs() {
  try {
    const raw = localStorage.getItem(TIMER_PREFS_KEY)
    const parsed = raw ? JSON.parse(raw) : {}
    const mode = parsed?.mode === 'pomodoro' ? 'pomodoro' : 'stopwatch'
    const workMinutes = clampMinutes(parsed?.workMinutes, 25, 1, 180)
    const breakMinutes = clampMinutes(parsed?.breakMinutes, 5, 1, 60)
    return { mode, workMinutes, breakMinutes }
  } catch {
    return { mode: 'stopwatch', workMinutes: 25, breakMinutes: 5 }
  }
}

function saveTimerPrefs(prefs) {
  try {
    localStorage.setItem(TIMER_PREFS_KEY, JSON.stringify(prefs))
  } catch {
    /* Ignore storage restrictions. */
  }
}

function clampMinutes(value, fallback, min, max) {
  const n = Math.round(Number(value))
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, n))
}

function loadLiveState() {
  try {
    const raw = sessionStorage.getItem(TIMER_LIVE_KEY)
    const parsed = raw ? JSON.parse(raw) : null
    if (parsed && typeof parsed === 'object') {
      return {
        phase: parsed.phase === 'break' ? 'break' : 'work',
        running: Boolean(parsed.running),
        accumulatedMs: Math.max(0, Number(parsed.accumulatedMs) || 0),
        startedAtMs: typeof parsed.startedAtMs === 'number' ? parsed.startedAtMs : null,
        selectedSubject: typeof parsed.selectedSubject === 'string' ? parsed.selectedSubject : '',
        customSubject: typeof parsed.customSubject === 'string' ? parsed.customSubject : '',
        selectedTaskId: typeof parsed.selectedTaskId === 'string' ? parsed.selectedTaskId : '',
      }
    }
  } catch {
    /* Fall back to fresh timer state. */
  }
  return {
    phase: 'work',
    running: false,
    accumulatedMs: 0,
    startedAtMs: null,
    selectedSubject: '',
    customSubject: '',
    selectedTaskId: '',
  }
}

function saveLiveState(state) {
  try {
    sessionStorage.setItem(TIMER_LIVE_KEY, JSON.stringify(state))
  } catch {
    /* Ignore storage restrictions. */
  }
}

function playGentleChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const notes = [523.25, 659.25, 783.99]
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.value = freq
      const start = ctx.currentTime + idx * 0.14
      gain.gain.setValueAtTime(0.001, start)
      gain.gain.exponentialRampToValueAtTime(0.08, start + 0.03)
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.28)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(start)
      osc.stop(start + 0.3)
    })
  } catch {
    /* Audio playback is optional. */
  }
}

function formatSessionTime(isoStr, timeFormat) {
  return formatTimestamp(isoStr, timeFormat, {
    todayPrefix: true,
    separator: ' · ',
  })
}

export function StudyTimer({ subjects = [], tasks = [] }) {
  const timeFormat = useTimeFormat()
  const [prefs, setPrefs] = useState(loadTimerPrefs)
  const initialLive = useRef(loadLiveState())

  const [phase, setPhase] = useState(initialLive.current.phase)
  const [running, setRunning] = useState(initialLive.current.running)
  const [accumulatedMs, setAccumulatedMs] = useState(initialLive.current.accumulatedMs)
  const [startedAtMs, setStartedAtMs] = useState(initialLive.current.startedAtMs)
  const [nowMs, setNowMs] = useState(() => Date.now())

  const [selectedSubject, setSelectedSubject] = useState(initialLive.current.selectedSubject)
  const [customSubject, setCustomSubject] = useState(initialLive.current.customSubject)
  const [selectedTaskId, setSelectedTaskId] = useState(initialLive.current.selectedTaskId)

  const [workDraft, setWorkDraft] = useState(String(prefs.workMinutes))
  const [breakDraft, setBreakDraft] = useState(String(prefs.breakMinutes))
  const [notice, setNotice] = useState(null)
  const [recentSessions, setRecentSessions] = useState(() =>
    loadTrackerSessions().filter((s) => s.type === 'study').slice(0, 8),
  )

  const completionHandledRef = useRef(false)

  const activeTasks = useMemo(() => tasks.filter((t) => !t.done), [tasks])
  const completedTasks = useMemo(() => tasks.filter((t) => t.done), [tasks])
  const selectedTask = useMemo(
    () => tasks.find((t) => t.id === selectedTaskId) ?? null,
    [tasks, selectedTaskId],
  )

  const effectiveSubject =
    selectedSubject === '__custom__' ? customSubject.trim() : selectedSubject.trim()

  const targetSeconds =
    prefs.mode === 'pomodoro'
      ? (phase === 'work' ? prefs.workMinutes : prefs.breakMinutes) * 60
      : 0

  const elapsedMs =
    running && startedAtMs !== null
      ? accumulatedMs + Math.max(0, nowMs - startedAtMs)
      : accumulatedMs
  const elapsedSeconds = Math.floor(elapsedMs / 1000)

  const displaySeconds =
    prefs.mode === 'pomodoro'
      ? Math.max(0, targetSeconds - elapsedSeconds)
      : elapsedSeconds

  const progressPercent =
    prefs.mode === 'pomodoro' && targetSeconds > 0
      ? Math.min(100, Math.round((elapsedSeconds / targetSeconds) * 100))
      : 0

  useEffect(() => {
    saveTimerPrefs(prefs)
  }, [prefs])

  useEffect(() => {
    saveLiveState({
      phase,
      running,
      accumulatedMs,
      startedAtMs,
      selectedSubject,
      customSubject,
      selectedTaskId,
    })
  }, [phase, running, accumulatedMs, startedAtMs, selectedSubject, customSubject, selectedTaskId])

  useEffect(() => {
    const refreshSessions = () => {
      setRecentSessions(loadTrackerSessions().filter((s) => s.type === 'study').slice(0, 8))
    }
    window.addEventListener(TRACKER_UPDATED_EVENT, refreshSessions)
    return () => window.removeEventListener(TRACKER_UPDATED_EVENT, refreshSessions)
  }, [])

  const refreshRecentList = useCallback(() => {
    setRecentSessions(loadTrackerSessions().filter((s) => s.type === 'study').slice(0, 8))
  }, [])

  const finishPomodoroCountdown = useCallback(() => {
    if (completionHandledRef.current) return
    completionHandledRef.current = true

    setRunning(false)
    setAccumulatedMs(0)
    setStartedAtMs(null)
    playGentleChime()

    if (phase === 'work') {
      const workSecs = prefs.workMinutes * 60
      const res = logStudySessionToTracker({
        durationSeconds: workSecs,
        subject: effectiveSubject,
        taskTitle: selectedTask?.title || '',
        mode: 'pomodoro',
      })
      refreshRecentList()
      if (res.logged) {
        const label = res.session.subject || 'Studying'
        setNotice({
          tone: 'ok',
          text: `Work session finished! Logged ${res.session.durationMinutes}m (${formatDurationClock(workSecs)}) of ${label} to Tracker. Ready for your ${prefs.breakMinutes}m break.`,
        })
      }
      setPhase('break')
    } else {
      setNotice({
        tone: 'info',
        text: `Break finished! Ready for your next ${prefs.workMinutes}m study session.`,
      })
      setPhase('work')
    }
  }, [
    phase,
    prefs.workMinutes,
    prefs.breakMinutes,
    effectiveSubject,
    selectedTask,
    refreshRecentList,
  ])

  useEffect(() => {
    if (!running) {
      completionHandledRef.current = false
      return undefined
    }
    const tick = () => {
      const current = Date.now()
      setNowMs(current)
      if (prefs.mode === 'pomodoro' && startedAtMs !== null) {
        const totalSecs = Math.floor((accumulatedMs + Math.max(0, current - startedAtMs)) / 1000)
        if (totalSecs >= targetSeconds) {
          finishPomodoroCountdown()
        }
      }
    }
    tick()
    const id = setInterval(tick, 250)
    return () => clearInterval(id)
  }, [running, prefs.mode, startedAtMs, accumulatedMs, targetSeconds, finishPomodoroCountdown])

  function handleModeChange(nextMode) {
    if (nextMode === prefs.mode) return
    setRunning(false)
    setAccumulatedMs(0)
    setStartedAtMs(null)
    setPhase('work')
    setNotice(null)
    setPrefs((prev) => ({ ...prev, mode: nextMode }))
  }

  function handlePhaseSwitch(nextPhase) {
    if (nextPhase === phase) return
    setRunning(false)
    setAccumulatedMs(0)
    setStartedAtMs(null)
    setPhase(nextPhase)
    setNotice(null)
  }

  function applyWorkMinutes(rawVal) {
    const clamped = clampMinutes(rawVal, prefs.workMinutes, 1, 180)
    setWorkDraft(String(clamped))
    setPrefs((prev) => ({ ...prev, workMinutes: clamped }))
    if (prefs.mode === 'pomodoro' && phase === 'work' && !running) {
      setAccumulatedMs(0)
      setStartedAtMs(null)
    }
  }

  function applyBreakMinutes(rawVal) {
    const clamped = clampMinutes(rawVal, prefs.breakMinutes, 1, 60)
    setBreakDraft(String(clamped))
    setPrefs((prev) => ({ ...prev, breakMinutes: clamped }))
    if (prefs.mode === 'pomodoro' && phase === 'break' && !running) {
      setAccumulatedMs(0)
      setStartedAtMs(null)
    }
  }

  function applyPreset(preset) {
    setRunning(false)
    setAccumulatedMs(0)
    setStartedAtMs(null)
    setWorkDraft(String(preset.work))
    setBreakDraft(String(preset.breakMin))
    setPrefs((prev) => ({
      ...prev,
      mode: 'pomodoro',
      workMinutes: preset.work,
      breakMinutes: preset.breakMin,
    }))
    setPhase('work')
    setNotice(null)
  }

  function handleStart() {
    if (running) return
    completionHandledRef.current = false
    const now = Date.now()
    setNowMs(now)
    setStartedAtMs(now)
    setRunning(true)
    setNotice(null)
  }

  function handlePause() {
    if (!running) return
    const now = Date.now()
    const total = accumulatedMs + (startedAtMs !== null ? Math.max(0, now - startedAtMs) : 0)
    setAccumulatedMs(total)
    setStartedAtMs(null)
    setNowMs(now)
    setRunning(false)
  }

  function handleReset() {
    setRunning(false)
    setAccumulatedMs(0)
    setStartedAtMs(null)
    setNotice(null)
  }

  function handleSaveSession() {
    if (prefs.mode === 'pomodoro' && phase === 'break') {
      setNotice({
        tone: 'info',
        text: 'Break timers are for resting and are not logged as study time.',
      })
      return
    }

    const now = Date.now()
    const finalMs =
      running && startedAtMs !== null
        ? accumulatedMs + Math.max(0, now - startedAtMs)
        : accumulatedMs
    const finalSeconds = Math.floor(finalMs / 1000)

    if (finalSeconds < MIN_TRACKED_SESSION_SECONDS) {
      setRunning(false)
      setAccumulatedMs(0)
      setStartedAtMs(null)
      setNotice({
        tone: 'warn',
        text: `Session ignored (${finalSeconds}s) — study sessions under ${MIN_TRACKED_SESSION_SECONDS} seconds aren't logged to Tracker.`,
      })
      return
    }

    const res = logStudySessionToTracker({
      durationSeconds: finalSeconds,
      subject: effectiveSubject,
      taskTitle: selectedTask?.title || '',
      mode: prefs.mode,
      endedAt: new Date(now),
    })

    setRunning(false)
    setAccumulatedMs(0)
    setStartedAtMs(null)
    refreshRecentList()

    if (res.logged) {
      const label = res.session.subject || 'Studying'
      setNotice({
        tone: 'ok',
        text: `Saved ${res.session.durationMinutes}m (${formatDurationClock(finalSeconds)}) of ${label} to Tracker ✓`,
      })
    }
  }

  function handleTaskSelect(nextTaskId) {
    setSelectedTaskId(nextTaskId)
    const found = tasks.find((t) => t.id === nextTaskId)
    if (found?.subject?.trim()) {
      const trimmed = found.subject.trim()
      if (subjects.includes(trimmed)) {
        setSelectedSubject(trimmed)
      } else {
        setSelectedSubject('__custom__')
        setCustomSubject(trimmed)
      }
    }
  }

  const isBreakPhase = prefs.mode === 'pomodoro' && phase === 'break'
  const canSave = !isBreakPhase && elapsedSeconds > 0
  const hasElapsed = elapsedMs > 0

  return (
    <div className="study-split-layout">
      <section className="study-day-panel study-timer-panel" aria-label="Study Timer">
        <div className="study-panel-header">
          <div className="study-day-heading">
            <h3>Study Timer</h3>
            <span className="tag shelf-count-tag">
              {prefs.mode === 'stopwatch'
                ? 'Stopwatch'
                : phase === 'work'
                  ? 'Pomodoro · Work'
                  : 'Pomodoro · Break'}
            </span>
          </div>

          <div className="btn-segment" role="group" aria-label="Timer mode">
            <button
              type="button"
              className="pixel-btn"
              aria-pressed={prefs.mode === 'stopwatch'}
              onClick={() => handleModeChange('stopwatch')}
            >
              Stopwatch
            </button>
            <button
              type="button"
              className="pixel-btn"
              aria-pressed={prefs.mode === 'pomodoro'}
              onClick={() => handleModeChange('pomodoro')}
            >
              Pomodoro
            </button>
          </div>
        </div>

        {prefs.mode === 'pomodoro' && (
          <div className="study-pomo-settings">
            <div className="study-pomo-phase-row">
              <div className="btn-segment" role="group" aria-label="Pomodoro phase">
                <button
                  type="button"
                  className="pixel-btn"
                  aria-pressed={phase === 'work'}
                  onClick={() => handlePhaseSwitch('work')}
                >
                  Work ({prefs.workMinutes}m)
                </button>
                <button
                  type="button"
                  className="pixel-btn"
                  aria-pressed={phase === 'break'}
                  onClick={() => handlePhaseSwitch('break')}
                >
                  Break ({prefs.breakMinutes}m)
                </button>
              </div>

              <div className="study-pomo-presets" aria-label="Quick presets">
                {POMODORO_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    className="pixel-btn mini-btn"
                    aria-pressed={
                      prefs.workMinutes === preset.work &&
                      prefs.breakMinutes === preset.breakMin
                    }
                    onClick={() => applyPreset(preset)}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="study-form-two-col">
              <label className="book-edit-field">
                <span className="muted">Work minutes</span>
                <input
                  type="number"
                  className="pixel-input"
                  min="1"
                  max="180"
                  disabled={running}
                  value={workDraft}
                  onChange={(event) => {
                    const val = event.target.value
                    setWorkDraft(val)
                    const parsed = Math.round(Number(val))
                    if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 180) {
                      setPrefs((prev) => ({ ...prev, workMinutes: parsed }))
                      if (prefs.mode === 'pomodoro' && phase === 'work' && !running) {
                        setAccumulatedMs(0)
                        setStartedAtMs(null)
                      }
                    }
                  }}
                  onBlur={() => applyWorkMinutes(workDraft)}
                />
              </label>
              <label className="book-edit-field">
                <span className="muted">Break minutes</span>
                <input
                  type="number"
                  className="pixel-input"
                  min="1"
                  max="60"
                  disabled={running}
                  value={breakDraft}
                  onChange={(event) => {
                    const val = event.target.value
                    setBreakDraft(val)
                    const parsed = Math.round(Number(val))
                    if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 60) {
                      setPrefs((prev) => ({ ...prev, breakMinutes: parsed }))
                      if (prefs.mode === 'pomodoro' && phase === 'break' && !running) {
                        setAccumulatedMs(0)
                        setStartedAtMs(null)
                      }
                    }
                  }}
                  onBlur={() => applyBreakMinutes(breakDraft)}
                />
              </label>
            </div>
          </div>
        )}

        <div className={`study-timer-display${running ? ' is-running' : ''}${isBreakPhase ? ' is-break' : ''}`}>
          <span className="study-timer-eyebrow muted">
            {isBreakPhase
              ? 'Take a breather'
              : effectiveSubject
                ? `Studying · ${effectiveSubject}`
                : 'General Studying'}
          </span>
          <strong className="study-timer-clock" role="timer" aria-live="off">
            {formatDurationClock(displaySeconds)}
          </strong>
          {selectedTask && !isBreakPhase && (
            <span className="muted study-timer-task-pill">Task: {selectedTask.title}</span>
          )}
          {prefs.mode === 'pomodoro' && (
            <div className="goal-track study-timer-track">
              <div className="goal-fill" style={{ width: `${progressPercent}%` }} />
            </div>
          )}
          <span className="muted study-timer-hint">
            {isBreakPhase
              ? 'Break time is not logged to study stats.'
              : elapsedSeconds === 0
                ? `Sessions ${MIN_TRACKED_SESSION_SECONDS}s or longer log directly to Tracker.`
                : elapsedSeconds < MIN_TRACKED_SESSION_SECONDS
                  ? `Under ${MIN_TRACKED_SESSION_SECONDS}s — keep going for ${MIN_TRACKED_SESSION_SECONDS - elapsedSeconds}s more to log.`
                  : `Elapsed: ${formatDurationClock(elapsedSeconds)} · Ready to save to Tracker.`}
          </span>
        </div>

        <div className="study-timer-controls">
          <button
            type="button"
            className="pixel-btn"
            disabled={running}
            onClick={handleStart}
          >
            ▶ Start
          </button>
          <button
            type="button"
            className="pixel-btn"
            disabled={!running}
            onClick={handlePause}
          >
            ❚❚ Pause
          </button>
          <button
            type="button"
            className="pixel-btn"
            disabled={!running && !hasElapsed}
            onClick={handleReset}
          >
            ↺ Reset
          </button>
          <button
            type="button"
            className="pixel-btn"
            disabled={!canSave}
            onClick={handleSaveSession}
          >
            ♥ Save Session
          </button>
        </div>

        {notice && (
          <p className={`study-timer-notice is-${notice.tone}`} role="status">
            {notice.text}
          </p>
        )}

        <div className="study-timer-selectors">
          <div className="study-form-two-col">
            <label className="book-edit-field">
              <span className="muted">Subject (optional)</span>
              <select
                className="pixel-select"
                value={selectedSubject}
                onChange={(event) => setSelectedSubject(event.target.value)}
              >
                <option value="">General Studying</option>
                {subjects.map((subj) => (
                  <option key={subj} value={subj}>
                    {subj}
                  </option>
                ))}
                <option value="__custom__">Custom subject…</option>
              </select>
            </label>

            <label className="book-edit-field">
              <span className="muted">Checklist Task (optional)</span>
              <select
                className="pixel-select"
                value={selectedTaskId}
                onChange={(event) => handleTaskSelect(event.target.value)}
              >
                <option value="">None</option>
                {activeTasks.length > 0 && (
                  <optgroup label="Active Tasks">
                    {activeTasks.map((task) => (
                      <option key={task.id} value={task.id}>
                        {task.title}
                        {task.subject ? ` (${task.subject})` : ''}
                      </option>
                    ))}
                  </optgroup>
                )}
                {completedTasks.length > 0 && (
                  <optgroup label="Completed Tasks">
                    {completedTasks.map((task) => (
                      <option key={task.id} value={task.id}>
                        ✓ {task.title}
                        {task.subject ? ` (${task.subject})` : ''}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </label>
          </div>

          {selectedSubject === '__custom__' && (
            <label className="book-edit-field">
              <span className="muted">Custom subject name</span>
              <input
                type="text"
                className="pixel-input"
                placeholder="e.g. Organic Chemistry"
                value={customSubject}
                onChange={(event) => setCustomSubject(event.target.value)}
              />
            </label>
          )}
        </div>
      </section>

      <section className="study-day-panel" aria-label="Recent Study Sessions">
        <div className="study-panel-header">
          <div className="study-day-heading">
            <h3>Logged Study Sessions</h3>
            <span className="tag shelf-count-tag">{recentSessions.length}</span>
          </div>
          <span className="muted study-note-time">Linked to Tracker</span>
        </div>

        {recentSessions.length === 0 ? (
          <p className="muted study-empty">
            No study timer sessions logged yet. Start the Stopwatch or Pomodoro timer and save a
            session (10s+) to see it logged here and in the Tracker tab.
          </p>
        ) : (
          <div className="study-exam-list">
            {recentSessions.map((sess) => (
              <article key={sess.id} className="study-exam-card">
                <div className="study-exam-badges">
                  <div className="study-task-tags" style={{ marginTop: 0 }}>
                    <span className="tag study-subject-tag">Study</span>
                    <span className="tag study-countdown is-upcoming">{sess.subject}</span>
                  </div>
                  <strong className="study-session-dur">
                    {sess.durationMinutes}m ({formatDurationClock(sess.durationSeconds)})
                  </strong>
                </div>
                {sess.taskTitle && (
                  <p className="study-exam-notes">Task: {sess.taskTitle}</p>
                )}
                <p className="muted study-note-time">
                  {sess.mode === 'pomodoro' ? 'Pomodoro' : 'Stopwatch'} ·{' '}
                  {formatSessionTime(sess.timestamp, timeFormat)}
                </p>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
