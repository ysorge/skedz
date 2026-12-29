import React, { useState, useEffect } from 'react'
import type { Filters } from '../utils/filters'
import type { ViewParams } from '../hooks/useViewParams'
import type { Session } from '../data/normalizeSchedule'
import { getDefaultAutoReload } from '../hooks/useViewParams'
import ActionMenu from './ActionMenu'
import CollapsibleSection from './CollapsibleSection'

export type ReminderSettings = {
  enabled: boolean
  offsetMinutes: 0 | 10
}

function SelectRow(props: {
  label: string
  value: string
  onChange: (value: string) => void
  options: Array<{ value: string; label: string }>
  active?: boolean
}) {
  return (
    <div className="field">
      <select
        aria-label={props.label}
        value={props.value}
        onChange={event => props.onChange(event.target.value)}
        data-active={props.active}
      >
        {props.options.map(option => (
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </select>
    </div>
  )
}

function SidebarSection(props: {
  title: string
  storageKey: string
  mobile: boolean
  children: React.ReactNode
}) {
  if (props.mobile) {
    return (
      <CollapsibleSection title={props.title} storageKey={props.storageKey}>
        {props.children}
      </CollapsibleSection>
    )
  }
  return (
    <div className="sidebarSection stack">
      <h2>{props.title}</h2>
      {props.children}
    </div>
  )
}

export default function FiltersSidebar(props: {
  filters: Filters
  onChange: (next: Filters) => void
  facets: {
    tracks: string[]
    days: string[]
    rooms: string[]
    types: string[]
    languages: string[]
  }
  onReset: () => void
  onChangeSource: () => void

  viewParams: ViewParams
  onChangeViewParams: (next: ViewParams) => void

  canRefresh: boolean
  onRefresh: () => void
  refreshState: { busy: boolean; error: string | null; lastAttemptAt?: string }

  autoReloadMinutes?: number | null
  onChangeAutoReloadMinutes: (value: number | null) => void
  sessions: Session[] | null

  likedCount: number
  showMyChoicesOnly: boolean
  onToggleMyChoices: () => void

  onExportIcs: () => void
  onExportJson: () => void
  onExportCsv: () => void

  reminderSettings: ReminderSettings
  onChangeReminderSettings: (next: ReminderSettings) => void
  onRequestNotificationPermission: () => void
  notificationSupport: { supported: boolean; permission: NotificationPermission | 'unsupported' }
  reminderStatusText?: string
}) {
  const f = props.filters
  const vp = props.viewParams
  const set = (patch: Partial<Filters>) => props.onChange({ ...f, ...patch })
  const setVP = (patch: Partial<ViewParams>) => props.onChangeViewParams({ ...vp, ...patch })

  const rs = props.reminderSettings
  const setRS = (patch: Partial<ReminderSettings>) => props.onChangeReminderSettings({ ...rs, ...patch })

  const [isMobile, setIsMobile] = useState(() => window.innerWidth <= 900)

  useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth <= 900)
    checkMobile()
    window.addEventListener('resize', checkMobile)
    return () => window.removeEventListener('resize', checkMobile)
  }, [])

  const facets = [
    { key: 'day', label: 'Day', values: props.facets.days },
    { key: 'track', label: 'Track', values: props.facets.tracks },
    { key: 'room', label: 'Room', values: props.facets.rooms },
    { key: 'type', label: 'Session type', values: props.facets.types },
    { key: 'language', label: 'Language', values: props.facets.languages },
  ] as const
  const autoReload = props.autoReloadMinutes === undefined
    ? (props.sessions ? getDefaultAutoReload(props.sessions) : 60)
    : props.autoReloadMinutes

  return (
    <div className={`filtersSidebar ${isMobile ? 'stack' : 'card sidebarCard'}`}>
      <SidebarSection title="Filters" mobile={isMobile} storageKey="filters">
        <div className="field">
          <input
            type="text"
            value={f.q}
            onChange={event => set({ q: event.target.value })}
            aria-label="Search sessions"
            placeholder="Search term"
            data-active={!!f.q}
          />
        </div>

        {facets.map(({ key, label, values }) => values.length > 0 && (
          <SelectRow
            key={key}
            label={label}
            value={f[key]}
            active={f[key] !== 'ALL'}
            onChange={value => set({ [key]: value })}
            options={[
              { value: 'ALL', label: `All ${key}s` },
              ...values.map(value => ({ value, label: value })),
            ]}
          />
        ))}
      </SidebarSection>

      <SidebarSection title="View" mobile={isMobile} storageKey="view">
        <SelectRow
          label="View mode"
          value={vp.viewMode}
          onChange={(v) => setVP({ viewMode: (v === 'table' ? 'table' : 'card') })}
          options={[
            { value: 'card', label: 'Card view' },
            { value: 'table', label: 'Table view (compact)' },
          ]}
        />

        <SelectRow
          label="Time zone"
          value={vp.timezoneMode}
          onChange={(v) => setVP({ timezoneMode: v === 'device' ? 'device' : 'schedule' })}
          options={[
            { value: 'schedule', label: 'Schedule timezone' },
            { value: 'device', label: 'Device timezone' },
          ]}
        />

      </SidebarSection>

      <SidebarSection title="Refresh" mobile={isMobile} storageKey="refresh">
        <SelectRow
          label="Auto reload"
          value={autoReload === null ? 'never' : String(autoReload)}
          onChange={value => props.onChangeAutoReloadMinutes(value === 'never' ? null : Number(value))}
          active={props.canRefresh && props.autoReloadMinutes !== undefined && autoReload !== null}
          options={[
            { value: 'never', label: 'Never' },
            { value: '5', label: 'Every 5 minutes' },
            { value: '10', label: 'Every 10 minutes' },
            { value: '15', label: 'Every 15 minutes' },
            { value: '30', label: 'Every 30 minutes' },
            { value: '60', label: 'Every 60 minutes' },
            { value: '720', label: 'Every 12 hours' },
            { value: '1440', label: 'Every 24 hours' },
          ]}
        />

        <button
          className="btn"
          onClick={props.onRefresh}
          disabled={!props.canRefresh || props.refreshState.busy}
          aria-busy={props.refreshState.busy}
        >
          {props.refreshState.busy ? 'Refreshing…' : 'Refresh now'}
        </button>

        {props.refreshState.error ? <div className="error span-2" role="alert">{props.refreshState.error}</div> : null}
        {props.refreshState.lastAttemptAt ? (
          <div className="muted span-2">
            Last: <span className="mono">{new Date(props.refreshState.lastAttemptAt).toLocaleString()}</span>
          </div>
        ) : null}
        {!props.canRefresh ? (
          <div className="muted span-2">
            Refresh is available for schedules loaded from a URL.
          </div>
        ) : null}
      </SidebarSection>

      <SidebarSection title={`Own Schedule (${props.likedCount})`} mobile={isMobile} storageKey="schedule">
        {props.likedCount === 0 ? (
          <div className="muted span-2" style={{ lineHeight: 1.5 }}>
            Use the hearts to choose sessions, then see &quot;My Choices&quot;.
          </div>
        ) : (
          <>
            <button
              className="btn"
              aria-pressed={props.showMyChoicesOnly}
              onClick={props.onToggleMyChoices}
            >
              {props.showMyChoicesOnly ? 'My Choices (showing)' : 'My Choices'}
            </button>

            <ActionMenu
              label="Export"
              actions={[
                { label: 'Download iCal', onSelect: props.onExportIcs },
                { label: 'Download JSON', onSelect: props.onExportJson },
                { label: 'Download CSV', onSelect: props.onExportCsv },
              ]}
            />
          </>
        )}
      </SidebarSection>

      {props.likedCount > 0 && (
        <SidebarSection title="Reminders" mobile={isMobile} storageKey="reminders">
          <div className="muted span-2" style={{ lineHeight: 1.5 }}>
            Reminders work while the app is open or running in the background.
          </div>

          {!props.notificationSupport.supported ? (
            <div className="muted">Browser does not support notifications.</div>
          ) : (
            <button
              className="btn"
              data-active={rs.enabled && props.notificationSupport.permission === 'granted'}
              onClick={() => {
                if (props.notificationSupport.permission !== 'granted') {
                  props.onRequestNotificationPermission()
                } else {
                  setRS({ enabled: !rs.enabled })
                }
              }}
            >
              {rs.enabled && props.notificationSupport.permission === 'granted'
                ? 'Notifications active'
                : 'Enable notifications'}
            </button>
          )}

          <SelectRow
            label="Reminder time"
            value={String(rs.offsetMinutes)}
            onChange={(v) => setRS({ offsetMinutes: (v === '10' ? 10 : 0) })}
            options={[
              { value: '0', label: 'At session start' },
              { value: '10', label: '10 minutes before' },
            ]}
          />

          {props.reminderStatusText ? <div className="muted span-2">{props.reminderStatusText}</div> : null}
        </SidebarSection>
      )}
    </div>
  )
}
