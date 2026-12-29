import { useState, useEffect, useCallback } from 'react'
import { updateReminderSettings } from '../data/userPreferences'
import {
  cancelScheduled,
  ensureNotificationPermission,
  scheduleReminders,
  type ReminderSettings,
} from '../utils/reminders'
import { MAX_REMINDER_ADVANCE_HOURS, MILLISECONDS_PER_DAY } from '../utils/constants'
import type { ScheduleKey } from '../data/storage'
import type { Session } from '../data/normalizeSchedule'

export type { ReminderSettings } from '../utils/reminders'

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

  useEffect(() => {
    setReminderStatusText(undefined)

    if (notificationSupport.permission !== 'granted' || !reminderSettings.enabled || likedSessions.length === 0) return

    const timers = new Map<Session, number>()
    let recheck: number | undefined

    function schedule() {
      if (Notification.permission !== 'granted') {
        setReminderStatusText('Notifications are not enabled.')
        return
      }
      const plan = scheduleReminders({ likedSessions, settings: reminderSettings, timers })
      setReminderStatusText(
        `Scheduled ${plan.scheduled} reminder(s).${
          plan.skipped ? ` (${plan.skipped} skipped: already started or >${MAX_REMINDER_ADVANCE_HOURS}h away.)` : ''
        } Keep app running in background.`
      )

      // Only wake up when another reminder enters the window. Bound long
      // waits so schedules months in the future cannot overflow setTimeout.
      if (plan.nextCheckAt !== undefined) {
        const delay = Math.min(plan.nextCheckAt - Date.now(), MILLISECONDS_PER_DAY)
        recheck = window.setTimeout(schedule, Math.max(0, delay))
      }
    }

    schedule()
    return () => {
      window.clearTimeout(recheck)
      cancelScheduled(timers)
    }
  }, [likedSessions, reminderSettings, notificationSupport.permission])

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
      if (!reminderSettings.enabled) updateSettings({ enabled: true })
      setReminderStatusText('Notifications enabled. Keep the app open for reminders to fire.')
    }
  }, [reminderSettings.enabled, updateSettings])

  return {
    reminderSettings,
    reminderStatusText,
    notificationSupport,
    updateSettings,
    requestPermission,
  }
}
