export function formatAge(iso: string | undefined): string {
  if (!iso) return 'unknown'
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return 'unknown'
  const diffMs = Date.now() - t
  if (diffMs < 0) return 'just now'
  const sec = Math.floor(diffMs / 1000)
  if (sec < 60) return `${sec}s ago`
  const min = Math.floor(sec / 60)
  if (min < 60) return `${min}m ago`
  const hr = Math.floor(min / 60)
  if (hr < 24) return `${hr}h ago`
  const d = Math.floor(hr / 24)
  return `${d}d ago`
}

export function createTimeFormatter(timeZone?: string): Intl.DateTimeFormat {
  const options = { hour: '2-digit', minute: '2-digit' } as const
  try {
    return new Intl.DateTimeFormat(undefined, { ...options, timeZone })
  } catch {
    return new Intl.DateTimeFormat(undefined, options)
  }
}

export function formatRange(start: Date, durationMinutes?: number, formatter = createTimeFormatter()) {
  const from = formatter.format(start)
  const to = typeof durationMinutes === 'number'
    ? formatter.format(start.getTime() + durationMinutes * 60_000)
    : null
  return { from, to }
}
