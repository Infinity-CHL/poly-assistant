import assert from 'node:assert/strict'
import { test } from 'node:test'
import { semesterEvents, smartDay, tasksForSubject } from '../../src/shared/lib/smart-day.ts'

const now = Date.parse('2026-12-10T21:15:00Z')
const day = '2026-12-11'
const scope = { period_start: day, period_end: '2026-12-12', last_synced_at: '2026-12-10T15:00:00Z' }
const lesson = (id: string, start: string, end: string, location_label = 'ПК101') => ({
  id, starts_at: day + 'T' + start + ':00+03:00', ends_at: day + 'T' + end + ':00+03:00',
  subject_name: id, status: 'scheduled' as const, audience: 'group' as 'group' | 'subgroups' | 'unknown',
  subgroup_ids: [] as string[], in_session: false, location_label, lesson_type: 'Лекция',
})
const task = (id: string, due_at: string | null, owner_id = 'me') => ({
  id, owner_id, due_at, status: 'pending' as const, priority: 'normal', title: id,
})

test('Moscow day orders dated tasks and lessons and preserves owner isolation', () => {
  const data = smartDay({
    day, now, owner: 'me', scopes: [scope],
    rows: [lesson('second', '11:00', '12:00'), lesson('first', '09:00', '10:00')],
    tasks: [
      task('before-midnight', '2026-12-10T20:59:00Z'),
      task('after-midnight', '2026-12-10T21:10:00Z'),
      task('foreign', '2026-12-11T08:01:00Z', 'other'),
      task('between', '2026-12-11T07:05:00Z'),
      task('no-date', null),
      { ...task('done', '2026-12-11T07:10:00Z'), status: 'completed' },
    ],
  })
  assert.deepEqual(data.agenda.map((item) => item.kind === 'task' ? item.task.id : item.lesson.row.id),
    ['after-midnight', 'first', 'between', 'second'])
  assert.deepEqual(data.overdue.map((item) => item.id), ['before-midnight', 'after-midnight'])
  assert.equal(data.next?.row.id, 'first')
  assert.deepEqual(data.upcomingDeadlines.map((item) => item.id), ['between'])
})

test('windows merge overlaps, respect subgroup, distinguish breaks and flag known campus changes', () => {
  const rows = [
    lesson('class', '09:00', '10:30'),
    { ...lesson('long overlap', '10:00', '11:00'), audience: 'subgroups' as const, subgroup_ids: ['mine'] },
    { ...lesson('foreign subgroup', '11:25', '11:55'), audience: 'subgroups' as const, subgroup_ids: ['other'] },
    lesson('after the gap', '11:30', '12:30', 'А110'),
    lesson('after the break', '12:45', '13:45', 'А110'),
  ]
  const input = { day, owner: 'me', now, rows, scopes: [scope], campus: (label: string) => label.replace(/\d+/g, '') }
  const result = smartDay({ ...input, subgroup: 'mine' })
  assert.deepEqual(result.windows.map(({ minutes, travel }) => [minutes, travel]), [[30, true]])
  assert.deepEqual(result.breaks.map(({ minutes }) => minutes), [15])
  assert.equal(smartDay(input).uncertain, true)
  assert.deepEqual(smartDay(input).windows, [])
})

test('stale, unavailable and malformed schedule never yields a confirmed window', () => {
  const rows = [lesson('first', '09:00', '10:00'), lesson('second', '11:00', '12:00')]
  const base = { owner: 'me', day, now }
  assert.equal(smartDay({ ...base, rows: [], scopes: [scope] }).state, 'confirmed')
  assert.equal(smartDay({ ...base, scopes: [scope] }).state, 'unconfirmed')
  assert.equal(smartDay({ ...base, rows }).state, 'unconfirmed')
  const old = smartDay({ ...base, rows, scopes: [{ ...scope, last_synced_at: '2026-12-01T22:00:00Z' }] })
  assert.equal(old.state, 'stale')
  assert.equal(old.lessons.length, 2)
  assert.deepEqual(old.windows, [])
  const malformed = smartDay({ ...base, rows: [...rows, { ...lesson('invalid', '08:00', '09:00'), ends_at: null }], scopes: [scope] })
  assert(malformed.uncertain)
  assert.deepEqual(malformed.windows, [])
})

test('semester uses published assessments and explicit task-title associations only', () => {
  const exam = { ...lesson('Физика', '09:00', '10:00'), in_session: true, lesson_type: 'Экзамен' }
  const credit = { ...lesson('Теория', '15:00', '16:00'), in_session: true, lesson_type: 'Зачёт' }
  const consultation = { ...exam, id: 'consultation', lesson_type: 'Консультация' }
  const events = semesterEvents([consultation, exam, credit], undefined, now)
  assert.deepEqual(events.map((event) => [event.row.id, event.days]), [['Физика', 0], ['Теория', 0]])
  assert.deepEqual(tasksForSubject([
    { ...task('mine', null), title: 'Подготовиться — Физика' },
    { ...task('foreign', null, 'other'), title: 'Подготовиться — Физика' },
    { ...task('ambiguous', null), title: 'Прочитать учебник по физике' },
  ], 'me', 'Физика').map((item) => item.id), ['mine'])
})
