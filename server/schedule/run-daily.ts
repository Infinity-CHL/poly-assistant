import { createSchedulePool } from './connection.ts'
import {
  dailyScheduleCutoff,
  dailyUpdateCounts,
  syncDailySchedule,
} from './daily-sync.ts'
import { createOnDemandSchedule } from './on-demand.ts'
import { officialArchiveSource } from './official-archive.ts'

if (process.env.SCHEDULE_DAILY_SYNC_ENABLED !== 'true') {
  console.log('Ежедневная синхронизация расписания отключена.')
} else {
  try {
    const pool = createSchedulePool(process.env.SCHEDULE_DATABASE_URL)
    const stop = new AbortController()
    process.once('SIGINT', () => stop.abort())
    process.once('SIGTERM', () => stop.abort())
    try {
      const { syncDueBefore } = createOnDemandSchedule(
        pool,
        officialArchiveSource(),
      )
      const now = Date.now()
      const count = await syncDailySchedule(
        syncDueBefore,
        AbortSignal.any([stop.signal, AbortSignal.timeout(17 * 60_000)]),
        now,
      )
      console.log(
        'Проверено групп расписания: ' +
          count +
          '. Результаты записаны в журнал.',
      )
      const cutoff = dailyScheduleCutoff(now)
      for (const { mode, groups, checked } of await dailyUpdateCounts(
        pool,
        cutoff,
      )) {
        const name = mode === 'regular' ? 'Пары' : 'Экзамены'
        const summary =
          name +
          ': успешно проверено ' +
          checked +
          ' из ' +
          groups +
          ' групп после ' +
          cutoff +
          '.'
        if (checked === groups) console.log(summary)
        else if (process.env.GITHUB_ACTIONS === 'true')
          console.log('::warning title=Расписание::' + summary)
        else console.warn(summary)
      }
    } finally {
      await pool.end()
    }
  } catch {
    console.error(
      'Ежедневная синхронизация расписания не завершилась. Проверь журнал попыток и доступ к БД.',
    )
    process.exitCode = 1
  }
}
