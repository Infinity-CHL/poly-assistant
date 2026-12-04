import { setTimeout as delay } from 'node:timers/promises'
import { moscowDay } from '../../src/shared/lib/student-date.ts'
import {
  ScheduleError,
  groupCode,
  object,
  requireSchedule,
  type ScheduleMode,
  type ScheduleSource,
} from './contract.ts'
import { isoDate } from './normalize.ts'

const archiveUrls = {
  regular: 'https://rasp.dmami.ru/semester.json',
  session: 'https://rasp.dmami.ru/session-file.json',
}
const maxBytes = 12 * 1024 * 1024
const dayMs = 86_400_000

async function readArchive(response: Response, now: number): Promise<unknown> {
  if (
    !response.ok ||
    !/^application\/json(?:\s*;|$)/i.test(
      response.headers.get('content-type') ?? '',
    )
  ) {
    await response.body?.cancel()
    const header = response.headers.get('retry-after')?.trim()
    const retryAt =
      header && (response.status === 429 || response.status === 503)
        ? /^\d+$/.test(header)
          ? now + Number(header) * 1_000
          : Date.parse(header)
        : NaN
    throw new ScheduleError(
      response.ok ? 'invalid_content_type' : 'http_' + response.status,
      Number.isFinite(new Date(retryAt).getTime()) && retryAt > now
        ? retryAt
        : undefined,
    )
  }
  const body = response.body?.getReader()
  requireSchedule(body, 'invalid_structure')
  const decoder = new TextDecoder('utf-8', { fatal: true })
  const chunks: string[] = []
  let bytes = 0
  try {
    while (true) {
      const part = await body.read()
      if (part.done) break
      bytes += part.value.byteLength
      requireSchedule(bytes <= maxBytes, 'response_too_large')
      chunks.push(decoder.decode(part.value, { stream: true }))
    }
    chunks.push(decoder.decode())
    return JSON.parse(chunks.join('')) as unknown
  } finally {
    await body.cancel().catch(() => undefined)
    body.releaseLock()
  }
}

export function officialArchiveSource(
  request: typeof fetch = fetch,
  now = Date.now,
): ScheduleSource {
  const archives = new Map<
    ScheduleMode,
    { work: Promise<unknown>; expires: number }
  >()

  async function download(mode: ScheduleMode) {
    for (let attempt = 0; ; attempt++) {
      try {
        const response = await request(archiveUrls[mode], {
          headers: { Accept: 'application/json' },
          redirect: 'error',
          signal: AbortSignal.timeout(8_000),
        })
        const modified = Date.parse(response.headers.get('last-modified') ?? '')
        if (
          response.ok &&
          Number.isFinite(modified) &&
          now() - modified > 8 * dayMs
        ) {
          await response.body?.cancel()
          throw new ScheduleError('stale_archive')
        }
        const archive = object(await readArchive(response, now()))
        const today = moscowDay(new Date(now()))
        const archiveDate = isoDate(archive.date)
        requireSchedule(
          archiveDate <= today &&
            Date.parse(today) - Date.parse(archiveDate) <= 7 * dayMs,
          'stale_archive',
        )
        if (mode === 'regular') return object(archive.contents)
        requireSchedule(Array.isArray(archive.contents), 'invalid_structure')
        return archive.contents
      } catch (error) {
        const retry =
          error instanceof ScheduleError
            ? error.retryAt === undefined &&
              /^http_(?:408|50[0234])$/.test(error.code)
            : error instanceof TypeError ||
              (error instanceof Error && error.name === 'TimeoutError')
        if (attempt >= 1 || !retry) throw error
        await delay(750)
      }
    }
  }

  function contents(mode: ScheduleMode) {
    const cached = archives.get(mode)
    if (cached && now() < cached.expires) return cached.work
    const entry = { work: download(mode), expires: Number.POSITIVE_INFINITY }
    archives.set(mode, entry)
    function backoff(error?: unknown) {
      entry.expires = Math.max(
        now() + 15 * 60_000,
        error instanceof ScheduleError ? (error.retryAt ?? 0) : 0,
      )
    }
    void entry.work.then(() => backoff(), backoff)
    return entry.work
  }

  return {
    provenance: 'approved',
    async read({ group, mode }) {
      groupCode(group)
      const snapshot = await contents(mode)
      const today = moscowDay(new Date(now()))
      let selected: unknown
      if (mode === 'regular') {
        const groups = object(snapshot)
        selected = Object.hasOwn(groups, group) ? groups[group] : undefined
      } else {
        requireSchedule(Array.isArray(snapshot), 'invalid_structure')
        const matches = snapshot
          .map((entry: unknown) => object(entry))
          .filter((entry) => object(entry.group).title === group)
        const candidates = matches
          .map((entry) => ({
            entry,
            start: isoDate(object(entry.group).dateFrom),
            end: isoDate(object(entry.group).dateTo),
          }))
          .filter(({ end }) => end >= today)
          .sort((a, b) => a.start.localeCompare(b.start))
        requireSchedule(
          candidates.length < 2 ||
            candidates[0]!.start !== candidates[1]!.start,
          'ambiguous_archive_group',
        )
        selected = candidates[0]?.entry
      }
      requireSchedule(selected, 'group_schedule_missing')
      const payload = object(selected)
      requireSchedule(
        isoDate(object(payload.group).dateTo) >= today,
        'stale_archive',
      )
      requireSchedule(
        !/example\.invalid|\[скрыто\]|Учебная дисциплина/.test(
          JSON.stringify(payload),
        ),
        'fixture_in_approved_input',
      )
      return {
        provenance: 'approved',
        payload: { ...payload, status: payload.status ?? 'ok' },
      }
    },
  }
}
