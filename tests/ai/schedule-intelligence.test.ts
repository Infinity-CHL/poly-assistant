import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { ScheduleEntry } from '../../src/entities/schedule/api/reader.ts'
import { readAssistantMetadata } from '../../src/shared/lib/assistant-response.ts'
import {
  scheduleIntent,
  validateScheduleArgs,
} from '../../server/ai/schedule/intent.ts'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../../src/shared/api/database.types.ts'
import { createScheduleIntelligence, studentSchedule } from '../../server/ai/schedule/intelligence.ts'
import { runScheduleTool } from '../../server/ai/schedule/tools.ts'

const now = new Date('2026-11-28T22:30:00Z')
const groupId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const subgroupId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const scheduleDate = { start: '2026-11-30', end: '2026-12-01' }
const student = { groupId, group: '261-322' }
const coverage = [
  {
    period_start: '2026-11-29',
    period_end: '2026-12-06',
    last_synced_at: '2026-11-27T00:00:00Z',
    last_changed_at: '2026-11-26T00:00:00Z',
  },
]
const lesson = (
  start: string,
  end: string,
  extra: Partial<ScheduleEntry> = {},
): ScheduleEntry => ({
  id: 'lesson',
  subject_name: 'Математика',
  starts_at: start,
  ends_at: end,
  status: 'scheduled',
  teacher_name: null,
  location_label: 'А-201',
  audience: 'group',
  in_session: false,
  lesson_type: 'Лекция',
  group_id: groupId,
  locations: null,
  room_id: null,
  source_url: 'https://rasp.dmami.ru/',
  subgroup_ids: null,
  subject_id: null,
  synced_at: coverage[0]?.last_synced_at ?? null,
  teachers: null,
  ...extra,
})
const classes = [
  lesson('2026-11-30T06:00:00Z', '2026-11-30T07:30:00Z'),
  lesson('2026-11-30T08:00:00Z', '2026-11-30T10:30:00Z', {
    subject_name: 'Программирование',
  }),
  lesson('2026-11-30T09:40:00Z', '2026-11-30T10:00:00Z', {
    subject_name: 'Другое занятие',
    audience: 'unknown',
  }),
]

test('assistant reads the reserved guest schedule and describes it as sample data in RU and EN', async () => {
  const guestGroup = '7e21ed94-6223-492c-accc-79f15fdfa1e1'
  function client(group: string) {
    return {
      from(table: string) {
        const query = {
          select: () => query,
          eq: () => query,
          abortSignal: () => query,
          maybeSingle: async () => ({
            data: table === 'profiles' ? { group_id: group, subgroup_id: null } : { code: 'DEMO-01' },
          }),
        }
        return query
      },
    } as unknown as SupabaseClient<Database>
  }
  const signal = AbortSignal.timeout(1000)
  assert.equal(await studentSchedule(client(groupId), groupId, signal), undefined)
  const guest = await studentSchedule(client(guestGroup), groupId, signal)
  assert(guest?.demo)
  for (const language of ['ru', 'en'] as const) {
    const reader = {
      async between() { return classes },
      async session() { return [] },
      async next() { return null },
      async coverageRange() { return coverage },
    }
    const result = await runScheduleTool(reader, 'get_schedule', scheduleDate, guest, now, undefined, false, language)
    assert.match(result.text, language === 'en' ? /^Sample schedule/ : /^Демонстрационное расписание/)
    assert.deepEqual(result.metadata?.sources, [])
    assert.match(result.metadata?.blocks[0]?.title ?? '', /DEMO-01/)
  }
})

test('English weekday refers to a single Moscow day, including next-week qualifiers', () => {
  assert.deepEqual(scheduleIntent('What classes do I have on Monday?', now), {
    name: 'get_schedule', args: scheduleDate,
  })
  assert.deepEqual(scheduleIntent('What classes do I have on Wednesday next week?', now), {
    name: 'get_schedule', args: { start: '2026-12-02', end: '2026-12-03' },
  })
})

test('московская дата, неделя и уточнение о второй паре используют текущий диалог', () => {
  assert.deepEqual(scheduleIntent('Какие у меня завтра пары?', now), {
    name: 'get_schedule',
    args: scheduleDate,
  })
  const previous = { date: '2026-11-30', topic: 'schedule' as const }
  assert.deepEqual(scheduleIntent('А завтра?', now, previous), {
    name: 'get_schedule',
    args: scheduleDate,
  })
  assert.deepEqual(scheduleIntent('А послезавтра?', now, previous), {
    name: 'get_schedule',
    args: { start: '2026-12-01', end: '2026-12-02' },
  })
  assert.deepEqual(scheduleIntent('А во сколько вторая пара?', now, previous), {
    name: 'get_schedule',
    args: { ...scheduleDate, ordinal: 2 },
  })
  assert.equal(
    scheduleIntent('А во сколько вторая пара?', now, {
      ...previous,
      periodEnd: '2026-12-07',
    }),
    'clarify',
  )
  assert.deepEqual(scheduleIntent('Какие пары на следующей неделе?', now), {
    name: 'get_schedule',
    args: { start: '2026-11-30', end: '2026-12-07' },
  })
  assert.equal(
    scheduleIntent('Как подготовиться к первой сессии?', now),
    undefined,
  )
  assert.equal(
    validateScheduleArgs({ ...scheduleDate, user_id: 'чужой' }, scheduleDate),
    undefined,
  )
  assert.equal(
    validateScheduleArgs(
      { ...scheduleDate, start: '2026-11-31' },
      scheduleDate,
    ),
    undefined,
  )
})

test('инструменты отличают импорт, пустой день и устаревание, вычисляют окна и выбирают экзамен и ближайшую пару', async () => {
  const reader = {
    between: async () => classes,
    next: async () => classes[0] ?? null,
    session: async () => [
      lesson('2026-11-30T06:00:00Z', '2026-11-30T07:30:00Z', {
        lesson_type: 'Консультация',
      }),
      lesson('2026-11-30T08:00:00Z', '2026-11-30T10:30:00Z', {
        lesson_type: 'Экзамен',
      }),
    ],
    coverageRange: async () => coverage,
  }
  const free = await runScheduleTool(
    reader,
    'get_free_time',
    scheduleDate,
    student,
    now,
  )
  assert.equal(free.metadata?.blocks[0]?.items?.length ?? 0, 0)
  assert.match(free.text, /Не могу подтвердить свободное время/)
  const confirmed = await runScheduleTool(
    { ...reader, between: async () => classes.slice(0, 2) },
    'get_free_time', scheduleDate, student, now,
  )
  assert.equal(confirmed.metadata?.blocks[0]?.items?.length, 1)
  assert.match(confirmed.metadata?.blocks[0]?.items?.[0]?.title ?? '', /10:30–11:00/)
  const exam = await runScheduleTool(
    reader,
    'get_exam_schedule',
    { ...scheduleDate, firstExam: true },
    student,
    now,
  )
  assert.match(exam.text, /Первый экзамен.*11:00/)
  const next = await runScheduleTool(
    reader,
    'get_next_lesson',
    scheduleDate,
    student,
    now,
  )
  assert.match(next.text, /Ближайшее.*09:00.*А-201/)
  assert.doesNotMatch(next.text, /Последняя успешная проверка|Последнее изменение/)
  assert.match(next.metadata?.sources[0]?.url ?? '', /^https:\/\/rasp\.dmami\.ru\//)
  assert.equal(next.metadata?.sources[0]?.description, undefined)
  const restored = readAssistantMetadata(JSON.parse(JSON.stringify(next.metadata)))
  assert.equal(restored?.blocks[0]?.type, 'lesson')
  assert.equal(restored?.blocks[0]?.href, '/schedule?date=2026-11-30')
  assert.equal(free.metadata?.blocks[0]?.href, '/schedule?date=2026-11-30')
  const unsafe = readAssistantMetadata({
    blocks: [{ type: 'schedule', title: 'Пары', href: '/schedule?date=2026-11-31' }],
    sources: [], context: {},
  })
  assert.equal(unsafe?.blocks[0]?.href, undefined)
  const missing = await runScheduleTool(
    { ...reader, between: async () => [], coverageRange: async () => [] },
    'get_schedule',
    scheduleDate,
    student,
    now,
  )
  assert.match(missing.text, /не импортировано/)
  const empty = await runScheduleTool(
    { ...reader, between: async () => [] },
    'get_schedule',
    scheduleDate,
    student,
    new Date('2026-12-10'),
  )
  assert.match(empty.text, /Не могу подтвердить, есть ли занятия в этот период/)
})

test('backend uses scoped schedule queries and validates explicitly requested groups', async (t) => {
  const routes: URL[] = []
  t.mock.method(
    globalThis,
    'fetch',
    async (input: URL | string | Request, options: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : input)
      routes.push(url)
      assert.equal(
        new Headers(options.headers).get('authorization'),
        'Bearer student-jwt',
      )
      switch (url.pathname.split('/').at(-1)) {
        case 'profiles':
          assert.equal(url.searchParams.get('id'), 'eq.owner')
          return Response.json([{ group_id: groupId, subgroup_id: subgroupId }])
        case 'academic_groups':
          return Response.json(url.searchParams.has('code')
            ? url.searchParams.get('code') === 'eq.243-322' ? [{ id: 'another-group' }] : []
            : [{ code: '261-322' }])
        case 'academic_subgroups':
          assert.equal(url.searchParams.get('group_id'), 'eq.' + groupId)
          return Response.json([{ id: subgroupId }])
        case 'schedule_calendar':
          assert.equal(url.searchParams.get('group_id'), 'eq.' + groupId)
          assert.match(url.searchParams.get('or') ?? '', new RegExp(subgroupId))
          return Response.json(classes)
        case 'schedule_sync_scopes':
          return Response.json(coverage)
        default:
          return Response.json({ message: 'missing' }, { status: 404 })
      }
    },
  )
  const assistant = createScheduleIntelligence(
    new URL('https://project.supabase.co'),
    'sb_publishable_mock',
  )
  const answer = await assistant(
    'owner',
    'student-jwt',
    'Покажи расписание на 2026-11-30',
    new AbortController().signal,
  )
  assert.match(answer?.metadata?.blocks[0]?.title ?? '', /261-322/)
  assert(routes.some((url) => url.pathname.endsWith('/schedule_calendar')))
  routes.length = 0
  for (const code of ['999999', '999-999']) {
    const result = await assistant('owner', 'student-jwt', 'Расписание группы ' + code, new AbortController().signal)
    assert.match(result?.text ?? '', /не нашёл эту группу/iu)
  }
  const other = await assistant('owner', 'student-jwt', 'Расписание группы 243-322', new AbortController().signal, undefined, undefined, 'en')
  assert.match(other?.text ?? '', /only show the timetable for your profile group/i)
  assert(routes.some((url) => url.searchParams.get('code') === 'eq.999-999'))
  assert(!routes.some((url) => url.pathname.endsWith('/schedule_calendar')))
})

test('QA-003: метка источника и подтверждение подгруппы студента отображаются отдельно', async () => {
  const row = lesson('2026-11-30T06:00:00Z', '2026-11-30T07:30:00Z', {
    audience: 'unknown',
    subject_name: 'Дисциплина (п/г 2)',
  })
  const reader = {
    between: async () => [row],
    session: async () => [row],
    next: async () => row,
    coverageRange: async () => coverage,
  }
  for (const person of [student, { ...student, subgroupId }]) {
    const result = await runScheduleTool(
      reader,
      'get_schedule',
      scheduleDate,
      person,
      now,
      undefined,
      true,
    )
    const detail = result.metadata?.blocks[0]?.items?.[0]?.detail
    assert.match(JSON.stringify(result.metadata?.blocks), /п\/г 2/)
    assert.doesNotMatch(detail ?? '', /не указана/)
    assert.doesNotMatch(result.text, /источник не указал/)
    assert.match(result.text, /не подтвержден|не удалось подтвердить/i)
    assert.equal(result.facts?.unconfirmed, true)
  }
})
