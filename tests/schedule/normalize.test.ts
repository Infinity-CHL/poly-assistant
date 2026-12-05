import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { normalizeSchedule } from '../../server/schedule/normalize.ts'
import {
  approvedFileSource,
  fixtureSource,
  UniversityCatalog,
} from '../../server/schedule/university-source.ts'
import { object, list } from '../../server/schedule/contract.ts'
import {
  moscowInstant,
  parseCalendarDate,
} from '../../src/shared/lib/moscow-date.ts'

test('weekly grid expands dates in Europe/Moscow and preserves teachers and rooms', async () => {
  const input = await fixtureSource().read({
    group: '261-322',
    mode: 'regular',
  })
  const normalized = normalizeSchedule(input, '261-322', 'regular')
  assert.equal(normalized.gridShape, 'weekly')
  assert.equal(normalized.inputCount, 2)
  assert.equal(normalized.lessons.length, 14)
  assert.equal(normalized.periodEnd, '2027-01-11')
  assert.equal(normalized.lessons[0]?.startsAt, '2026-09-14T06:00:00.000Z')
  assert.equal(normalized.lessons.at(-1)?.startsAt, '2026-11-02T06:00:00.000Z')
  const practice = normalized.lessons.filter(
    (lesson) => lesson.type === 'Практика',
  )
  assert.equal(practice.length, 6)
  assert.deepEqual(normalized.lessons[0]?.sourcePeriod, {
    from: '2026-09-14',
    through: '2026-11-08',
  })
  assert.ok(
    practice.every((item) => item.sourcePeriod?.through === '2026-10-25'),
  )
  assert.equal(practice[0]?.startsAt, '2026-09-17T06:00:00.000Z')
  assert.equal(practice.at(-1)?.startsAt, '2026-10-22T06:00:00.000Z')
  assert.equal(practice[0]?.teachers.length, 5)
  assert.equal(practice[0]?.locations.length, 5)
  assert.ok(practice.every((lesson) => lesson.audience === 'unknown'))
  assert.ok(practice[0]?.reviewReasons.includes('assignments_unconfirmed'))
  assert.equal(normalized.lessons[0]?.locations[0]?.kind, 'online')
  assert.doesNotMatch(JSON.stringify(normalized), /example\.invalid|<a /)
})

test('dated response is recognized irrespective of the regular or session request', async () => {
  const source = fixtureSource()
  const session = normalizeSchedule(
    await source.read({ group: '261-322', mode: 'session' }),
    '261-322',
    'session',
  )
  assert.equal(session.gridShape, 'dated')
  assert.ok(session.lessons.every((lesson) => !lesson.sourcePeriod))
  assert.equal(session.lessons.length, 2)
  assert.equal(session.lessons[0]?.startsAt, '2027-01-11T09:20:00.000Z')
  assert.equal(session.periodEnd, '2027-01-25')
  const regular = normalizeSchedule(
    await source.read({ group: '243-322', mode: 'regular' }),
    '243-322',
    'regular',
  )
  assert.equal(regular.gridShape, 'dated')
  assert.equal(regular.lessons.length, 2)
})

test('weekly bounds survive New Year without changing the existing occurrence identity', async () => {
  const reading = await fixtureSource().read({
    group: '261-322',
    mode: 'regular',
  })
  const raw = object(
    list(object(object(object(reading.payload).grid)['1'])['1'])[0],
  )
  raw.df = '2026-12-28'
  raw.dt = '2027-01-03'
  const first = normalizeSchedule(reading, '261-322', 'regular').lessons.find(
    (item) => item.startsAt.startsWith('2026-12-28'),
  )
  assert.ok(first)
  assert.deepEqual(first.sourcePeriod, {
    from: '2026-12-28',
    through: '2027-01-03',
  })
  raw.dt = '2027-01-02'
  const second = normalizeSchedule(reading, '261-322', 'regular').lessons.find(
    (item) => item.startsAt.startsWith('2026-12-28'),
  )
  assert.equal(second?.fingerprint, first.fingerprint)
  assert.equal(second?.sourcePeriod?.through, '2027-01-02')
})

test('bell profiles apply different sixth-slot times and refuse unknown profiles and parity', async () => {
  const source = await fixtureSource().read({
    group: '243-322',
    mode: 'regular',
  })
  const sourceRoot = object(source.payload)
  const group = object(sourceRoot.group)
  const sixth = () =>
    normalizeSchedule(source, '243-322', 'regular').lessons.find(
      (lesson) => lesson.slot === 6,
    )?.startsAt
  assert.equal(sixth(), '2026-11-24T14:50:00.000Z')
  group.evening = 1
  assert.equal(sixth(), '2026-11-24T15:20:00.000Z')
  group.evening = 2
  assert.equal(sixth(), '2026-11-24T15:30:00.000Z')
  group.evening = 3
  assert.throws(sixth, /unknown_bell_profile/)

  const weekly = await fixtureSource().read({
    group: '261-322',
    mode: 'regular',
  })
  const grid = object(object(weekly.payload).grid)
  object(list(object(grid['1'])['1'])[0]).week = 'odd'
  assert.throws(
    () => normalizeSchedule(weekly, '261-322', 'regular'),
    /unknown_week_pattern/,
  )
})

test('calendar validation rejects impossible days, incomplete rows and duplicate records', async () => {
  assert.throws(() => parseCalendarDate('2026-02-29'), RangeError)
  assert.equal(moscowInstant('2026-09-14'), '2026-09-13T21:00:00.000Z')
  const input = await fixtureSource().read({
    group: '261-322',
    mode: 'regular',
  })
  const grid = object(object(input.payload).grid)
  const rows = list(object(grid['1'])['1'])
  rows.push(rows[0])
  assert.throws(
    () => normalizeSchedule(input, '261-322', 'regular'),
    /ambiguous_duplicate/,
  )
  rows.pop()
  delete object(rows[0]).auditories
  assert.throws(
    () => normalizeSchedule(input, '261-322', 'regular'),
    /invalid_structure/,
  )
})

test('approved file adapter rejects the real anonymized fixtures', async () => {
  const path = fileURLToPath(
    new URL(
      '../fixtures/university/group-261-322-weekly.json',
      import.meta.url,
    ),
  )
  await assert.rejects(
    approvedFileSource(path).read({ group: '261-322', mode: 'regular' }),
    /fixture_in_approved_input/,
  )
  const sample = await fixtureSource().read({
    group: '261-322',
    mode: 'regular',
  })
  assert.throws(
    () =>
      normalizeSchedule(
        { ...sample, provenance: 'approved' },
        '261-322',
        'regular',
      ),
    /incomplete_grid/,
  )
})

test('catalog uses the confirmed route without special headers and checks HTTP, MIME and JSON', async () => {
  const get =
    (response: Response): typeof fetch =>
    async (input, init) => {
      assert.equal(input, 'https://rasp.dmami.ru/groups-list.json')
      assert.equal(init?.redirect, 'error')
      assert.ok(init?.signal)
      assert.equal(new Headers(init?.headers).has('Referer'), false)
      return response
    }
  const ok = new UniversityCatalog(
    get(Response.json({ date: '2026-11-22', groups: { '26А-321': false } })),
  )
  assert.deepEqual(await ok.read(), {
    date: '2026-11-22',
    groups: [{ code: '26А-321', flag: false }],
  })
  await assert.rejects(
    new UniversityCatalog(get(new Response('', { status: 503 }))).read(),
    /http_503/,
  )
  await assert.rejects(
    new UniversityCatalog(get(new Response('<html>'))).read(),
    /invalid_content_type/,
  )
  await assert.rejects(
    new UniversityCatalog(get(Response.json({ groups: [] }))).read(),
    /invalid_structure/,
  )
  await assert.rejects(
    new UniversityCatalog(async () => {
      throw new DOMException('timed out', 'TimeoutError')
    }).read(),
    /network_timeout/,
  )
})
