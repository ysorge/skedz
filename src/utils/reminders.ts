import type { Session } from '../data/normalizeSchedule'
import { MAX_REMINDER_ADVANCE_HOURS, MILLISECONDS_PER_HOUR, MILLISECONDS_PER_MINUTE } from './constants'
import { showNotification } from './showNotification'

export type ReminderOffset = 0 | 10

export type ReminderSettings = {
  enabled: boolean
  offsetMinutes: ReminderOffset
}

export async function ensureNotificationPermission(): Promise<'granted' | 'denied' | 'default'> {
  if (!('Notification' in window)) return 'denied'
  if (Notification.permission === 'granted') return 'granted'
  if (Notification.permission === 'denied') return 'denied'
  const res = await Notification.requestPermission()
  return res
}

export async function showReminderNotification(title: string, body: string, sessionId: string) {
  if (!('Notification' in window)) return
  if (Notification.permission !== 'granted') return
  
  try {
    // Use better notification options for installed PWAs
    await showNotification(title, { 
      body,
      icon: '/pwa-icons/icon-192.png',
      badge: '/pwa-icons/icon-192.png',
      tag: 'session-reminder-' + sessionId,
      requireInteraction: false,
      data: { sessionId, url: window.location.origin }
    })
  } catch (error) {
    console.error('[Reminders] Failed to show notification:', error)
  }
}

export function computeFireTime(session: Session, offsetMinutes: number): number {
  return session.start.getTime() - offsetMinutes * MILLISECONDS_PER_MINUTE
}

export function scheduleReminders(opts: {
  likedSessions: Session[]
  settings: ReminderSettings
  timers: Map<Session, number>
}): { scheduled: number; skipped: number; nextCheckAt?: number } {
  if (!opts.settings.enabled) return { scheduled: 0, skipped: 0 }

  const now = Date.now()
  const windowMs = MAX_REMINDER_ADVANCE_HOURS * MILLISECONDS_PER_HOUR
  const { offsetMinutes } = opts.settings
  const prefix = offsetMinutes === 0 ? 'Starting now' : `Starts in ${offsetMinutes} minutes`
  let nextCheckAt: number | undefined
  const reminders = []

  // Use the same time and eligibility decision for the worker and foreground timers.
  for (const session of opts.likedSessions) {
    const fireAt = computeFireTime(session, offsetMinutes)
    if (!Number.isFinite(fireAt) || fireAt <= now) continue
    const entersWindowAt = fireAt - windowMs
    if (entersWindowAt > now) {
      nextCheckAt = Math.min(nextCheckAt ?? Infinity, entersWindowAt)
      continue
    }

    const when = session.start.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    const title = `${prefix}: ${session.title}`
    const body = session.room ? `${when} • ${session.room}` : when
    reminders.push({ sessionId: session.id, title, body, fireAt: new Date(fireAt).toISOString() })

    // A recheck can run before overdue callbacks when a suspended tab resumes.
    // Keep existing timers and add only sessions newly inside the window.
    if (opts.timers.has(session)) continue
    const timeoutId = window.setTimeout(() => {
      opts.timers.delete(session)
      void showReminderNotification(title, body, session.id)
    }, Math.max(0, fireAt - Date.now()))
    opts.timers.set(session, timeoutId)
  }

  navigator.serviceWorker?.controller?.postMessage({ type: 'SCHEDULE_REMINDERS', reminders })
  return { scheduled: reminders.length, skipped: opts.likedSessions.length - reminders.length, nextCheckAt }
}

export function cancelScheduled(timers: Map<Session, number>) {
  for (const timeoutId of timers.values()) window.clearTimeout(timeoutId)
  timers.clear()
  navigator.serviceWorker?.controller?.postMessage({ type: 'SCHEDULE_REMINDERS', reminders: [] })
}
