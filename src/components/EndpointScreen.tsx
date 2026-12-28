import { Fragment, useMemo, useState, useRef, useEffect } from 'react'
import type { Session } from '../data/normalizeSchedule'
import { fetchAndParseSchedule } from '../data/fetchSchedule'
import { formatRegistry } from '../data/formats/registry'
import { parseInBackground } from '../data/formats/parseInBackground'
import type { ScheduleFormat, ScheduleImportIssue } from '../data/formats/types'
import { canonicalScheduleToAppFormat } from '../data/formatConverter'
import type { ScheduleKey } from '../data/storage'
import type { ScheduleMetadata } from '../data/scheduleLibrary'
import ScheduleLibrary from './ScheduleLibrary'
import Modal from './Modal'
import { generateTitle, getBestTitle } from '../utils/titleGenerator'
import {
  buildImportFilter,
  canonicalizeTimeZone,
  importRangeNeedsTimeZone,
  sanitizeImportTitle,
  MAX_IMPORT_TITLE_LENGTH,
  type ImportDateOptions,
  type ImportFilter,
} from '../utils/importParams'
import { IMPORT_TITLE_PARAM_ENABLED, IMPORT_DATERANGE_PARAM_ENABLED } from '../utils/featureFlags'
import { getEventCountries } from '../utils/eventTimeZones'

const APP_VERSION = import.meta.env.VITE_APP_VERSION || '0.1.0'
const REPOSITORY_URL = 'https://github.com/ysorge/skedz'

const EXAMPLE_URLS = {
  JSON: 'https://api.events.ccc.de/congress/2025/schedule.json',
  XML: 'https://fosdem.org/2026/schedule/xml',
  XCal: 'https://pretalx.com/juliacon-2025/schedule/export/schedule.xcal',
}

function ImportError({ message }: { message: string }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    ref.current?.focus()
  }, [message])

  return <div ref={ref} role="alert" tabIndex={-1} className="error">{message}</div>
}

type PendingScheduleImport = {
  endpointUrl?: string
  sourceLabel?: string
  conferenceTitle?: string
  fetchedAt: string
  sourceContent: string
  sourceFormat: ScheduleFormat
  rawStart?: string
  rawEnd?: string
}

/** Activates a waiting service worker update if there is one, then reloads. */
async function reloadApp() {
  const waiting = (await navigator.serviceWorker?.getRegistration())?.waiting
  if (!waiting) {
    window.location.reload()
    return
  }
  navigator.serviceWorker.addEventListener('controllerchange', () => window.location.reload(), { once: true })
  waiting.postMessage({ type: 'SKIP_WAITING' })
}

function getSupportedTimeZones(): string[] {
  const intl = Intl as typeof Intl & {
    supportedValuesOf?: (key: 'timeZone') => string[]
  }
  const values = intl.supportedValuesOf?.('timeZone') ?? []
  return [...new Set(['UTC', ...values])].sort()
}

function formatTimeZoneChoice(timeZone: string): string {
  const parts = timeZone.split('/')
  const location = parts[parts.length - 1]?.replace(/_/g, ' ') ?? timeZone
  return `${location} (${timeZone})`
}


export default function EndpointScreen(props: {
  initialSchedules: ScheduleMetadata[]
  prefillUrl?: string | null
  prefillTitle?: string
  prefillImportOptions?: ImportDateOptions
  showInstallButton?: boolean
  onInstall?: () => void
  onImportRequestDismissed?: () => void
  onOpenSchedule: (key: ScheduleKey) => Promise<void>
  onLoaded: (data: {
    endpointUrl?: string
    sourceLabel?: string
    conferenceTitle?: string
    conferenceTimeZoneName?: string
    sessions: Session[]
    fetchedAt: string
    autoReloadMinutes?: number | null
    importFilter?: ImportFilter
    importIssues?: ScheduleImportIssue[]
  }) => void | Promise<void>
}) {
  const [url, setUrl] = useState(props.prefillUrl ?? '')
  const [format, setFormat] = useState<ScheduleFormat | ''>(() =>
    props.prefillUrl ? formatRegistry.detectFormatFromUrl(props.prefillUrl) ?? '' : ''
  )
  const [busy, setBusy] = useState(false)
  const [openingKey, setOpeningKey] = useState<ScheduleKey | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [dialog, setDialog] = useState<'url' | 'file' | 'timezone' | 'about' | null>(props.prefillUrl ? 'url' : null)
  const fileInput = useRef<HTMLInputElement>(null)
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [titleOverride, setTitleOverride] = useState(props.prefillTitle ?? '')
  const [startDate, setStartDate] = useState(props.prefillImportOptions?.start ?? '')
  const [endDate, setEndDate] = useState(props.prefillImportOptions?.end ?? '')
  const [timeZone, setTimeZone] = useState(props.prefillImportOptions?.timeZone ?? '')
  const [advancedImportOptionsOpen, setAdvancedImportOptionsOpen] = useState(false)
  const [timeZoneSelection, setTimeZoneSelection] = useState('')
  const [eventCountryCode, setEventCountryCode] = useState('')
  const [pendingImport, setPendingImport] = useState<PendingScheduleImport | null>(null)
  const importOptionsEnabled = IMPORT_TITLE_PARAM_ENABLED || IMPORT_DATERANGE_PARAM_ENABLED
  const needsTimeZones = dialog === 'timezone' || advancedImportOptionsOpen
  const supportedTimeZones = useMemo(() => needsTimeZones ? getSupportedTimeZones() : [], [needsTimeZones])
  const eventCountries = useMemo(
    () => dialog === 'timezone' ? getEventCountries() : [],
    [dialog]
  )
  const selectedEventCountry = useMemo(
    () => eventCountries.find(country => country.code === eventCountryCode),
    [eventCountries, eventCountryCode]
  )
  const deviceTimeZone = useMemo(
    () => canonicalizeTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone) ?? 'UTC',
    []
  )

  function closeImport() {
    setDialog(null)
    setSelectedFile(null)
    setError(null)

    setTimeZoneSelection('')
    setEventCountryCode('')
    setPendingImport(null)
    setUrl('')
    setFormat('')
    setTitleOverride('')
    setStartDate('')
    setEndDate('')
    setTimeZone('')
    setAdvancedImportOptionsOpen(false)
    if (dialog !== 'file') props.onImportRequestDismissed?.()
  }

  const allFormats = useMemo(() => formatRegistry.getAllFormats(), [])

  function changeUrl(value: string) {
    setUrl(value)
    setFormat(formatRegistry.detectFormatFromUrl(value) ?? '')
  }

  const hint = useMemo(() => {
    if (!url.trim()) return ''
    try { new URL(url); return null } catch { return 'Please enter a valid URL.' }
  }, [url])

  function selectEventCountry(code: string) {
    setEventCountryCode(code)
    const country = eventCountries.find(entry => entry.code === code)
    setTimeZoneSelection(country?.timeZones.length === 1 ? country.timeZones[0] : '')
    setError(null)
  }

  async function finishScheduleImport(
    pending: PendingScheduleImport,
    resolvedTimeZone?: string,
    applyDateFilter = true,
    preParseResult?: ReturnType<typeof canonicalScheduleToAppFormat>
  ) {
    const parsed = preParseResult ?? canonicalScheduleToAppFormat(
      await parseInBackground(pending.sourceContent, pending.sourceFormat, { timeZone: resolvedTimeZone })
    )
    if (parsed.sessions.length === 0) {
      const detail = parsed.importIssues[0]?.message
      const count = parsed.importIssues.length
      throw new Error(
        `Schedule loaded, but no sessions could be imported.${detail ? ` ${count} source ${count === 1 ? 'entry' : 'entries'} failed. First issue: ${detail}` : ''}`
      )
    }

    const importFilter = IMPORT_DATERANGE_PARAM_ENABLED && applyDateFilter
      ? buildImportFilter(pending.rawStart, pending.rawEnd, resolvedTimeZone)
      : undefined

    await props.onLoaded({
      endpointUrl: pending.endpointUrl,
      sourceLabel: pending.sourceLabel,
      conferenceTitle: pending.conferenceTitle,
      conferenceTimeZoneName: resolvedTimeZone ?? parsed.conferenceTimeZoneName,
      sessions: parsed.sessions,
      fetchedAt: pending.fetchedAt,
      importFilter,
      importIssues: parsed.importIssues,
    })
    // Keep the dialog busy until React replaces the home screen with the schedule.
  }

  async function loadFromUrl() {
    setBusy(true)
    setError(null)
    try {
      const explicitTimeZone = canonicalizeTimeZone(timeZone)
      if (timeZone.trim() && !explicitTimeZone) {
        throw new Error(`Unknown time zone: ${timeZone.trim()}`)
      }
      const out = await fetchAndParseSchedule(
        url.trim(),
        format || undefined,
        { timeZone: explicitTimeZone }
      )
      
      // Generate a nice title from the URL
      const generatedTitle = generateTitle(url.trim())
      
      // Use the best title: an explicit override wins, otherwise prefer the
      // conference title from the file unless it's generic.
      const sanitizedOverride = IMPORT_TITLE_PARAM_ENABLED ? sanitizeImportTitle(titleOverride) : undefined
      const bestTitle = sanitizedOverride ?? getBestTitle(out.conferenceTitle, generatedTitle)

      const scheduleTimeZone = canonicalizeTimeZone(out.conferenceTimeZoneName)
      const resolvedTimeZone = explicitTimeZone ?? scheduleTimeZone
      const pending: PendingScheduleImport = {
        endpointUrl: url.trim(),
        conferenceTitle: bestTitle,
        fetchedAt: new Date().toISOString(),
        sourceContent: out.sourceContent,
        sourceFormat: out.format,
        rawStart: IMPORT_DATERANGE_PARAM_ENABLED ? startDate.trim() || undefined : undefined,
        rawEnd: IMPORT_DATERANGE_PARAM_ENABLED ? endDate.trim() || undefined : undefined,
      }

      const rangeNeedsTimeZone = IMPORT_DATERANGE_PARAM_ENABLED
        && importRangeNeedsTimeZone(pending.rawStart, pending.rawEnd)
      if (!resolvedTimeZone && (out.requiresTimeZoneForParsing || rangeNeedsTimeZone)) {
        setPendingImport(pending)
        setTimeZoneSelection('')
        setEventCountryCode('')
        setDialog('timezone')
        setBusy(false)
        return
      }

      await finishScheduleImport(pending, resolvedTimeZone, true, out)
    } catch (e) {
      const errorMsg = e instanceof Error ? e.message : String(e)
      // Detect CORS errors and provide helpful guidance
      if (errorMsg.includes('Failed to fetch') || errorMsg.includes('CORS') || errorMsg.includes('NetworkError')) {
        setError(
          `Network error: The server may be blocking CORS requests from browsers. ` +
          `Please download the file and use "Import file" instead.`
        )
      } else {
        setError(errorMsg)
      }
      setBusy(false)
    }
  }

  async function continueWithTimeZone(zone: string) {
    if (!pendingImport) return
    const selectedTimeZone = canonicalizeTimeZone(zone)
    if (!selectedTimeZone) {
      setError('Enter a valid IANA time zone, for example Europe/Copenhagen.')
      return
    }

    setBusy(true)
    setError(null)
    try {
      await finishScheduleImport(pendingImport, selectedTimeZone)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setBusy(false)
    }
  }

  async function loadFromFile(file: File) {
    setBusy(true)
    setError(null)
    try {
      const text = await file.text()
      
      // Use selected format or auto-detect
      const formatToUse = format
        || formatRegistry.detectFormatFromExtension(file.name)
        || formatRegistry.detectFormatFromContent(text)
      if (!formatToUse) {
        throw new Error('Could not detect schedule format. Please specify format explicitly.')
      }
      
      const canonical = await parseInBackground(text, formatToUse)
      const out = canonicalScheduleToAppFormat(canonical)
      if (out.sessions.length === 0) {
        throw new Error('Schedule loaded, but no sessions were found (unexpected format or empty schedule).')
      }
      
      // Generate a nice title from the filename
      const generatedTitle = generateTitle(file.name)
      
      // Use the best title: prefer conference title from file unless it's generic
      const bestTitle = getBestTitle(out.conferenceTitle, generatedTitle)
      
      const pending: PendingScheduleImport = {
        sourceLabel: generatedTitle,
        conferenceTitle: bestTitle,
        fetchedAt: new Date().toISOString(),
        sourceContent: text,
        sourceFormat: formatToUse,
      }
      const scheduleTimeZone = canonicalizeTimeZone(out.conferenceTimeZoneName)
      if (!scheduleTimeZone && out.requiresTimeZoneForParsing) {
        setPendingImport(pending)
        setTimeZoneSelection('')
        setEventCountryCode('')
        setDialog('timezone')
        setBusy(false)
        return
      }

      await finishScheduleImport(pending, scheduleTimeZone, true, out)
    } catch (e) {
      const errorMsg = e instanceof Error ? e.message : String(e)
      setError(errorMsg)
      setBusy(false)
    }
  }

  function handleFileSelect(file: File) {
    setSelectedFile(file)
    // Auto-detect format from filename
    setFormat(formatRegistry.detectFormatFromExtension(file.name) ?? '')
    setError(null)
    setDialog('file')
  }

  async function loadFromLibrary(key: ScheduleKey) {
    if (openingKey !== null) return
    setOpeningKey(key)
    setError(null)
    try {
      // On success the library stays busy until React commits the schedule view.
      await props.onOpenSchedule(key)
    } catch (e) {
      setOpeningKey(null)
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  const formatField = (
    <div className="field">
      <label htmlFor="import-format">Format</label>
      <select
        id="import-format"
        data-initial-focus={dialog === 'file' || undefined}
        value={format}
        onChange={event => setFormat(event.target.value as ScheduleFormat | '')}
      >
        <option value="">Auto-detect</option>
        {allFormats.map(fmt => <option key={fmt.id} value={fmt.id}>{fmt.label}</option>)}
      </select>
    </div>
  )

  const loadButton = (
    <button
      type="submit"
      className="btn btnPrimary"
      disabled={busy || (dialog === 'url' ? !url.trim() || Boolean(hint) : !selectedFile)}
    >
      {busy ? 'Loading…' : 'Load schedule'}
    </button>
  )

  return (
    <>
      <button
        type="button"
        className="navBar navBarLogo"
        aria-label="About Skedz"
        aria-haspopup="dialog"
        onClick={() => setDialog('about')}
        disabled={openingKey !== null}
      >
        <picture>
          <source srcSet="/pwa-icons/logo-dark.svg" media="(prefers-color-scheme: dark)" />
          <img src="/pwa-icons/logo-bright.svg" alt="" width="32" height="32" />
        </picture>
        <span>Skedz</span>
      </button>

      <div className="container homeScreen">

        <div className="card">
          <div className="cardHeader">
            <h2>Add Schedule</h2>
            <p className="muted">
              Load a schedule from a URL (with auto-refresh support) or import a downloaded file. Supports multiple formats: JSON, XML, XCal, and iCal.
            </p>
          </div>

          <div className="cardBody" style={{ display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn"
              aria-haspopup="dialog"
              onClick={() => {
                setError(null)
                setDialog('url')
              }}
              disabled={busy || openingKey !== null}
            >
              Load from URL
            </button>

            <button type="button" className="btn" onClick={() => fileInput.current?.click()} disabled={busy || openingKey !== null}>
              Import file
            </button>
            <input
              ref={fileInput}
              type="file"
              accept=".json,.xml,.xcal,.xcs,.ical,.ics"
              hidden
              onChange={event => {
                const file = event.target.files?.[0]
                if (file) handleFileSelect(file)
                event.target.value = ''
              }}
            />
          </div>
        </div>

        {!dialog && error && <ImportError message={error} />}
        <ScheduleLibrary initialSchedules={props.initialSchedules} openingKey={openingKey} onSelectSchedule={loadFromLibrary} />

        {props.showInstallButton && (
          <div className="card" style={{ marginTop: '16px' }}>
            <div className="cardBody" style={{ textAlign: 'center' }}>
              <button className="btn btnPrimary" onClick={props.onInstall} disabled={openingKey !== null}>
                Install App
              </button>
            </div>
          </div>
        )}


        <footer className="homeFooter muted">
          <a href={REPOSITORY_URL}>Version {APP_VERSION}</a>
          {' · '}
          <a
            href={window.location.href}
            onClick={event => {
              if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
              event.preventDefault()
              void reloadApp()
            }}
          >
            Reload
          </a>
        </footer>
      </div>

      {dialog === 'about' && (
        <Modal title="About Skedz" onClose={() => setDialog(null)}>
          <div className="modalContent prose">
            <p>
              Skedz is an offline-first app for congress and conference schedules.
              Create your personal schedule and get reminders, even without a connection.
            </p>
            <p>
              Website: <a href="https://skedz.org" target="_blank" rel="noopener noreferrer">skedz.org</a><br />
              Source code: <a href={REPOSITORY_URL} target="_blank" rel="noopener noreferrer">GitHub repository</a>
            </p>
            <p>Version: {APP_VERSION}</p>
          </div>
        </Modal>
      )}

      {dialog === 'url' && (
        <Modal
          title="Load from URL"
          size="large"
          onClose={closeImport}
          onSubmit={loadFromUrl}
          busy={busy}
          actions={loadButton}
        >
          <div className="field">
            <label htmlFor="schedule-url">URL</label>
            <input
              id="schedule-url"
              type="url"
              data-initial-focus
              value={url}
              onChange={event => changeUrl(event.target.value)}
              placeholder="https://…"
              required
              aria-invalid={Boolean(hint)}
              aria-describedby={hint ? 'url-hint' : undefined}
            />
            {hint && <div id="url-hint" className="muted" role="status">{hint}</div>}
          </div>

          {formatField}

          {importOptionsEnabled && (
            <div className={`advancedImportOptions${advancedImportOptionsOpen ? ' is-open' : ''}`}>
              <button
                type="button"
                className="advancedImportOptionsToggle"
                aria-expanded={advancedImportOptionsOpen}
                aria-controls="advanced-import-options-content"
                onClick={() => setAdvancedImportOptionsOpen(open => !open)}
              >
                Advanced import options
              </button>
              <div
                id="advanced-import-options-content"
                className="advancedImportOptionsClip"
                aria-hidden={!advancedImportOptionsOpen}
              >
                <div className="advancedImportOptionsContent">
                  {IMPORT_TITLE_PARAM_ENABLED && (
                    <div className="field">
                      <label htmlFor="import-title">Schedule title</label>
                      <input
                        id="import-title"
                        type="text"
                        value={titleOverride}
                        onChange={event => setTitleOverride(event.target.value)}
                        placeholder="Use detected title"
                        maxLength={MAX_IMPORT_TITLE_LENGTH}
                      />
                    </div>
                  )}
                  {IMPORT_DATERANGE_PARAM_ENABLED && (
                    <>
                      <div className="importDates">
                        <div className="field">
                          <label htmlFor="import-start">Start date/time</label>
                          <input
                            id="import-start"
                            type="text"
                            value={startDate}
                            onChange={event => setStartDate(event.target.value)}
                            placeholder="YYYY-MM-DD or ISO 8601"
                            aria-describedby="range-help"
                          />
                        </div>
                        <div className="field">
                          <label htmlFor="import-end">End date/time</label>
                          <input
                            id="import-end"
                            type="text"
                            value={endDate}
                            onChange={event => setEndDate(event.target.value)}
                            placeholder="YYYY-MM-DD or ISO 8601"
                            aria-describedby="range-help"
                          />
                        </div>
                      </div>
                      <div className="muted" id="range-help">
                        Sessions outside this date range are excluded during import.
                      </div>
                      <div className="field">
                        <label htmlFor="import-zone">Time zone (IANA identifier)</label>
                        <input
                          id="import-zone"
                          type="text"
                          value={timeZone}
                          onChange={event => setTimeZone(event.target.value)}
                          list="iana-time-zones"
                          placeholder="Use schedule time zone"
                          autoComplete="off"
                        />
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}

          <div className="muted">
            Your schedule and preferences are saved on this device for offline use.
            URL imports also support auto-refresh.
          </div>
          <div className="importExamples muted">
            Examples:
            {Object.entries(EXAMPLE_URLS).map(([label, example], index) => (
              <Fragment key={label}>
                {index > 0 && <span aria-hidden="true">·</span>}
                <a
                  href={busy ? undefined : example}
                  onClick={event => {
                    if (busy || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
                    event.preventDefault()
                    changeUrl(example)
                    navigator.clipboard?.writeText(example).catch(() => {})
                  }}
                >
                  {label}
                </a>
              </Fragment>
            ))}
          </div>
          {error && <ImportError message={error} />}
        </Modal>
      )}

      {dialog === 'timezone' && (
        <Modal
          title="Time zone required"
          onClose={closeImport}
          onSubmit={() => continueWithTimeZone(timeZoneSelection)}
          busy={busy}
          actions={
            <>
              <button type="button" className="btn" onClick={() => continueWithTimeZone(deviceTimeZone)} disabled={busy}>
                Use my time zone
              </button>
              <button type="submit" className="btn btnPrimary" disabled={busy || !timeZoneSelection}>
                {busy ? 'Loading…' : 'Continue'}
              </button>
            </>
          }
        >
          <p>
            This schedule does not specify a usable time zone. Choose one to display session times correctly.
          </p>
          {eventCountries.length > 0 && (
            <>
              <div className="field">
                <label htmlFor="event-country">Event country</label>
                <select
                  id="event-country"
                  value={eventCountryCode}
                  onChange={event => selectEventCountry(event.target.value)}
                  data-initial-focus
                >
                  <option value="">Select a country…</option>
                  {eventCountries.map(country => (
                    <option key={country.code} value={country.code}>{country.name}</option>
                  ))}
                </select>
              </div>
              {selectedEventCountry?.timeZones.length === 1 && (
                <div className="muted" role="status">Time zone: {selectedEventCountry.timeZones[0]}</div>
              )}
              {selectedEventCountry && selectedEventCountry.timeZones.length > 1 && (
                <div className="field">
                  <label htmlFor="event-region">Event region</label>
                  <select
                    id="event-region"
                    value={timeZoneSelection}
                    onChange={event => setTimeZoneSelection(event.target.value)}
                  >
                    <option value="">Select the event region…</option>
                    {selectedEventCountry.timeZones.map(zone => (
                      <option key={zone} value={zone}>{formatTimeZoneChoice(zone)}</option>
                    ))}
                  </select>
                </div>
              )}
            </>
          )}

          <details className="timeZoneAdvancedChoice" open={!eventCountries.length}>
            <summary>Choose an IANA time zone manually</summary>
            <div className="field">
              <label htmlFor="event-zone">Time zone</label>
              <select
                id="event-zone"
                value={timeZoneSelection}
                onChange={event => setTimeZoneSelection(event.target.value)}
                data-initial-focus={!eventCountries.length || undefined}
              >
                <option value="">Select a time zone…</option>
                {supportedTimeZones.map(zone => <option key={zone} value={zone}>{zone}</option>)}
              </select>
            </div>
          </details>
          <div className="muted">
            If you are unsure, use your device time zone ({deviceTimeZone}).
          </div>
          {error && <ImportError message={error} />}
        </Modal>
      )}

      {dialog === 'file' && selectedFile && (
        <Modal
          title="Import file"
          onClose={closeImport}
          onSubmit={() => loadFromFile(selectedFile)}
          busy={busy}
          actions={loadButton}
        >
          <div className="field">
            <span className="fieldLabel">Selected file</span>
            <div className="importFileName">{selectedFile.name}</div>
          </div>
          {formatField}
          <div className="muted">
            The file extension determines the format. Change it if detection is incorrect.
          </div>
          {error && <ImportError message={error} />}
        </Modal>
      )}

      {dialog === 'url' && advancedImportOptionsOpen && (
        <datalist id="iana-time-zones">
          {supportedTimeZones.map(zone => <option key={zone} value={zone} />)}
        </datalist>
      )}
    </>
  )
}
