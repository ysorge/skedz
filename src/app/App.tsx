import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useState, useRef } from 'react'
import EndpointScreen from '../components/EndpointScreen'
import FiltersSidebar from '../components/FiltersSidebar'
import SessionList from '../components/SessionList'
import SessionModal from '../components/SessionModal'
import { DEFAULT_FILTERS, applyFilters, uniqSorted, type Filters } from '../utils/filters'
import { downloadTextFile, sessionsToCsv, sessionsToIcs, sessionsToJson } from '../utils/export'
import { useScheduleManager } from '../hooks/useScheduleManager'
import { useLikedSessions } from '../hooks/useLikedSessions'
import { useReminders } from '../hooks/useReminders'
import { useViewParams } from '../hooks/useViewParams'
import { useAutoRefresh } from '../hooks/useAutoRefresh'
import type { Session } from '../data/normalizeSchedule'
import Modal from '../components/Modal'
import RenameScheduleModal from '../components/RenameScheduleModal'
import { sanitizeImportTitle, type ImportDateOptions, type ImportFilter } from '../utils/importParams'
import { IMPORT_TITLE_PARAM_ENABLED, IMPORT_DATERANGE_PARAM_ENABLED } from '../utils/featureFlags'
import type { ScheduleImportIssue } from '../data/formats/types'
import { getDayKeyInTimeZone } from '../utils/date'
import { removeImportLinkParams } from '../utils/importLink'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export default function App() {
  // Custom hooks for separated concerns
  const {
    scheduleData, library, loading, loadSchedule, openSchedule, saveNewSchedule,
    updateSchedule, updateAutoReloadMinutes, clearSchedule, setScheduleTitle,
  } = useScheduleManager()
  const [returningHome, setReturningHome] = useState(false)
  
  const sessions = scheduleData?.sessions ?? null
  const scheduleKey = scheduleData?.scheduleKey

  useLayoutEffect(() => {
    window.scrollTo(0, 0)
  }, [scheduleKey])
  
  const { viewParams, updateViewParams } = useViewParams(sessions)

  const { likedIds, likedSessions, showMyChoicesOnly, toggleLike, toggleMyChoicesFilter } = useLikedSessions(
    scheduleKey,
    sessions,
    scheduleData?.initialPreferences.likedSessionIds
  )

  const {
    reminderSettings,
    reminderStatusText,
    notificationSupport,
    updateSettings: updateReminderSettings,
    requestPermission,
  } = useReminders(scheduleKey, likedSessions, scheduleData?.initialPreferences.reminderSettings)

  const { refreshState, canRefresh, refreshNow } = useAutoRefresh(
    scheduleData?.endpointUrl,
    scheduleData?.autoReloadMinutes ?? null,
    async data => {
      await updateSchedule({
        conferenceTitle: data.conferenceTitle,
        conferenceTimeZoneName: data.conferenceTimeZoneName,
        sessions: data.sessions,
        fetchedAt: data.fetchedAt,
        importIssues: data.importIssues,
      })
    },
    scheduleData?.importFilter,
    scheduleData?.conferenceTimeZoneName
  )

  // Local UI state
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS)
  const [selected, setSelected] = useState<Session | null>(null)
  const [showPastSessions, setShowPastSessions] = useState(() => {
    const stored = localStorage.getItem('showPastSessions')
    return stored === 'true'
  })
  
  // Rename dialog state
  const [renameDialogOpen, setRenameDialogOpen] = useState(false)

  // PWA install prompt
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null)
  const [showInstallPrompt, setShowInstallPrompt] = useState(() => {
    const dismissed = localStorage.getItem('installPromptDismissed')
    return dismissed !== 'true'
  })

  // Toggle past sessions visibility and persist to localStorage
  const togglePastSessions = useCallback(() => {
    setShowPastSessions(prev => {
      const next = !prev
      localStorage.setItem('showPastSessions', String(next))
      return next
    })
  }, [])

  // Check for URL parameter on mount
  const [prefillUrl, setPrefillUrl] = useState<string | null>(null)
  const [prefillTitle, setPrefillTitle] = useState<string | undefined>(undefined)
  const [prefillImportOptions, setPrefillImportOptions] = useState<ImportDateOptions | undefined>(undefined)
  const hasProcessedUrlParam = useRef(false)

  const consumeImportLink = useCallback(() => {
    const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`
    const nextUrl = removeImportLinkParams(window.location.href)
    if (nextUrl !== currentUrl) {
      window.history.replaceState({}, document.title, nextUrl)
    }

    setPrefillUrl(null)
    setPrefillTitle(undefined)
    setPrefillImportOptions(undefined)
  }, [])
  
  useEffect(() => {
    // React StrictMode runs mount effects twice in development. A full page
    // reload still creates a new ref and intentionally processes the link again.
    if (hasProcessedUrlParam.current) return
    hasProcessedUrlParam.current = true

    const params = new URLSearchParams(window.location.search)
    const urlParam = params.get('url')
    if (urlParam) {
      setPrefillUrl(urlParam)

      if (IMPORT_TITLE_PARAM_ENABLED) {
        setPrefillTitle(sanitizeImportTitle(params.get('title')))
      }
      if (IMPORT_DATERANGE_PARAM_ENABLED) {
        const start = params.get('start') ?? params.get('startdate') ?? undefined
        const end = params.get('end') ?? params.get('enddate') ?? undefined
        const timeZone = params.get('timezone') ?? undefined
        if (start || end || timeZone) setPrefillImportOptions({ start, end, timeZone })
      }

      void clearSchedule()
    } else {
      void loadSchedule()
    }
  }, [clearSchedule, loadSchedule])
  
  // Capture PWA install prompt
  useEffect(() => {
    const handler = (e: Event) => {
      console.log('beforeinstallprompt event fired')
      e.preventDefault()
      const promptEvent = e as BeforeInstallPromptEvent
      setDeferredPrompt(promptEvent)
      
      // Only show if not previously dismissed
      const dismissed = localStorage.getItem('installPromptDismissed')
      if (dismissed !== 'true') {
        setShowInstallPrompt(true)
      }
    }
    window.addEventListener('beforeinstallprompt', handler)
    
    // Debug: Check if already installed
    if (window.matchMedia('(display-mode: standalone)').matches) {
      console.log('App is already installed')
    } else {
      console.log('App is not installed, waiting for beforeinstallprompt event')
    }
    
    // Fallback: Show install button after 3 seconds if event hasn't fired
    // This helps on browsers that delay the event
    const fallbackTimer = setTimeout(() => {
      console.log('Fallback: checking if app is installable after 3s')
      // If we still don't have the prompt, check if standalone mode
      if (!window.matchMedia('(display-mode: standalone)').matches) {
        console.log('App not in standalone mode, may be installable')
      }
    }, 3000)
    
    return () => {
      window.removeEventListener('beforeinstallprompt', handler)
      clearTimeout(fallbackTimer)
    }
  }, [])

  // Handle install prompt
  async function handleInstall() {
    if (!deferredPrompt) return
    deferredPrompt.prompt()
    await deferredPrompt.userChoice
    setDeferredPrompt(null)
    dismissInstall()
  }

  function dismissInstall() {
    setShowInstallPrompt(false)
    localStorage.setItem('installPromptDismissed', 'true')
  }
  
  // Compute facets for filters
  const activeTimeZone = viewParams.timezoneMode === 'schedule'
    ? scheduleData?.conferenceTimeZoneName
    : undefined
  const facets = useMemo(() => {
    const s = sessions ?? []
    return {
      tracks: uniqSorted(s.map(x => x.track)),
      days: uniqSorted(s.map(x => getDayKeyInTimeZone(x.start, activeTimeZone))),
      rooms: uniqSorted(s.map(x => x.room)),
      types: uniqSorted(s.map(x => x.type)),
      languages: uniqSorted(s.map(x => x.language)),
    }
  }, [sessions, activeTimeZone])

  useEffect(() => {
    if (filters.day !== 'ALL' && !facets.days.includes(filters.day)) {
      setFilters(previous => ({ ...previous, day: 'ALL' }))
    }
  }, [facets.days, filters.day])

  // Keep the controls responsive while React prepares a new result list.
  const listFilters = useDeferredValue(filters)
  const listView = useDeferredValue(viewParams)
  const activeLikes = useDeferredValue(showMyChoicesOnly ? likedIds : null)
  // Restart progressive rendering for new search results, but keep the
  // visible rows and scroll position when refreshing the same schedule.
  const listKey = JSON.stringify([listView, listFilters, activeLikes !== null])
  const listTimeZone = listView.timezoneMode === 'schedule' ? scheduleData?.conferenceTimeZoneName : undefined
  const filtered = useMemo(() => {
    if (!sessions) return []
    const result = applyFilters(sessions, listFilters, listTimeZone)
    return activeLikes ? result.filter(s => activeLikes.has(s.id)) : result
  }, [sessions, listFilters, activeLikes, listTimeZone])

  // Handle new schedule loaded from endpoint or file
  async function onLoaded(data: {
    endpointUrl?: string
    sourceLabel?: string
    conferenceTitle?: string
    conferenceTimeZoneName?: string
    sessions: Session[]
    fetchedAt: string
    autoReloadMinutes?: number | null
    importFilter?: ImportFilter
    importIssues?: ScheduleImportIssue[]
  }) {
    await saveNewSchedule({
      endpointUrl: data.endpointUrl,
      sourceLabel: data.sourceLabel,
      conferenceTitle: data.conferenceTitle,
      conferenceTimeZoneName: data.conferenceTimeZoneName,
      sessions: data.sessions,
      fetchedAt: data.fetchedAt,
      autoReloadMinutes: data.autoReloadMinutes,
      importFilter: data.importFilter,
      importIssues: data.importIssues,
    })
    setFilters(DEFAULT_FILTERS)
    setSelected(null)
    // The direct-import request stays in the address bar until the schedule is
    // safely stored, allowing a PWA update reload to resume it.
    consumeImportLink()
  }

  // Change source handler
  async function changeSource() {
    setReturningHome(true)
    await clearSchedule()
    setReturningHome(false)
    setFilters(DEFAULT_FILTERS)
    setSelected(null)
  }

  // Export functions
  function exportIcs() {
    const calName = `My Choices — ${scheduleData?.conferenceTitle ?? 'Schedule'}`
    const uidSalt = scheduleData?.endpointUrl
      ? encodeURIComponent(scheduleData.endpointUrl).slice(0, 24)
      : scheduleData?.sourceLabel ?? 'offline'
    const ics = sessionsToIcs({ sessions: likedSessions, calendarName: calName, uidSalt })
    downloadTextFile('my-choices.ics', ics, 'text/calendar;charset=utf-8')
  }

  function exportJson() {
    const meta = {
      exportedAt: new Date().toISOString(),
      sourceUrl: scheduleData?.endpointUrl ?? null,
      sourceLabel: scheduleData?.sourceLabel ?? null,
      conferenceTitle: scheduleData?.conferenceTitle ?? null,
      scheduleTimeZoneName: scheduleData?.conferenceTimeZoneName ?? null,
      fetchedAt: scheduleData?.fetchedAt ?? null,
    }
    const txt = sessionsToJson({ sessions: likedSessions, meta })
    downloadTextFile('my-choices.json', txt, 'application/json;charset=utf-8')
  }

  function exportCsv() {
    const txt = sessionsToCsv(likedSessions)
    downloadTextFile('my-choices.csv', txt, 'text/csv;charset=utf-8')
  }

  // Loading state
  if (loading) {
    return (
      <div className="appLoading" role="status">
        <span className="sessionLoading">Loading Skedz…</span>
      </div>
    )
  }

  // No schedule loaded - show endpoint screen
  if (!sessions) {
    return (
      <EndpointScreen
        initialSchedules={library ?? []}
        prefillUrl={prefillUrl}
        prefillTitle={prefillTitle}
        prefillImportOptions={prefillImportOptions}
        onImportRequestDismissed={consumeImportLink}
        onOpenSchedule={openSchedule}
        onLoaded={onLoaded}
        showInstallButton={!!deferredPrompt}
        onInstall={handleInstall}
      />
    )
  }

  return (
    <>
      <button type="button" className="navBar btnBack" onClick={changeSource} disabled={returningHome} aria-busy={returningHome}>
        <svg width="20" height="20" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M10 12L6 8L10 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
        <span>Home</span>
        {returningHome && <span className="sessionLoading" aria-hidden="true" />}
      </button>

      <div className="container scheduleScreen">
        {showInstallPrompt && deferredPrompt && !selected && !renameDialogOpen && (
          <Modal
            title="Install Skedz"
            size="small"
            cancelLabel="Not now"
            onClose={dismissInstall}
            onSubmit={handleInstall}
            actions={<button type="submit" className="btn btnPrimary">Install</button>}
          >
            <p>Install this app for offline access?</p>
          </Modal>
        )}

        {scheduleData?.conferenceTitle && (
          <h1 className="conferenceTitle">
            <button
              type="button"
              aria-haspopup="dialog"
              aria-label={`Rename schedule: ${scheduleData.conferenceTitle}`}
              onClick={() => setRenameDialogOpen(true)}
            >
              {scheduleData.conferenceTitle}
            </button>
          </h1>
        )}
      
        <div className="appShell">
        <SessionList
          key={listKey}
          sessions={filtered}
          fetchedAt={scheduleData?.fetchedAt}
          onSelect={setSelected}
          viewMode={listView.viewMode}
          showTimeRange={listView.showTimeRange}
          showDuration={listView.showDuration}
          timezoneMode={listView.timezoneMode}
          scheduleTimeZoneName={scheduleData?.conferenceTimeZoneName}
          importIssues={scheduleData?.importIssues}
          likedIds={likedIds}
          onToggleLike={toggleLike}
          allSessions={sessions}
          showPastSessions={showPastSessions}
          onTogglePastSessions={togglePastSessions}
        />

        <FiltersSidebar
          filters={filters}
          onChange={setFilters}
          facets={facets}
          onReset={() => setFilters(DEFAULT_FILTERS)}
          onChangeSource={changeSource}
          viewParams={viewParams}
          onChangeViewParams={updateViewParams}
          canRefresh={canRefresh}
          onRefresh={refreshNow}
          refreshState={refreshState}
          autoReloadMinutes={scheduleData?.autoReloadMinutes}
          onChangeAutoReloadMinutes={updateAutoReloadMinutes}
          sessions={sessions}
          likedCount={likedIds.size}
          showMyChoicesOnly={showMyChoicesOnly}
          onToggleMyChoices={toggleMyChoicesFilter}
          onExportIcs={exportIcs}
          onExportJson={exportJson}
          onExportCsv={exportCsv}
          reminderSettings={reminderSettings}
          onChangeReminderSettings={updateReminderSettings}
          onRequestNotificationPermission={requestPermission}
          notificationSupport={notificationSupport}
          reminderStatusText={reminderStatusText}
        />
      </div>

      {selected && (
        <SessionModal
          session={selected}
          onClose={() => setSelected(null)}
          liked={likedIds.has(selected.id)}
          onToggleLike={() => toggleLike(selected.id)}
          timezoneMode={viewParams.timezoneMode}
          scheduleTimeZoneName={scheduleData?.conferenceTimeZoneName}
        />
      )}

      <div style={{ marginTop: 14 }} className="muted">
        Offline-first: schedule data and your favorites are saved independently on this device. Your liked sessions
        persist even when schedule data is refreshed. Exports are generated locally. Local reminders work without a
        server, but require the app to be running.
        {scheduleData?.endpointUrl ? (
          <>
            {' '}
            Source: <span>{scheduleData.endpointUrl}</span>
          </>
        ) : (
          <>
            {' '}
            Source: <span>{scheduleData?.sourceLabel ?? 'imported file'}</span>
          </>
        )}
      </div>
    </div>
    
    {renameDialogOpen && scheduleKey && (
      <RenameScheduleModal
        scheduleKey={scheduleKey}
        initialTitle={scheduleData.conferenceTitle || 'Untitled Schedule'}
        onClose={() => setRenameDialogOpen(false)}
        onRenamed={setScheduleTitle}
      />
    )}
    </>
  )
}
