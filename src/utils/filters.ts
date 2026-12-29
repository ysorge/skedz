import type { Session } from '../data/normalizeSchedule'
import { MAX_SEARCH_QUERY_LENGTH } from './constants'
import { getDayKeyInTimeZone } from './date'

export type Filters = {
  track: string | 'ALL'
  day: string | 'ALL'
  room: string | 'ALL'
  type: string | 'ALL'
  language: string | 'ALL'
  q: string
}

export const DEFAULT_FILTERS: Filters = {
  track: 'ALL',
  day: 'ALL',
  room: 'ALL',
  type: 'ALL',
  language: 'ALL',
  q: '',
}

// Build the searchable text on first use. A refresh replaces session objects,
// so the old text can be collected along with the old schedule.
const searchText = new WeakMap<Session, string>()

function getSearchText(session: Session): string {
  const cached = searchText.get(session)
  if (cached !== undefined) return cached
  const text = [
    session.title,
    session.room,
    session.track,
    session.type,
    session.language,
    session.abstract,
    session.description,
    ...(session.speakers ?? []),
  ].filter(Boolean).join(' ').toLowerCase()
  searchText.set(session, text)
  return text
}

export function applyFilters(sessions: Session[], f: Filters, timeZone?: string): Session[] {
  // Sanitize and limit search query to prevent performance issues
  const q = f.q.trim().toLowerCase().slice(0, MAX_SEARCH_QUERY_LENGTH)

  return sessions.filter(s => {
    if (f.track !== 'ALL' && (s.track ?? '') !== f.track) return false
    if (f.day !== 'ALL' && getDayKeyInTimeZone(s.start, timeZone) !== f.day) return false
    if (f.room !== 'ALL' && (s.room ?? '') !== f.room) return false
    if (f.type !== 'ALL' && (s.type ?? '') !== f.type) return false
    if (f.language !== 'ALL' && (s.language ?? '') !== f.language) return false

    return !q || getSearchText(s).includes(q)
  })
}

export function uniqSorted(values: Array<string | undefined | null>): string[] {
  const set = new Set(values.filter(v => v && v.trim()).map(v => v!.trim()))
  return Array.from(set).sort((a, b) => a.localeCompare(b))
}
