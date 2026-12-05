import { moscowDay } from '../../src/shared/lib/student-date.ts'
import {
  addCalendarDays,
  moscowInstant,
} from '../../src/shared/lib/moscow-date.ts'

import type { ScheduleMode } from './contract.ts'
import type { SqlConnection } from './pg-store.ts'

type UpdateCounts = { mode: ScheduleMode; groups: number; checked: number }

export async function dailyUpdateCounts(db: SqlConnection, cutoff: string) {
  const { rows } = await db.query<UpdateCounts>(
    `with registered as (
       select distinct g.id
       from public.profiles p join public.academic_groups g on g.id = p.group_id
       where g.code not like 'DEMO-%' and g.code not like 'FIXTURE-%'
     ), confirmed as (
       select distinct s.group_id, s.mode
       from public.schedule_sync_scopes s join public.data_sources d on d.id = s.data_source_id
       where not d.is_demo and s.last_synced_at >= $1::timestamptz
     )
     select modes.mode, count(g.id)::int as groups, count(s.group_id)::int as checked
     from (values ('regular'), ('session')) as modes(mode)
     left join registered g on true
     left join confirmed s on s.group_id = g.id and s.mode = modes.mode
     group by modes.mode order by modes.mode`,
    [cutoff],
  )
  return rows
}

export function dailyScheduleCutoff(now: number) {
  const today = moscowDay(new Date(now))
  const start = moscowInstant(today, '06:00')
  return now >= Date.parse(start)
    ? start
    : moscowInstant(addCalendarDays(today, -1), '06:00')
}

export async function syncDailySchedule(
  syncBatch: (
    before: string,
    signal: AbortSignal,
    onError: () => void,
  ) => Promise<number>,
  signal: AbortSignal,
  now = Date.now(),
) {
  const before = dailyScheduleCutoff(now)
  let considered = 0
  // Each batch uses the existing 25-group limit. Bound the total for a manual or scheduled run.
  for (let batch = 0; batch < 32; batch++) {
    signal.throwIfAborted()
    let failed = false
    const count = await syncBatch(before, signal, () => {
      failed = true
    })
    signal.throwIfAborted()
    if (failed) throw new Error('Не удалось обработать очередь расписания.')
    considered += count
    if (count < 25) return considered
  }
  throw new Error('Исчерпан лимит пакетов синхронизации расписания.')
}
