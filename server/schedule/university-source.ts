import { readFile, stat } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { parseCalendarDate } from '../../src/shared/lib/moscow-date.ts'
import {
  ScheduleError,
  groupCode,
  object,
  requireSchedule,
  string,
  type Provenance,
  type ScheduleSource,
} from './contract.ts'

const catalogUrl = 'https://rasp.dmami.ru/groups-list.json'
const maxBytes = 12 * 1024 * 1024

function json(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    throw new ScheduleError('invalid_json')
  }
}

export class UniversityCatalog {
  private pending: Promise<unknown> = Promise.resolve()
  private nextRequestAt = 0
  private readonly request: typeof fetch

  constructor(request = fetch) {
    this.request = request
  }

  read() {
    const work = this.pending.then(() => this.fetchCatalog())
    this.pending = work.catch(() => undefined)
    return work
  }

  private async fetchCatalog() {
    await delay(Math.max(0, this.nextRequestAt - Date.now()))
    this.nextRequestAt = Date.now() + 1000
    try {
      const response = await this.request(catalogUrl, {
        headers: { Accept: 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
      })
      if (!response.ok) {
        await response.body?.cancel()
        throw new ScheduleError('http_' + response.status)
      }
      if (
        !/^application\/json(?:\s*;|$)/i.test(
          response.headers.get('content-type') ?? '',
        )
      ) {
        await response.body?.cancel()
        throw new ScheduleError('invalid_content_type')
      }
      const reader = response.body?.getReader()
      requireSchedule(reader, 'invalid_structure')
      const decoder = new TextDecoder('utf-8', { fatal: true })
      let text = ''
      let bytes = 0
      try {
        for (;;) {
          const result = await reader.read()
          if (result.done) break
          bytes += result.value.byteLength
          requireSchedule(bytes <= 128 * 1024, 'response_too_large')
          text += decoder.decode(result.value, { stream: true })
        }
        text += decoder.decode()
      } finally {
        await reader.cancel().catch(() => undefined)
        reader.releaseLock()
      }
      const root = object(json(text))
      const date = string(root.date, 10)
      try {
        parseCalendarDate(date)
      } catch {
        throw new ScheduleError('invalid_structure')
      }
      const groups = Object.entries(object(root.groups)).map(([code, flag]) => {
        requireSchedule(typeof flag === 'boolean', 'invalid_structure')
        return { code: groupCode(code), flag }
      })
      requireSchedule(groups.length > 0, 'empty_catalog')
      return { date, groups }
    } catch (error) {
      if (error instanceof ScheduleError) throw error
      if (
        error instanceof Error &&
        (error.name === 'TimeoutError' || error.name === 'AbortError')
      ) {
        throw new ScheduleError('network_timeout')
      }
      throw new ScheduleError('network_error')
    }
  }
}

const fixturePaths = {
  '261-322:regular': 'group-261-322-weekly.json',
  '261-322:session': 'group-261-322-session.json',
  '243-322:regular': 'group-243-322-dated.json',
} as const
const fixtureDirectory = new URL(
  '../../tests/fixtures/university/',
  import.meta.url,
)

export function fixtureSource(): ScheduleSource {
  return {
    provenance: 'fixture',
    async read({ group, mode }) {
      const key = (group + ':' + mode) as keyof typeof fixturePaths
      const name = fixturePaths[key]
      requireSchedule(name, 'fixture_unavailable')
      return {
        provenance: 'fixture',
        payload: json(await readFile(new URL(name, fixtureDirectory), 'utf8')),
      }
    },
  }
}

export function approvedFileSource(path: string): ScheduleSource {
  const provenance: Provenance = 'approved'
  return {
    provenance,
    async read() {
      try {
        const info = await stat(path)
        requireSchedule(
          info.isFile() && info.size <= maxBytes,
          'invalid_file_size',
        )
        const buffer = await readFile(path)
        requireSchedule(buffer.byteLength <= maxBytes, 'invalid_file_size')
        const text = new TextDecoder('utf-8', { fatal: true }).decode(buffer)
        const payload = json(text)
        // Both escaped and literal markers are checked on the decoded JSON.
        const decoded = JSON.stringify(payload)
        requireSchedule(
          !/example\.invalid|\[скрыто\]|Учебная дисциплина/.test(decoded),
          'fixture_in_approved_input',
        )
        return { provenance, payload }
      } catch (error) {
        if (error instanceof ScheduleError) throw error
        throw new ScheduleError('file_unavailable')
      }
    },
  }
}
