import { parseSchedule } from './registry'
import type { CanonicalSchedule, ScheduleFormat, ScheduleParseOptions } from './types'

export type ParseRequest = {
  content: string
  format: ScheduleFormat
  options?: ScheduleParseOptions
}
export type ParseResult = { schedule: CanonicalSchedule } | { error: string }

export async function parseInBackground(
  content: string,
  format: ScheduleFormat,
  options?: ScheduleParseOptions
): Promise<CanonicalSchedule> {
  // Avoid worker startup for small files. XML and XCal need the window's DOMParser.
  if (content.length < 128 * 1024 || (format !== 'schedule-json' && format !== 'ical') || typeof Worker === 'undefined') {
    return parseSchedule(content, format, options)
  }

  let worker: Worker | undefined
  let result: ParseResult
  try {
    const parser = new Worker(new URL('./schedule.worker.ts', import.meta.url), { type: 'module' })
    worker = parser
    result = await new Promise<ParseResult>((resolve, reject) => {
      parser.onmessage = (event: MessageEvent<ParseResult>) => resolve(event.data)
      parser.onerror = event => {
        event.preventDefault()
        reject(event.error)
      }
      parser.onmessageerror = reject
      parser.postMessage({ content, format, options } satisfies ParseRequest)
    })
  } catch {
    // The browser may block workers or lack the cached script while offline.
    return parseSchedule(content, format, options)
  } finally {
    worker?.terminate()
  }

  if ('error' in result) throw new Error(result.error)
  return result.schedule
}
