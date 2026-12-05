import { Client } from 'pg'
import {
  groupCode,
  requireSchedule,
  scheduleMode,
  ScheduleError,
  type ScheduleSource,
} from './contract.ts'
import { normalizeSchedule } from './normalize.ts'
import { PgScheduleStore } from './pg-store.ts'
import { synchronizeSchedule } from './synchronize.ts'
import {
  approvedFileSource,
  fixtureSource,
  UniversityCatalog,
} from './university-source.ts'

async function main(args: string[]) {
  const [action, ...params] = args
  const periodsOnly = action === 'publish-periods'
  if (action === 'catalog') {
    requireSchedule(params.length === 0, 'invalid_arguments')
    const catalog = await new UniversityCatalog().read()
    return { date: catalog.date, groups: catalog.groups.length }
  }

  const fixture = action === 'fixture' || action === 'write-fixture'
  requireSchedule(
    fixture ||
      action === 'preview-file' ||
      action === 'publish-approved' ||
      periodsOnly,
    'invalid_command',
  )
  const publish =
    action === 'write-fixture' || action === 'publish-approved' || periodsOnly
  requireSchedule(
    params.length === (fixture ? 2 : publish ? 5 : 3),
    'invalid_arguments',
  )
  const path = fixture ? undefined : params.shift()
  const [rawGroup, rawMode, periodStart, periodEnd] = params
  const group = groupCode(rawGroup)
  const mode = scheduleMode(rawMode)
  const source: ScheduleSource =
    path === undefined ? fixtureSource() : approvedFileSource(path)

  if (!publish || fixture) {
    const normalized = normalizeSchedule(
      await source.read({ group, mode }),
      group,
      mode,
    )
    if (!publish) {
      return {
        provenance: normalized.provenance,
        group,
        mode,
        grid: normalized.gridShape,
        received: normalized.inputCount,
        occurrences: normalized.lessons.length,
        periodStart: normalized.periodStart,
        periodEnd: normalized.periodEnd,
        review: normalized.lessons.filter(
          (lesson) => lesson.reviewReasons.length > 0,
        ).length,
      }
    }
    return write(source, {
      group,
      mode,
      periodStart: normalized.periodStart,
      periodEnd: normalized.periodEnd,
    })
  }

  requireSchedule(periodStart && periodEnd, 'invalid_expected_period')
  return write(source, { group, mode, periodStart, periodEnd }, periodsOnly)
}

async function write(
  source: ScheduleSource,
  scope: Parameters<typeof synchronizeSchedule>[2],
  periodsOnly = false,
) {
  const connectionString = process.env.SCHEDULE_DATABASE_URL
  requireSchedule(connectionString, 'database_url_required')
  const url = new URL(connectionString)
  requireSchedule(
    ['postgres:', 'postgresql:'].includes(url.protocol),
    'invalid_database_url',
  )
  requireSchedule(
    source.provenance !== 'fixture' ||
      ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname),
    'fixture_requires_local_database',
  )
  const client = new Client({
    connectionString,
    connectionTimeoutMillis: 5000,
    statement_timeout: 60_000,
  })
  try {
    await client.connect()
    const result = await synchronizeSchedule(
      new PgScheduleStore(client, periodsOnly),
      source,
      scope,
    )
    if (result.status === 'held') process.exitCode = 1
    return result
  } finally {
    await client.end()
  }
}

try {
  process.stdout.write(
    JSON.stringify(await main(process.argv.slice(2)), null, 2) + '\n',
  )
} catch (error) {
  process.stderr.write(
    (error instanceof ScheduleError ? error.code : 'schedule_command_failed') +
      '\n',
  )
  process.exitCode = 1
}
