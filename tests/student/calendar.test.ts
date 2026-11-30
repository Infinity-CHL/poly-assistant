import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  calendarWeeks,
  shiftCalendarMonth,
} from '../../src/shared/lib/calendar-month.ts'
import { moscowDay } from '../../src/shared/lib/student-date.ts'
import {
  lessonGaps,
  lessonTiming,
} from '../../src/widgets/schedule/model/lesson-timing.ts'

test('calendar starts on Monday, clamps leap dates and crosses years', () => {
  const weeks = calendarWeeks('2026-01-21')
  assert.deepEqual(weeks[0], [
    '2025-12-29',
    '2025-12-30',
    '2025-12-31',
    '2026-01-01',
    '2026-01-02',
    '2026-01-03',
    '2026-01-04',
  ])
  assert.equal(shiftCalendarMonth('2024-01-31', 1), '2024-02-29')
  assert.equal(shiftCalendarMonth('2024-02-29', 12), '2025-02-28')
  assert.equal(shiftCalendarMonth('2026-01-18', -1), '2025-12-18')
  assert.equal(moscowDay(new Date('2026-12-01T21:00:00Z')), '2026-12-02')
})

const lesson = (start: string, end: string, status = 'scheduled') => ({
  starts_at: '2026-12-01T' + start + ':00Z',
  ends_at: '2026-12-01T' + end + ':00Z',
  status,
})

test('free windows merge overlaps and ignore cancelled and withdrawn classes', () => {
  const first = lesson('07:00', '08:30')
  assert.deepEqual(
    lessonGaps([
      lesson('10:00', '11:30'),
      first,
      lesson('08:00', '09:00'),
      lesson('09:00', '09:30', 'cancelled'),
      lesson('09:30', '10:00', 'withdrawn'),
    ]),
    [{ start: '2026-12-01T09:00:00.000Z', end: '2026-12-01T10:00:00.000Z' }],
  )
  assert.equal(
    lessonTiming(first, Date.parse('2026-12-01T07:25:00Z'), false),
    'Сейчас',
  )
  assert.equal(
    lessonTiming(first, Date.parse('2026-12-01T06:00:00Z'), true),
    'Ближайшее',
  )
  assert.equal(lessonTiming(first, Date.parse(first.ends_at), true), undefined)
})
