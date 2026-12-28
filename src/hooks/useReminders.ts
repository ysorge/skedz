import { useState, useEffect, useCallback, useRef } from 'react'
import { updateReminderSettings } from '../data/userPreferences'
import {
  cancelScheduled,
  ensureNotificationPermission,
  scheduleReminders,
  type ScheduledHandle,
} from '../utils/reminders'
import type { ScheduleKey } from '../data/storage'
import type { Session } from '../data/normalizeSchedule'

export type ReminderSettings = {
  enabled: boolean
  offsetMinutes: 0 | 10
}

const DEFAULT_SETTINGS: ReminderSettings = { enabled: true, offsetMinutes: 10 }

/**
 * Custom hook for managing session reminders.
 * Handles notification permissions, scheduling, and persistence.
 */
export function useReminders(
  scheduleKey: ScheduleKey | undefined,
  likedSessions: Session[],
  initialSettings: ReminderSettings = DEFAULT_SETTINGS
) {
  const [editedSettings, setEditedSettings] = useState<ReminderSettings | null>(null)
  const reminderSettings = editedSettings ?? initialSettings
  const [reminderStatusText, setReminderStatusText] = useState<string | undefined>(undefined)
  const reminderHandlesRef = useRef<ScheduledHandle[]>([])

  const notificationSupport = {
    supported: typeof window !== 'undefined' && 'Notification' in window,
    permission:
      typeof window !== 'undefined' && 'Notification' in window
        ? Notification.permission
        : ('unsupported' as const),
  }

  useEffect(() => {
    setEditedSettings(null)
    setReminderStatusText(undefined)
  }, [scheduleKey])

  // Clean up reminders on unmount
  useEffect(() => {
    return () => {
      cancelScheduled(reminderHandlesRef.current)
      reminderHandlesRef.current = []
    }
  }, [])

  // Schedule reminders when settings or liked sessions change
  useEffect(() => {
    cancelScheduled(reminderHandlesRef.current)
    reminderHandlesRef.current = []
    setReminderStatusText(undefined)

    if (!notificationSupport.supported) return
    if (Notification.permission !== 'granted') return
    if (!reminderSettings.enabled) return
    if (likedSessions.length === 0) return

    console.log('[useReminders] Scheduling reminders effect triggered')
    const { handles, skipped } = scheduleReminders({
      likedSessions,
      settings: reminderSettings,
    })

    reminderHandlesRef.current = handles
    setReminderStatusText(
      `Scheduled ${handles.length} reminder(s).${
        skipped ? ` (${skipped} skipped: already started or >24h away.)` : ''
      } Keep app running in background.`
    )

    return () => cancelScheduled(handles)
  }, [likedSessions, reminderSettings, notificationSupport.supported])

  const updateSettings = useCallback((updates: Partial<ReminderSettings>) => {
    if (!scheduleKey) return
    const next = { ...reminderSettings, ...updates }
    setEditedSettings(next)
    updateReminderSettings(scheduleKey, next).catch(error => {
      console.error('Failed to save reminder settings:', error)
    })
  }, [scheduleKey, reminderSettings])

  const requestPermission = useCallback(async () => {
    const result = await ensureNotificationPermission()
    if (result !== 'granted') {
      updateSettings({ enabled: false })
      setReminderStatusText('Notifications are not enabled.')
    } else {
      setReminderStatusText('Notifications enabled. Keep the app open for reminders to fire.')
    }
  }, [updateSettings])

  return {
    reminderSettings,
    reminderStatusText,
    notificationSupport,
    updateSettings,
    requestPermission,
  }
}
