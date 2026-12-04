import { moscowDay } from '../../src/shared/lib/student-date.ts'
import {
  addCalendarDays,
  moscowInstant,
} from '../../src/shared/lib/moscow-date.ts'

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
