import { startTransition, useState, useCallback } from 'react'
import type { Session } from '../data/normalizeSchedule'
import {
  clearActiveKey,
  loadActiveSchedule,
  loadSchedule as loadScheduleFromStorage,
  saveSchedule,
  setActiveKey,
  makeKeyFromUrl,
  makeKeyFromFile,
  type ScheduleKey,
  type StoredSchedule,
} from '../data/storage'
import { loadUserPreferences, type UserPreferences } from '../data/userPreferences'
import {
  loadScheduleLibrary,
  type ScheduleMetadata,
  clearLastActiveSchedule,
  setLastActiveSchedule,
} from '../data/scheduleLibrary'
import { resolveAutoReloadMinutes } from './useViewParams'
import { ensureNotificationPermission } from '../utils/reminders'
import { applyImportFilter, type ImportFilter } from '../utils/importParams'
import { resolveRefreshedConferenceTitle } from '../data/refreshSchedule'
import type { ScheduleImportIssue } from '../data/formats/types'

export type ScheduleData = {
  scheduleKey: ScheduleKey
  initialPreferences: UserPreferences
  endpointUrl?: string
  sourceLabel?: string
  conferenceTitle?: string
  conferenceTimeZoneName?: string
  fetchedAt: string
  sessions: Session[]
  autoReloadMinutes?: number | null
  importFilter?: ImportFilter
  importIssues?: ScheduleImportIssue[]
}

type ScheduleState = {
  data: ScheduleData | null
  library?: ScheduleMetadata[]
  loading: boolean
  error: string | null
}

function restoreSchedule(stored: StoredSchedule, initialPreferences: UserPreferences): ScheduleData {
  const { key, sessions: serialized, ...metadata } = stored
  const sessions = applyImportFilter(
    serialized.map(session => ({ ...session, start: new Date(session.start) })),
    stored.importFilter
  )
  return {
    ...metadata,
    scheduleKey: key,
    initialPreferences,
    sessions,
    autoReloadMinutes: resolveAutoReloadMinutes(stored.autoReloadMinutes, sessions),
  }
}

/**
 * Custom hook for managing schedule data lifecycle:
 * - Loading from storage
 * - Saving new schedules
 * - Clearing schedules
 */
export function useScheduleManager() {
  const [state, setState] = useState<ScheduleState>({
    data: null,
    loading: true,
    error: null,
  })

  const loadSchedule = useCallback(async () => {
    try {
      // First try to load the active schedule
      let stored = await loadActiveSchedule()
      let library: ScheduleMetadata[] = []
      
      // If no active schedule, try to load the last active from library
      if (!stored || !stored.sessions?.length) {
        const { schedules, lastActiveKey } = await loadScheduleLibrary()
        library = schedules
        const lastActive = schedules.find(schedule => schedule.key === lastActiveKey)
        if (lastActive?.key) {
          console.log('[useScheduleManager] No active schedule, loading last active from library:', lastActive.key)
          stored = await loadScheduleFromStorage(lastActive.key)
        }
      }
      
      if (stored?.sessions?.length) {
        const preferences = await loadUserPreferences(stored.key)
        setState({ data: restoreSchedule(stored, preferences), loading: false, error: null })
      } else {
        setState({ data: null, library, loading: false, error: null })
      }
    } catch (error) {
      console.error('Failed to load schedule:', error)
      setState({
        data: null,
        loading: false,
        error: error instanceof Error ? error.message : 'Failed to load schedule',
      })
    }
  }, [])

  const openSchedule = useCallback(async (key: ScheduleKey) => {
    const [stored, preferences] = await Promise.all([
      loadScheduleFromStorage(key),
      loadUserPreferences(key),
    ])
    if (!stored?.sessions?.length) throw new Error('Schedule not found or empty')

    const data = restoreSchedule(stored, preferences)
    // Opening a saved schedule only changes which entry is active.
    await Promise.all([setActiveKey(key), setLastActiveSchedule(key)])
    startTransition(() => {
      setState({ data, loading: false, error: null })
    })
  }, [])

  const saveNewSchedule = useCallback(
    async (params: {
      endpointUrl?: string
      sourceLabel?: string
      conferenceTitle?: string
      conferenceTimeZoneName?: string
      sessions: Session[]
      fetchedAt: string
      autoReloadMinutes?: number | null
      importFilter?: ImportFilter
      importIssues?: ScheduleImportIssue[]
    }) => {
      try {
        const key = params.endpointUrl
          ? makeKeyFromUrl(params.endpointUrl)
          : makeKeyFromFile(params.sourceLabel ?? 'imported-schedule')

        console.log('[useScheduleManager] Saving new schedule with key:', key)
        
        const [library, userPrefs] = await Promise.all([loadScheduleLibrary(), loadUserPreferences(key)])
        const isFirstSchedule = library.schedules.length === 0
        console.log('[useScheduleManager] Existing preferences found:', userPrefs.likedSessionIds.length, 'liked sessions')

        // Sessions outside the import boundary are cut off permanently and
        // never persisted.
        const sessions = applyImportFilter(params.sessions, params.importFilter)
        const autoReloadMinutes = resolveAutoReloadMinutes(params.autoReloadMinutes, sessions)

        await saveSchedule({
          key,
          endpointUrl: params.endpointUrl,
          sourceLabel: params.sourceLabel,
          conferenceTitle: params.conferenceTitle,
          conferenceTimeZoneName: params.conferenceTimeZoneName,
          fetchedAt: params.fetchedAt,
          sessions: sessions.map(s => ({ ...s, start: s.start.toISOString() })),
          autoReloadMinutes,
          importFilter: params.importFilter,
          importIssues: params.importIssues,
        })

        const data = { ...params, scheduleKey: key, initialPreferences: userPrefs, sessions, autoReloadMinutes }
        startTransition(() => {
          setState({ data, loading: false, error: null })
        })

        // Request notification permission for first schedule
        if (isFirstSchedule) {
          console.log('[useScheduleManager] First schedule added, requesting notification permission')
          try {
            await ensureNotificationPermission()
          } catch (error) {
            console.warn('[useScheduleManager] Failed to request notification permission:', error)
          }
        }

        return { key, userPrefs }
      } catch (error) {
        console.error('Failed to save schedule:', error)
        setState(prev => ({
          ...prev,
          error: error instanceof Error ? error.message : 'Failed to save schedule',
        }))
        throw error
      }
    },
    []
  )

  const setScheduleTitle = useCallback((conferenceTitle: string) => {
    setState(prev => prev.data ? { ...prev, data: { ...prev.data, conferenceTitle } } : prev)
  }, [])

  const updateSchedule = useCallback(
    async (params: {
      conferenceTitle?: string
      conferenceTimeZoneName?: string
      sessions: Session[]
      fetchedAt: string
      importIssues?: ScheduleImportIssue[]
    }) => {
      if (!state.data) {
        throw new Error('No active schedule to update')
      }

      try {
        // Re-apply the schedule's stored import boundary on every reload so
        // sessions outside the original range are never re-introduced.
        const sessions = applyImportFilter(params.sessions, state.data.importFilter)
        const conferenceTitle = resolveRefreshedConferenceTitle(
          state.data.conferenceTitle,
          params.conferenceTitle
        )
        const conferenceTimeZoneName = params.conferenceTimeZoneName ?? state.data.conferenceTimeZoneName
        const autoReloadMinutes = resolveAutoReloadMinutes(state.data.autoReloadMinutes, sessions)
        const { scheduleKey } = state.data

        await saveSchedule({
          key: scheduleKey,
          endpointUrl: state.data.endpointUrl,
          sourceLabel: state.data.sourceLabel,
          conferenceTitle,
          conferenceTimeZoneName,
          fetchedAt: params.fetchedAt,
          sessions: sessions.map(s => ({ ...s, start: s.start.toISOString() })),
          autoReloadMinutes,
          importFilter: state.data.importFilter,
          importIssues: params.importIssues,
        }, { activate: false })

        startTransition(() => {
          setState(prev => {
            if (prev.data?.scheduleKey !== scheduleKey) return prev
            const data = { ...prev.data, ...params, conferenceTitle, conferenceTimeZoneName, sessions }
            return { data, loading: false, error: null }
          })
        })
      } catch (error) {
        console.error('Failed to update schedule:', error)
        setState(prev => ({
          ...prev,
          error: error instanceof Error ? error.message : 'Failed to update schedule',
        }))
        throw error
      }
    },
    [state.data]
  )

  const clearSchedule = useCallback(async () => {
    try {
      console.log('[useScheduleManager] Clearing schedule')
      const [, library] = await Promise.all([clearActiveKey(), clearLastActiveSchedule()])
      setState({ data: null, library, loading: false, error: null })
    } catch (error) {
      console.error('Failed to clear schedule:', error)
      setState(prev => ({
        ...prev,
        error: error instanceof Error ? error.message : 'Failed to clear schedule',
      }))
    }
  }, [])

  const updateAutoReloadMinutes = useCallback(
    async (autoReloadMinutes: number | null) => {
      if (!state.data) {
        throw new Error('No active schedule to update')
      }

      try {
        const { scheduleKey } = state.data
        await saveSchedule({
          key: scheduleKey,
          endpointUrl: state.data.endpointUrl,
          sourceLabel: state.data.sourceLabel,
          conferenceTitle: state.data.conferenceTitle,
          conferenceTimeZoneName: state.data.conferenceTimeZoneName,
          fetchedAt: state.data.fetchedAt,
          sessions: state.data.sessions.map(s => ({ ...s, start: s.start.toISOString() })),
          autoReloadMinutes,
          importFilter: state.data.importFilter,
          importIssues: state.data.importIssues,
        }, { activate: false })

        setState(prev => prev.data?.scheduleKey === scheduleKey
          ? { ...prev, data: { ...prev.data, autoReloadMinutes }, error: null }
          : prev)
      } catch (error) {
        console.error('Failed to update auto reload minutes:', error)
        setState(prev => ({
          ...prev,
          error: error instanceof Error ? error.message : 'Failed to update auto reload',
        }))
        throw error
      }
    },
    [state.data]
  )

  return {
    scheduleData: state.data,
    library: state.library,
    loading: state.loading,
    error: state.error,
    loadSchedule,
    openSchedule,
    saveNewSchedule,
    setScheduleTitle,
    updateSchedule,
    updateAutoReloadMinutes,
    clearSchedule,
  }
}
