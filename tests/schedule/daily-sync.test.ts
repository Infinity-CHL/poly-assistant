import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  dailyScheduleCutoff,
  syncDailySchedule,
} from '../../server/schedule/daily-sync.ts'

test('the 06:00 Moscow cutoff survives a delayed run and a calendar year boundary', () => {
  for (const [time, expected] of [
    ['2027-01-01T02:59:59Z', '2026-12-31T03:00:00.000Z'],
    ['2027-01-01T03:00:00Z', '2027-01-01T03:00:00.000Z'],
    ['2027-01-01T19:30:00Z', '2027-01-01T03:00:00.000Z'],
    ['2026-12-01T00:00:00Z', '2026-11-30T03:00:00.000Z'],
  ])
    assert.equal(dailyScheduleCutoff(Date.parse(time!)), expected)
})

test('daily synchronization drains bounded batches with one fixed cutoff and stops after failure', async () => {
  const signal = new AbortController().signal
  const now = Date.parse('2027-01-01T03:25:00Z')
  const seen: string[] = []
  assert.equal(
    await syncDailySchedule(
      async (before) => {
        seen.push(before)
        return seen.length < 3 ? 25 : 4
      },
      signal,
      now,
    ),
    54,
  )
  assert.deepEqual(seen, Array(3).fill('2027-01-01T03:00:00.000Z'))

  await assert.rejects(
    syncDailySchedule(async () => 25, signal, now),
    /Исчерпан лимит/,
  )
  await assert.rejects(
    syncDailySchedule(
      async (_, __, fail) => {
        fail()
        return 25
      },
      signal,
      now,
    ),
    /Не удалось обработать/,
  )
  await assert.rejects(
    syncDailySchedule(
      async () => assert.fail('must not fetch after cancellation'),
      AbortSignal.abort(),
      now,
    ),
    { name: 'AbortError' },
  )
})
