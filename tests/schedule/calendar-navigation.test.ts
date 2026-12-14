import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addCalendarDays, isoWeekday } from '../../src/shared/lib/moscow-date.ts'
import { moscowDay } from '../../src/shared/lib/student-date.ts'
import { nextMinuteDelay, scheduleDateParam } from '../../src/shared/lib/calendar-navigation.ts'

test('Today follows the Moscow Sunday-to-Monday boundary without pinning the URL', () => {
  const before = new Date('2026-12-13T20:59:59.500Z')
  const after = new Date(before.getTime() + nextMinuteDelay(before.getTime()))
  assert.equal(nextMinuteDelay(before.getTime()), 510)
  assert.equal(moscowDay(before), '2026-12-13')
  assert.equal(moscowDay(after), '2026-12-14')
  assert.equal(scheduleDateParam('2026-12-13', before), null)
  assert.equal(scheduleDateParam('2026-12-14', after), null)
  assert.equal(scheduleDateParam('2026-12-13', after), '2026-12-13')
  for (const [day, monday] of [['2026-12-13', '2026-12-07'], ['2026-12-14', '2026-12-14']]) {
    assert.equal(addCalendarDays(day!, 1 - isoWeekday(day!)), monday)
  }
})

test('explicit dates remain pinned and the next clock tick is aligned', () => {
  const date = new Date('2026-12-13T20:00:00Z')
  assert.equal(scheduleDateParam('2026-12-20', date), '2026-12-20')
  assert.equal(nextMinuteDelay(date.getTime()), 60_010)
  assert.equal(nextMinuteDelay(date.getTime() + 59_999), 11)
})
