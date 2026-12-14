import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import {
  crossDomainPlan,
  createCrossDomainTools,
} from '../../server/ai/cross-domain.ts'
import { resolveFollowUp } from '../../server/ai/follow-up.ts'
import { readAssistantMetadata, type AssistantMetadata } from '../../src/shared/lib/assistant-response.ts'
import type { ScheduleEntry } from '../../src/entities/schedule/api/reader.ts'

const now = new Date('2026-11-29T07:00:00Z')
const signal = new AbortController().signal
const url = new URL('https://project.supabase.co')
const owner = 'verified-owner'
const token = 'owner-jwt'
const group = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const subgroup = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const task = {
  owner_id: owner,
  id: 'task',
  title: 'Лабораторная работа',
  status: 'pending',
  priority: 'high',
  due_at: '2026-11-30T08:00:00Z',
}

test('daily briefing reuses scoped readers and keeps RU/EN questions deterministic', async (t) => {
  const { run, other } = scenario(t)
  const en = await run('What are my plans for tomorrow?', 'en')
  assert.match(en?.text ?? '', /Scheduled classes: 2/)
  assert.match(en?.metadata?.blocks.find((block) => block.type === 'free_time')?.items?.[0]?.title ?? '', /10:00–11:30/)
  assert.equal(en?.metadata?.context.tool, 'get_smart_day_briefing')
  const followUp = await run('And when do I have free time?', 'en', en?.metadata?.context)
  assert.equal(followUp?.metadata?.context.date, '2026-11-30')
  assert.match(JSON.stringify(en?.metadata), /Лабораторная работа/)
  assert.match((await run('Что мне нужно сделать сегодня?'))?.text ?? '', /Дедлайны на день/)
  assert.doesNotMatch(JSON.stringify(await other('Какие планы на завтра?')), /Математика|Лабораторная/)
})

test('daily briefing suppresses windows after a failed or stale schedule read', async (t) => {
  const { run } = scenario(t, { stale: true, unavailable: 'tasks' })
  const result = await run('Какие планы на завтра?')
  assert.match(result?.text ?? '', /Занятий в сохранённом расписании/)
  assert.doesNotMatch(result?.text ?? '', /устаревшим/)
  assert.match(result?.text ?? '', /Личные задачи временно недоступны/)
  assert(!result?.metadata?.blocks.some((block) => block.type === 'free_time'))
})

test('briefing separates overdue, upcoming and undated tasks under the authenticated owner', async (t) => {
  const { run, requests } = scenario(t, { tasks: [
    { ...task, title: 'Просроченная лабораторная', due_at: '2026-11-28T21:00:00Z' },
    { ...task, id: 'later', title: 'Предстоящий доклад', due_at: '2026-11-30T08:00:00Z' },
    { ...task, id: 'undated', title: 'Задание без даты', due_at: null },
    { ...task, id: 'done', title: 'Завершённое задание', status: 'completed' },
    { ...task, id: 'foreign', title: 'Чужое задание', owner_id: 'other-owner' },
  ] })
  const result = await run('Какие планы на завтра?')
  const blocks = JSON.stringify(result?.metadata?.blocks)
  assert.match(blocks, /Просроченная лабораторная/)
  assert.match(blocks, /Предстоящий доклад/)
  assert.match(blocks, /Задание без даты/)
  assert.doesNotMatch(blocks, /Завершённое|Чужое/)
  assert(requests.some((url) => url.pathname.endsWith('/tasks') && !url.searchParams.has('or')))
})

test('briefing finds exam dates deterministically and keeps the existing task reader for weekly deadlines', async (t) => {
  const example = {
    ...classes[0], in_session: true, lesson_type: 'Экзамен', subject_name: 'Физика',
    starts_at: '2026-12-01T10:00:00Z', ends_at: '2026-12-01T11:00:00Z',
  }
  const { run } = scenario(t, { schedule: [example] })
  const exam = await run('When is my next exam?', 'en')
  assert.match(exam?.text ?? '', /Next listed exam: 1 Dec 2026 · 13:00/)
  assert.equal(readAssistantMetadata(exam?.metadata)?.blocks[0]?.href, '/schedule/semester')
  const prep = await run('Что мне подготовить к сессии?')
  assert.match(prep?.text ?? '', /Уточни у преподавателя формат/)
  for (const [question, language] of [['Как подготовиться к первой сессии?', 'ru'], ['How can I prepare for my first exam session?', 'en']] as const) {
    const suggested = await run(question, language)
    assert.equal(suggested?.metadata?.context.tool, 'get_smart_day_briefing')
    assert(suggested?.metadata?.blocks.some((block) => block.href === '/schedule/semester'))
  }
  const week = await run('Какие дедлайны на этой неделе?')
  assert.equal(week?.metadata?.context.date, '2026-11-23')
})
const classes: Partial<ScheduleEntry>[] = [
  {
    id: 'first',
    starts_at: '2026-11-30T06:00:00Z',
    ends_at: '2026-11-30T07:00:00Z',
    status: 'scheduled',
    audience: 'group',
    subject_name: 'Математика',
    location_label: 'ПК-201',
  },
  {
    id: 'second',
    starts_at: '2026-11-30T08:30:00Z',
    ends_at: '2026-11-30T10:00:00Z',
    status: 'scheduled',
    audience: 'group',
    subject_name: 'Физика',
    location_label: 'А-110',
  },
]
const coverage = [
  {
    period_start: '2026-11-29',
    period_end: '2026-12-08',
    last_synced_at: '2026-11-28T10:00:00Z',
  },
]

function scenario(
  t: TestContext,
  options: {
    schedule?: Partial<ScheduleEntry>[]
    tasks?: (Omit<typeof task, 'due_at'> & { due_at: string | null })[]
    unavailable?: 'schedule' | 'tasks' | 'document'
    empty?: boolean
    unknown?: boolean
    missing?: boolean
    stale?: boolean
  } = {},
) {
  t.mock.timers.enable({ apis: ['Date'], now })
  const requests: URL[] = []
  const rows = options.schedule ?? classes
  t.mock.method(
    globalThis,
    'fetch',
    async (input: URL | string | Request, init: RequestInit) => {
      const request = new URL(input instanceof Request ? input.url : input)
      requests.push(request)
      const current = new Headers(init.headers).get('authorization')
      assert(current === 'Bearer ' + token || current === 'Bearer other-jwt')
      const table = request.pathname.split('/').at(-1)
      if (table === 'profiles') {
        const queryOwner = current === 'Bearer ' + token ? owner : 'other-owner'
        assert.equal(request.searchParams.get('id'), 'eq.' + queryOwner)
        return Response.json(
          queryOwner === owner
            ? [
                {
                  group_id: group,
                  subgroup_id: options.unknown ? null : subgroup,
                },
              ]
            : [],
        )
      }
      if (table === 'tasks') {
        const queryOwner = current === 'Bearer ' + token ? owner : 'other-owner'
        assert.equal(request.searchParams.get('owner_id'), 'eq.' + queryOwner)
        assert.equal(request.searchParams.get('status'), 'eq.pending')
        if (options.unavailable === 'tasks')
          return Response.json({ message: 'temporary' }, { status: 503 })
        return Response.json(
          queryOwner === owner && !options.empty ? options.tasks ?? [task] : [],
        )
      }
      assert.equal(current, 'Bearer ' + token)
      if (table === 'academic_groups') {
        assert.equal(request.searchParams.get('id'), 'eq.' + group)
        return Response.json([{ code: '261-322' }])
      }
      if (table === 'academic_subgroups') {
        assert.equal(request.searchParams.get('group_id'), 'eq.' + group)
        return Response.json([{ id: subgroup }])
      }
      assert.equal(request.searchParams.get('group_id'), 'eq.' + group)
      if (table === 'schedule_calendar') {
        if (options.unavailable === 'schedule')
          return Response.json({ message: 'temporary' }, { status: 503 })
        if (!options.unknown)
          assert.match(
            request.searchParams.get('or') ?? '',
            new RegExp(subgroup),
          )
        return Response.json(
          request.searchParams.get('limit') === '1' ? rows.slice(0, 1) : rows,
        )
      }
      if (table === 'schedule_sync_scopes')
        return Response.json(
          options.missing
            ? []
            : options.stale
              ? [{ ...coverage[0], last_synced_at: '2026-11-01T00:00:00Z' }]
              : coverage,
        )
      throw new Error('Unexpected table: ' + table)
    },
  )
  const run = createCrossDomainTools(
    url,
    'sb_publishable_mock',
    async (accessToken) => {
      assert.equal(accessToken, token)
      if (options.unavailable === 'document') throw new Error('offline')
      return {
        text: 'Запрос через МФЦ.',
        metadata: {
          blocks: [
            {
              type: 'document',
              title: 'Справка об обучении',
              summary: 'Запрос через МФЦ',
              href: '/documents',
            },
          ],
          sources: [{ title: 'МФЦ', url: 'https://mospolytech.ru/' }],
          context: { topic: 'document', document: 'enrollment-certificate' },
        },
      }
    },
  )
  return {
    requests,
    run: (query: string, language: 'ru' | 'en' = 'ru', previous?: AssistantMetadata['context']) =>
      run(owner, token, query, signal, language, previous),
    other: (query: string) => run('other-owner', 'other-jwt', query, signal),
  }
}

test('составные намерения распознают повестку, корпуса, окна для задач и справок', () => {
  for (const [query, mode] of [
    ['Что меня ждёт завтра?', 'agenda'],
    ['Что у меня сегодня по учёбе?', 'agenda'],
    ['Помоги спланировать завтрашний день.', 'agenda'],
    ['Какие у меня пары и дедлайны на неделе?', 'agenda'],
    ['Когда мне лучше выполнить лабораторную?', 'task_window'],
    ['Успею ли я сделать задание между парами?', 'task_window'],
    ['Где будет моя следующая пара?', 'next_campus'],
    ['Как добраться до корпуса следующей пары?', 'next_campus'],
    ['В каких корпусах у меня завтра занятия?', 'campus_day'],
    ['Нужно ли мне завтра менять корпус?', 'campus_day'],
    ['Когда у меня будет время получить справку?', 'document_window'],
    ['Как получить справку и когда у меня окно?', 'document_window'],
  ])
    assert.equal(crossDomainPlan(query ?? '', now)?.mode, mode, query)
  const tomorrow = crossDomainPlan('Помоги спланировать завтрашний день.', now)
  assert(tomorrow && !('clarify' in tomorrow))
  assert.deepEqual(tomorrow.args, { start: '2026-11-30', end: '2026-12-01' })
  assert.equal(
    crossDomainPlan('Что мне нужно сделать для получения справки?', now),
    undefined,
  )
  assert.equal(
    crossDomainPlan('Создай задачу на завтра между парами', now),
    undefined,
  )
})

test('расписание и дедлайны за московский день используют один вызов и восстанавливают обе карточки и контекст', async (t) => {
  const { run, requests } = scenario(t)
  const result = await run('Что меня ждёт завтра?')
  const metadata = readAssistantMetadata(
    JSON.parse(JSON.stringify(result?.metadata)),
  )
  assert.deepEqual(
    metadata?.blocks.map((block) => block.type),
    ['schedule', 'tasks'],
  )
  assert.match(metadata?.blocks[1]?.items?.[0]?.detail ?? '', /11:00.*Высокий/)
  assert.deepEqual(
    requests
      .find((request) => request.pathname.endsWith('/tasks'))
      ?.searchParams.getAll('due_at'),
    ['gte.2026-11-29T21:00:00.000Z', 'lt.2026-11-30T21:00:00.000Z', 'gt.2026-11-29T07:00:00.000Z'],
  )
  assert.equal(metadata?.context.compound, 'agenda')
  assert.deepEqual(
    resolveFollowUp(
      'А когда у меня будет свободное время?',
      { question: 'Что меня ждёт завтра?', answer: 'Готово', metadata },
      now,
    ),
    {
      kind: 'schedule',
      intent: {
        name: 'get_free_time',
        args: { start: '2026-11-30', end: '2026-12-01' },
      },
    },
  )
})

test('окно для задачи обрезается дедлайном, учитывает указанное время и уточняет неизвестную длительность', async (t) => {
  const { run } = scenario(t)
  const result = await run('Когда мне лучше выполнить лабораторную завтра?')
  assert.match(result?.text ?? '', /Сколько времени тебе понадобится/)
  const window = result?.metadata?.blocks.find(
    (block) => block.type === 'free_time',
  )?.items?.[0]
  assert.match(window?.title ?? '', /10:00–11:00/)
  assert.match(window?.detail ?? '', /60 мин/)
  const another = await run(
    'Успею ли я сделать задание завтра между парами? Нужно 90 минут.',
  )
  assert.match(another?.text ?? '', /не найдено подходящих окон/)
  assert(!another?.metadata?.blocks.some((block) => block.type === 'free_time'))
})

test('ближайшая пара сопоставляется с корпусом, дневной переход вычисляется по расписанию', async (t) => {
  const { run } = scenario(t)
  const next = await run('Как добраться до корпуса следующей пары?')
  assert.match(
    next?.metadata?.blocks.find((block) => block.type === 'campus')?.summary ??
      '',
    /Корчагина, 22/,
  )
  const campus = next?.metadata?.blocks.find((block) => block.type === 'campus')
  assert(campus?.routeHref)
  const route = new URL(campus.routeHref)
  assert.equal(route.origin, 'https://yandex.ru')
  assert.equal(route.searchParams.get('rtext'), '~55.819732,37.663565')
  assert.equal(route.searchParams.get('rtt'), 'mt')
  const day = await run('Нужно ли мне завтра менять корпус?')
  assert.match(day?.text ?? '', /потребуется переход/)
  assert.equal(
    day?.metadata?.blocks.filter((block) => block.type === 'campus').length,
    2,
  )
})

test('для дистанционной пары не строится маршрут, а неподтверждённая подгруппа отмечается', async (t) => {
  const { run } = scenario(t, {
    unknown: true,
    schedule: [
      { ...classes[0], audience: 'unknown', location_label: 'Дистанционно' },
    ],
  })
  const result = await run('Где будет моя следующая пара?')
  assert.match(result?.text ?? '', /дистанционное.*не нужен/)
  assert.match(result?.text ?? '', /Подгруппа не подтверждена/)
  assert(!result?.metadata?.blocks.some((block) => block.type === 'campus'))
})

test('справка и свободное время сохраняются с источником и ограничением по доступности услуги', async (t) => {
  const { run } = scenario(t)
  const result = await run('Как получить справку завтра и когда у меня окно?')
  assert.deepEqual(
    result?.metadata?.blocks.map((block) => block.type),
    ['free_time', 'document'],
  )
  assert.equal(result?.metadata?.context.document, 'enrollment-certificate')
  assert.match(result?.text ?? '', /окно в расписании не подтверждает/)
  assert(result?.metadata?.sources.some((source) => source.title === 'МФЦ'))
})

test('при сбое источника доступны дедлайны, у другого пользователя своё расписание и пустой список', async (t) => {
  const { run, other } = scenario(t, { unavailable: 'schedule' })
  const result = await run('Что меня ждёт завтра?')
  assert.match(result?.text ?? '', /Расписание временно недоступно/)
  assert.deepEqual(
    result?.metadata?.blocks.map((block) => block.type),
    ['tasks'],
  )
  const empty = await other('Что меня ждёт завтра?')
  assert.match(empty?.text ?? '', /нет активных задач/)
  assert.equal(empty?.metadata?.blocks.length, 0)
  assert.doesNotMatch(JSON.stringify(empty), /Лабораторная/)
})

test('отсутствующий импорт отличается от пустых задач и отсутствия занятий', async (t) => {
  const { run } = scenario(t, { empty: true, missing: true, schedule: [] })
  const result = await run('Что меня ждёт завтра?')
  assert.match(
    result?.text ?? '',
    /расписание на этот период не импортировано/i,
  )
  assert.match(result?.text ?? '', /нет активных задач/)
  assert.doesNotMatch(result?.text ?? '', /занятий нет/)
})

test('устаревшее расписание не выдаёт маршрут к ближайшей паре', async (t) => {
  const { run } = scenario(t, { stale: true })
  const result = await run('Где будет моя следующая пара?')
  assert.match(result?.text ?? '', /Подтвердить корпус ближайшей пары по этим данным нельзя/)
  assert(!result?.metadata?.blocks.some((block) => block.type === 'campus'))
})

test('English compound schedule windows use the selected locale and Moscow time', async (t) => {
  const { run } = scenario(t)
  const result = await run('Find a gap between classes tomorrow for my task.', 'en')
  const window = result?.metadata?.blocks.find((block) => block.type === 'free_time')?.items?.[0]
  assert.match(window?.title ?? '', /30 November, 10:00–11:00/)
  assert.match(window?.detail ?? '', /60 min/)
  assert.match(result?.text ?? '', /How long/)
})

test('schedule navigation uses the previous day and verified campuses without a provider call', async (t) => {
  const { run, requests } = scenario(t)
  const context = { topic: 'schedule', tool: 'get_schedule', date: '2026-11-30', periodEnd: '2026-12-01' } as const
  for (const [question, language] of [['Куда ехать?', 'ru'], ['На учёбу', 'ru'], ['Куда завтра ехать на учёбу?', 'ru'], ['Where should I go?', 'en']] as const) {
    const result = await run(question, language, context)
    assert.equal(result?.metadata?.context.date, context.date)
    assert.equal(result?.metadata?.blocks.filter((block) => block.type === 'campus').length, 2)
  }
  const first = await run('В каком корпусе первая пара?', 'ru', context)
  assert.equal(first?.metadata?.blocks.filter((block) => block.type === 'campus').length, 1)
  assert.match(first?.metadata?.blocks.find((block) => block.type === 'campus')?.summary ?? '', /Корчагина, 22/)
  const followup = resolveFollowUp('How do I get there?', {
    question: 'Where is my first class?', answer: first?.text ?? '', metadata: first?.metadata,
  }, now, 'en')
  assert.equal(followup?.kind, 'student')
  assert(requests.some((url) => url.pathname.endsWith('/schedule_calendar') &&
    url.searchParams.get('starts_at') === 'gte.2026-11-29T21:00:00.000Z'))
})

test('an unqualified room or a new chat cannot generate a guessed campus route', async (t) => {
  const { run } = scenario(t, { schedule: classes.map((item) => ({ ...item, location_label: '405' })) })
  const isolated = await run('Куда ехать?')
  assert.match(isolated?.text ?? '', /На какой день/)
  const room = await run('Куда завтра ехать на учёбу?')
  assert.match(room?.text ?? '', /Какую аудиторию проверить/)
  assert(!room?.metadata?.blocks.some((block) => block.type === 'campus'))
})
