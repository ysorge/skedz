import { useState } from 'react'
import type { ScheduleMetadata } from '../data/scheduleLibrary'
import { loadScheduleLibrary, removeScheduleFromLibrary } from '../data/scheduleLibrary'
import { deleteSchedule, type ScheduleKey } from '../data/storage'
import { deleteUserPreferences } from '../data/userPreferences'
import ActionMenu from './ActionMenu'
import RenameScheduleModal from './RenameScheduleModal'

function scheduleTitle(schedule: ScheduleMetadata) {
  return schedule.conferenceTitle || schedule.sourceLabel || 'Untitled Schedule'
}

export default function ScheduleLibrary(props: {
  initialSchedules: ScheduleMetadata[]
  openingKey: ScheduleKey | null
  onSelectSchedule: (key: ScheduleKey) => void
}) {
  const [library, setLibrary] = useState(props.initialSchedules)
  const [renaming, setRenaming] = useState<ScheduleMetadata | null>(null)

  async function reloadLibrary() {
    const { schedules } = await loadScheduleLibrary()
    setLibrary(schedules)
  }

  async function handleDelete(key: string) {
    if (!confirm('Delete this schedule from your library? This will remove all data including your liked sessions.')) {
      return
    }

    try {
      // Delete schedule data, user preferences, and library entry
      await Promise.all([
        deleteSchedule(key),
        deleteUserPreferences(key),
        removeScheduleFromLibrary(key),
      ])
      
      await reloadLibrary()
    } catch (error) {
      console.error('Failed to delete schedule:', error)
      alert('Failed to delete schedule. Please try again.')
    }
  }

  function formatDate(isoString: string): string {
    try {
      const date = new Date(isoString)
      const now = new Date()
      const diffMs = now.getTime() - date.getTime()
      const diffMins = Math.floor(diffMs / 60000)
      const diffHours = Math.floor(diffMs / 3600000)
      const diffDays = Math.floor(diffMs / 86400000)

      if (diffMins < 1) return 'Just now'
      if (diffMins < 60) return `${diffMins}m ago`
      if (diffHours < 24) return `${diffHours}h ago`
      if (diffDays < 7) return `${diffDays}d ago`
      
      return date.toLocaleDateString()
    } catch {
      return isoString
    }
  }

  if (library.length === 0) {
    return (
      <div className="card" style={{ marginTop: '16px' }}>
        <div className="cardBody">
          <p className="muted">No schedules in your library yet. Load a schedule from URL or file above to get started.</p>
        </div>
      </div>
    )
  }

  return (
    <div className="card" style={{ marginTop: '16px' }}>
      <div className="cardHeader">
        <h2>Schedule Library</h2>
      </div>
      <div className="cardBody">
        <fieldset className="stack scheduleLibraryList" disabled={props.openingKey !== null}>
          {library.map(schedule => {
            const title = scheduleTitle(schedule)
            const opening = props.openingKey === schedule.key
            return (
              <div key={schedule.key} className="scheduleLibraryItem">
                <button
                  type="button"
                  className="scheduleLibraryOpen"
                  aria-busy={opening}
                  onClick={() => props.onSelectSchedule(schedule.key)}
                >
                  <span className="scheduleLibraryTitle">{title}</span>
                  {schedule.endpointUrl ? (
                    <span className="muted scheduleLibraryUrl">{schedule.endpointUrl}</span>
                  ) : schedule.sourceLabel && (
                    <span className="muted">File: {schedule.sourceLabel}</span>
                  )}
                  <span className="muted scheduleLibraryMeta">
                    {schedule.sessionCount != null && (
                      <span>{schedule.sessionCount} {schedule.sessionCount === 1 ? 'session' : 'sessions'}</span>
                    )}
                    {schedule.lastAccessedAt && <span>Last opened: {formatDate(schedule.lastAccessedAt)}</span>}
                    {schedule.lastFetchedAt && <span>Data from: {formatDate(schedule.lastFetchedAt)}</span>}
                  </span>
                </button>
                {opening ? (
                  <span className="scheduleOpening" role="status">
                    <span className="visuallyHidden">Loading schedule: {title}</span>
                  </span>
                ) : (
                  <ActionMenu
                    label={`Actions for ${title}`}
                    icon={
                      <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                        <circle cx="10" cy="4" r="1.75" />
                        <circle cx="10" cy="10" r="1.75" />
                        <circle cx="10" cy="16" r="1.75" />
                      </svg>
                    }
                    actions={[
                      { label: 'Rename', onSelect: () => setRenaming(schedule) },
                      { label: 'Delete', onSelect: () => handleDelete(schedule.key), destructive: true },
                    ]}
                  />
                )}
              </div>
            )
          })}
        </fieldset>
      </div>
      
      {renaming && (
        <RenameScheduleModal
          scheduleKey={renaming.key}
          initialTitle={scheduleTitle(renaming)}
          onClose={() => setRenaming(null)}
          onRenamed={reloadLibrary}
        />
      )}
    </div>
  )
}
