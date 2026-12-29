import { parseSchedule } from './registry'
import type { ParseRequest, ParseResult } from './parseInBackground'

self.onmessage = async ({ data }: MessageEvent<ParseRequest>) => {
  try {
    const schedule = await parseSchedule(data.content, data.format, data.options)
    self.postMessage({ schedule } satisfies ParseResult)
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error) } satisfies ParseResult)
  }
}
