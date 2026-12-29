import { memo, startTransition, useEffect, useMemo, useState, type CSSProperties } from 'react'
import type { Session } from '../data/normalizeSchedule'
import type { ViewMode, TimezoneMode } from '../hooks/useViewParams'
import { formatDayLabel, getDayKeyInTimeZone } from '../utils/date'
import { createTimeFormatter, formatAge } from '../utils/relativeTime'
import { MILLISECONDS_PER_HOUR } from '../utils/constants'
import { isCongressRunning, isSessionCurrent, isSessionPast, countPastSessions } from '../utils/congressState'
import SessionRow from './SessionRow'
import type { ScheduleImportIssue } from '../data/formats/types'

// Group offscreen rows so the browser can skip their layout and paint together.
const BATCH_SIZE = 30
const INITIAL_ROWS = 2 * BATCH_SIZE

function groupByDay(sessions: Session[], timeZone?: string): Array<{ dayKey: string; sessions: Session[] }> {
  const map = new Map<string, Session[]>()
  for (const s of sessions) {
    const dayKey = getDayKeyInTimeZone(s.start, timeZone)
    const arr = map.get(dayKey) ?? []
    arr.push(s)
    map.set(dayKey, arr)
  }
  const out = Array.from(map.entries()).map(([dayKey, sess]) => ({
    dayKey,
    sessions: sess.sort((a, b) => a.start.getTime() - b.start.getTime()),
  }))
  out.sort((a, b) => (a.sessions[0]?.start.getTime() ?? 0) - (b.sessions[0]?.start.getTime() ?? 0))
  return out
}

function SessionList(props: {
  sessions: Session[]
  fetchedAt?: string
  onSelect: (s: Session) => void

  viewMode: ViewMode
  showTimeRange: boolean
  showDuration: boolean
  timezoneMode: TimezoneMode
  scheduleTimeZoneName?: string
  importIssues?: ScheduleImportIssue[]

  likedIds: Set<string>
  onToggleLike: (id: string) => void

  allSessions: Session[]
  showPastSessions: boolean
  onTogglePastSessions: () => void
}) {
  // Keep the live indicators ticking even when the list props haven't changed.
  const [, setTick] = useState(0)
  useEffect(() => {
    const interval = window.setInterval(() => setTick(tick => tick + 1), 30_000)
    return () => window.clearInterval(interval)
  }, [])

  const congressRunning = isCongressRunning(props.allSessions)
  const shouldHidePastSessions = congressRunning && !props.showPastSessions
  const pastSessionCount = congressRunning ? countPastSessions(props.sessions) : 0
  const activeTimeZone = props.timezoneMode === 'schedule' ? props.scheduleTimeZoneName : undefined
  const grouped = useMemo(() => groupByDay(props.sessions, activeTimeZone), [props.sessions, activeTimeZone])
  const formatter = useMemo(() => createTimeFormatter(activeTimeZone), [activeTimeZone])
  const timeSamples = useMemo(() => {
    const times = [formatter.format(0)]
    if (formatter.resolvedOptions().hour12) times.push(formatter.format(12 * MILLISECONDS_PER_HOUR))
    return times
  }, [formatter])
  const compact = props.viewMode === 'table'
  const age = props.fetchedAt ? formatAge(props.fetchedAt) : null
  const deviceTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'unknown'
  const tzLabel =
    props.timezoneMode === 'device'
      ? `Local timezone: ${deviceTimeZone}`
      : props.scheduleTimeZoneName
        ? `Schedule timezone: ${props.scheduleTimeZoneName}`
        : `Local timezone: ${deviceTimeZone} (schedule timezone unavailable)`

  // Find the first active (non-past) day group for "Show past sessions" button
  let firstActiveDayKey: string | null = null
  for (const g of grouped) {
    if (!g.sessions.every(s => isSessionPast(s))) {
      firstActiveDayKey = g.dayKey
      break
    }
  }
  // If all days are past, use the last day as the location for the button
  if (!firstActiveDayKey && grouped.length > 0) {
    firstActiveDayKey = grouped[grouped.length - 1].dayKey
  }

  // First day header is always the first group (for "Hide past sessions" button)
  const firstDayKey = grouped.length > 0 ? grouped[0].dayKey : null
  const metadataDayKey = !congressRunning || props.showPastSessions
    ? firstDayKey
    : firstActiveDayKey

  // Keep the first viewport responsive when a filter reveals hundreds of rows.
  const count = props.sessions.length - (shouldHidePastSessions ? pastSessionCount : 0)
  const [capacity, setCapacity] = useState(INITIAL_ROWS)
  useEffect(() => {
    const target = Math.max(INITIAL_ROWS, count)
    if (capacity === target) return
    startTransition(() => setCapacity(Math.min(target, capacity + 4 * BATCH_SIZE)))
  }, [capacity, count])

  function togglePastSessions() {
    setCapacity(INITIAL_ROWS)
    props.onTogglePastSessions()
  }

  let rowsLeft = capacity
  return (
    <div className="sessionList" data-view={props.viewMode}>
      {grouped.length === 0 ? (
        <div style={{ padding: 14 }} className="muted">No sessions match your filters.</div>
      ) : null}

      {grouped.map(g => {
        if (!rowsLeft) return null
        const visible = shouldHidePastSessions ? g.sessions.filter(s => !isSessionPast(s)) : g.sessions
        if (!visible.length && g.dayKey !== metadataDayKey) return null
        const limit = Math.min(rowsLeft, visible.length)
        rowsLeft -= limit
        const batches = []
        for (let i = 0; i < limit; i += BATCH_SIZE) {
          batches.push(visible.slice(i, Math.min(i + BATCH_SIZE, limit)))
        }
        const hasEndTimes = compact && visible.some(s => typeof s.durationMinutes === 'number')
        const timeSizer = compact && batches.length > 1 && (
          <div className="sessionTime timeSizer" aria-hidden="true">
            {congressRunning && <div className="liveIndicatorColumn" />}
            <div className="time">
              {timeSamples.map(time => (
                <div key={time}>{time}{hasEndTimes && <span className="timeRangeEnd">–{time}</span>}</div>
              ))}
            </div>
          </div>
        )

        return (
          <div key={g.dayKey} className="daySection">
            <div className="dayHeader">
              <div className="dayHeaderTitle">{formatDayLabel(g.dayKey)} &ndash; {g.sessions.length} sessions</div>
            </div>

            {/* After the event, metadata returns to the first day. During the
                event it follows the first visible active day. */}
            {g.dayKey === metadataDayKey && (
              <>
                <div className="muted" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', padding: '8px 14px' }}>
                  {age ? <span>Last download: <span className="mono">{age}</span></span> : null}
                  <span className="mono">{tzLabel}</span>
                </div>
                {props.importIssues?.length ? (
                  <details className="importIssues">
                    <summary>
                      Import details ({props.importIssues.length} {props.importIssues.length === 1 ? 'warning' : 'warnings'})
                    </summary>
                    <p className="muted">These source entries could not be imported completely.</p>
                    <ul>
                      {props.importIssues.map((issue, index) => (
                        <li key={`${issue.code}-${index}`}>
                          {issue.sessionTitle ? <strong>{issue.sessionTitle}: </strong> : null}
                          {issue.message}
                          {issue.rawValue ? <span className="mono"> Source value: {issue.rawValue}</span> : null}
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : null}
                {pastSessionCount > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'center', padding: '8px 14px 14px' }}>
                    <button className="btn" onClick={togglePastSessions}>
                      {props.showPastSessions ? 'Hide' : 'Show'} past sessions ({pastSessionCount})
                    </button>
                  </div>
                )}
              </>
            )}

            {batches.map(batch => (
              <div
                key={batch[0].id}
                className="sessionBatch"
                style={{ '--rows': batch.length } as CSSProperties}
              >
                {timeSizer}
                {batch.map(s => (
                  <SessionRow
                    key={s.id}
                    session={s}
                    formatter={formatter}
                    compact={compact}
                    showTimeRange={props.showTimeRange}
                    showDuration={props.showDuration}
                    congressRunning={congressRunning}
                    isCurrent={isSessionCurrent(s)}
                    isPast={isSessionPast(s)}
                    liked={props.likedIds.has(s.id)}
                    onSelect={props.onSelect}
                    onToggleLike={props.onToggleLike}
                  />
                ))}
              </div>
            ))}
          </div>
        )
      })}
    </div>
  )
}

export default memo(SessionList)
