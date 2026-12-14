import assert from 'node:assert/strict'
import { test } from 'node:test'
import { scheduleIntent } from '../../server/ai/schedule/intent.ts'
import { isScheduleDateOnly } from '../../server/ai/schedule/dates.ts'
import { isScheduleHref, scheduleHref } from '../../src/shared/lib/schedule-link.ts'

const now = new Date('2026-12-10T12:00:00Z')

test('colloquial dates, explicit ranges and clock ranges never fall back to today', () => {
  for (const question of ['Какие пары завтра?', 'кагда у миня пара завтра', 'расп завтра']) {
    assert.deepEqual(scheduleIntent(question, new Date('2026-12-30T21:00:00Z')), {
      name: 'get_schedule', args: { start: '2027-01-01', end: '2027-01-02' },
    })
  }
  for (const [question, start, end] of [
    ['Что у меня в эту пятницу?', '2026-12-11', '2026-12-12'],
    ['Что у меня в следующую среду?', '2026-12-16', '2026-12-17'],
    ['Расписание на следующие 30 дней', '2026-12-10', '2027-01-09'],
    ['Пары с 2026-12-29 по 2027-01-02', '2026-12-29', '2027-01-03'],
    ['Пары с 29 декабря по 2 января', '2026-12-29', '2027-01-03'],
  ] as const) {
    assert.deepEqual(scheduleIntent(question, now), { name: 'get_schedule', args: { start, end } })
  }
  for (const question of ['Пары с 25:00 до 29:00', 'Пары с 16:00 до 09:00', 'Пары с 31.12 по 30.12']) {
    assert.equal(scheduleIntent(question, now), 'clarify')
  }
  assert.deepEqual(scheduleIntent('Пары с 09:00 до 11:30', now), {
    name: 'get_schedule', args: { start: '2026-12-10', end: '2026-12-11', hours: { start: '09:00', end: '11:30' } },
  })
})

test('qualified weekdays use Moscow calendar weeks, not today or lesson ordinals', () => {
  for (const [query, start, end] of [
    ['Какие пары в этот четверг?', '2026-12-10', '2026-12-11'],
    ['Какие пары на следующую среду?', '2026-12-16', '2026-12-17'],
    ['Следующая среда пары', '2026-12-16', '2026-12-17'],
    ['Вторник пары', '2026-12-15', '2026-12-16'],
    ['Какие пары в пятницу?', '2026-12-11', '2026-12-12'],
    ['Что у меня в среду следующей недели?', '2026-12-16', '2026-12-17'],
    ['Какие пары в прошлую среду?', '2026-12-02', '2026-12-03'],
    ['Расписание на следующей неделе', '2026-12-14', '2026-12-21'],
    ['Пары через 2 дня', '2026-12-12', '2026-12-13'],
    ['Пары послезавтра', '2026-12-12', '2026-12-13'],
    ['Расписание на завтрашний день', '2026-12-11', '2026-12-12'],
  ]) {
    assert.deepEqual(scheduleIntent(query ?? '', now), {
      name: 'get_schedule', args: { start, end },
    }, query)
  }
  assert.deepEqual(scheduleIntent('Когда первая пара в следующую среду?', now), {
    name: 'get_schedule',
    args: { start: '2026-12-16', end: '2026-12-17', ordinal: 1 },
  })
})

test('explicit dates override an old lesson context and cross the Moscow year boundary', () => {
  const previous = {
    topic: 'schedule' as const,
    date: '2026-12-01',
    periodEnd: '2026-12-08',
  }
  assert.deepEqual(scheduleIntent('А следующая среда?', now, previous), {
    name: 'get_schedule', args: { start: '2026-12-16', end: '2026-12-17' },
  })
  assert.deepEqual(scheduleIntent('А вторая пара в этот четверг?', now, previous), {
    name: 'get_schedule', args: { start: '2026-12-10', end: '2026-12-11', ordinal: 2 },
  })
  assert.equal(scheduleIntent('А во сколько вторая?', now, previous), 'clarify')
  assert.deepEqual(scheduleIntent('Расписание завтра', new Date('2026-12-30T21:30:00Z')), {
    name: 'get_schedule', args: { start: '2027-01-01', end: '2027-01-02' },
  })
  assert.deepEqual(scheduleIntent('Расписание на следующую среду', new Date('2026-12-31T12:00:00Z')), {
    name: 'get_schedule', args: { start: '2027-01-06', end: '2027-01-07' },
  })
  assert.deepEqual(scheduleIntent('Экзамены в следующую среду', now), {
    name: 'get_exam_schedule', args: { start: '2026-12-16', end: '2026-12-17' },
  })
  for (const query of ['А следующая среда?', 'в эту пятницу', 'на следующей неделе', '18 декабря 2026', '31.12.2026'])
    assert(isScheduleDateOnly(query), query)
})

test('ambiguous and impossible requested periods do not fall back to today', () => {
  for (const query of [
    'Пары в четверг или пятницу',
    'Расписание 31.02',
    'Пары на 2026-02-29',
    'Пары завтра и послезавтра',
    'Какие пары на выходных?',
    'Пары через неделю',
    'Расписание на следующую неделю, первая пара',
  ]) assert.equal(scheduleIntent(query, now), 'clarify', query)
  assert.equal(scheduleIntent('Как подготовиться к первой сессии?', now), undefined)
})

test('schedule links accept only the canonical path and valid ISO dates', () => {
  assert.equal(scheduleHref('2026-12-16'), '/schedule?date=2026-12-16')
  assert.equal(scheduleHref('2026-02-29'), '/schedule')
  assert(isScheduleHref('/schedule'))
  assert(isScheduleHref('/schedule?date=2028-02-29'))
  for (const href of [
    '/schedule?date=2026-02-29', '/schedule?date=2026-12-16&other=1',
    '/schedule?date=2026-12-16#anchor', '//evil.example/schedule',
    '/schedule?date=2026-12-16&date=2026-12-17', '/schedule?date=0000-01-01',
    '/schedule?date=%32%30%32%36-12-16',
  ]) assert.equal(isScheduleHref(href), false, href)
})
