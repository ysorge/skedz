import { lazy, Suspense } from 'react'
import type { Session } from '../data/normalizeSchedule'
import type { TimezoneMode } from '../hooks/useViewParams'
import { createTimeFormatter, formatRange } from '../utils/relativeTime'
import { ErrorBoundary } from './ErrorBoundary'
import HeartIcon from './HeartIcon'
import Modal from './Modal'

// Keep the dialog controls and schedule metadata available while Markdown loads.
const SessionText = lazy(() => import('./SessionText'))

export default function SessionModal(props: {
  session: Session
  onClose: () => void
  liked: boolean
  onToggleLike: () => void
  timezoneMode: TimezoneMode
  scheduleTimeZoneName?: string
}) {
  const s = props.session
  const tz =
    props.timezoneMode === 'device'
      ? `Local timezone: ${Intl.DateTimeFormat().resolvedOptions().timeZone || 'unknown'}`
      : props.scheduleTimeZoneName
        ? `Schedule timezone: ${props.scheduleTimeZoneName}`
        : `Local timezone: ${Intl.DateTimeFormat().resolvedOptions().timeZone || 'unknown'} (schedule timezone unavailable)`

  const zone = props.timezoneMode === 'schedule' ? props.scheduleTimeZoneName : undefined
  const { from, to } = formatRange(s.start, s.durationMinutes, createTimeFormatter(zone))

  return (
    <Modal
      title={s.title}
      size="detail"
      onClose={props.onClose}
      actions={
        <button
          type="button"
          className="iconBtn"
          onClick={props.onToggleLike}
          aria-label="Favorite"
          aria-pressed={props.liked}
          title={props.liked ? 'Remove from favorites' : 'Add to favorites'}
        >
          <HeartIcon filled={props.liked} />
        </button>
      }
    >
      <div className="modalContent stack">
        <div className="muted">
          {to ? `${from} – ${to}` : from}
          {typeof s.durationMinutes === 'number' && ` · ${s.durationMinutes}m`}
          {s.room && ` · ${s.room}`}
          {' · '}{tz}
        </div>
        <div className="sessionMeta">
          {s.track ? <span className="pill">{s.track}</span> : null}
          {s.type ? <span className="pill">{s.type}</span> : null}
          {s.language ? <span className="pill">{s.language}</span> : null}
        </div>

        {s.speakers?.length ? (
          <div>
            <h3>Speakers</h3>
            <div>{s.speakers.join(', ')}</div>
          </div>
        ) : null}

        {(s.abstract || s.description) && (
          <ErrorBoundary fallback={<div className="sessionPlainText">{[s.abstract, s.description].filter(Boolean).join('\n\n')}</div>}>
            <Suspense fallback={<div className="sessionLoading muted" role="status">Loading session details…</div>}>
              <SessionText abstract={s.abstract} description={s.description} />
            </Suspense>
          </ErrorBoundary>
        )}
      </div>
    </Modal>
  )
}
