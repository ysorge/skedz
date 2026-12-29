import { memo } from 'react'
import type { Session } from '../data/normalizeSchedule'
import { formatRange } from '../utils/relativeTime'
import HeartIcon from './HeartIcon'

type SessionRowProps = {
  session: Session
  formatter: Intl.DateTimeFormat
  compact: boolean
  showTimeRange: boolean
  showDuration: boolean
  congressRunning: boolean
  isCurrent: boolean
  isPast: boolean
  liked: boolean
  onSelect: (session: Session) => void
  onToggleLike: (id: string) => void
}

function SessionRow({
  session: s, formatter, compact, showTimeRange, showDuration, congressRunning,
  isCurrent, isPast, liked, onSelect, onToggleLike,
}: SessionRowProps) {
  const viewClass = compact ? 'sessionRowTable' : 'sessionRowCard'
  const className = isPast ? `${viewClass} sessionPast` : viewClass
  const { from, to } = formatRange(s.start, s.durationMinutes, formatter)

  return (
    <div className={className}>
      <div className="sessionTime">
        {congressRunning && (
          <div className="liveIndicatorColumn">
            {isCurrent && <div className="liveIndicator" title="Session is live now" />}
          </div>
        )}
        <div className={compact ? 'time' : 'mono'}>
          {from}
          {to && (compact || showTimeRange) && (
            <span className="timeRangeEnd">–{to}</span>
          )}
          {!compact && showDuration && typeof s.durationMinutes === 'number' && (
            <div>{s.durationMinutes}m</div>
          )}
        </div>
      </div>

      <div className="sessionMain">
        <button
          type="button"
          className="sessionTitle"
          aria-haspopup="dialog"
          onClick={() => onSelect(s)}
        >
          {s.title}
        </button>
        {!compact && (
          <>
            <div className="sessionMeta">
              {s.track ? <span className="pill">{s.track}</span> : null}
              {s.room ? <span className="pill">{s.room}</span> : null}
              {s.type ? <span className="pill">{s.type}</span> : null}
              {s.language ? <span className="pill">{s.language}</span> : null}
            </div>
            {s.speakers?.length ? (
              <div className="muted" style={{ marginTop: 8 }}>
                <strong>Speakers:</strong> {s.speakers.join(', ')}
              </div>
            ) : null}
          </>
        )}
      </div>

      <div className="sessionRight">
        <button
          type="button"
          className={`iconBtn${liked ? ' iconBtnActive' : ''}`}
          onClick={() => onToggleLike(s.id)}
          aria-label={liked ? 'Unlike session' : 'Like session'}
          title={liked ? 'Unlike' : 'Like'}
        >
          <HeartIcon filled={liked} />
        </button>
      </div>
    </div>
  )
}

export default memo(SessionRow)
