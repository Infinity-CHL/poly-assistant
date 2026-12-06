import { groupCode, ScheduleError, type ScheduleMode } from './contract.ts'
import { normalizeSchedule } from './normalize.ts'
import { officialArchiveSource } from './official-archive.ts'

const groups = [...new Set(process.argv.slice(2).map(groupCode))]
if (!groups.length || groups.length > 10) {
  console.error('Specify 1–10 official group codes.')
  process.exitCode = 1
} else {
  const source = officialArchiveSource()
  for (const group of groups) {
    for (const mode of [
      'regular',
      'session',
    ] as const satisfies readonly ScheduleMode[]) {
      try {
        const reading = await source.read({ group, mode })
        const normalized = normalizeSchedule(reading, group, mode)
        console.log(
          JSON.stringify({
            group,
            mode,
            status: 'validated',
            periodStart: normalized.periodStart,
            periodEnd: normalized.periodEnd,
          }),
        )
      } catch (error) {
        console.log(
          JSON.stringify({
            group,
            mode,
            status: 'blocked',
            reason:
              error instanceof ScheduleError
                ? error.code
                : 'source_unavailable',
          }),
        )
        process.exitCode = 1
      }
    }
  }
}
