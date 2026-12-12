import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readAssistantMetadata } from '../../src/shared/lib/assistant-response.ts'
import {
  campusAnswer,
  campusIntent,
  findCampuses,
} from '../../server/ai/student/campuses.ts'
import { taskIntent } from '../../server/ai/student/tasks.ts'
import { createStudentIntelligence } from '../../server/ai/student/intelligence.ts'

test('поиск задачи сохраняет явно заданное название и включает выполненные задачи', () => {
  assert.deepEqual(taskIntent('найди задачу «отчёт по сетям»'), {
    name: 'get_tasks',
    filter: 'all',
    search: 'отчёт по сетям',
  })
})

function intent(query: string) {
  const result = campusIntent(query)
  assert(result)
  return result
}

test('поиск корпусов понимает названия, адреса, словоформы и обозначения', () => {
  for (const [query, code] of [
    ['где находится корпус на павла корчагина', 'pk'],
    ['как добраться до корпуса на большой семеновской', 'bs'],
    ['где находится автозаводская', 'av'],
    ['москва, ул. павла корчагина, 22', 'pk'],
    ['найди корпус пк', 'pk'],
    ['где корпус ав-201', 'av'],
    ['пряниш', 'pr'],
  ])
    assert.equal(findCampuses(query ?? '')[0]?.code, code)
  const match = campusAnswer(intent('где находится корпус на павла корчагина?'))
  const restored = readAssistantMetadata(
    JSON.parse(JSON.stringify(match.metadata)),
  )
  assert.match(restored?.blocks[0]?.summary ?? '', /Корчагина, 22/)
  const { mapHref, routeHref, summary } = restored?.blocks[0] ?? {}
  assert(mapHref && routeHref && summary)
  assert.equal(new URL(mapHref).origin, 'https://yandex.ru')
  assert.equal(new URL(mapHref).searchParams.get('text'), summary)
  assert.equal(new URL(routeHref).searchParams.get('rtext'), '~55.819732,37.663565')
  assert.equal(new URL(routeHref).searchParams.get('rtt'), 'mt')
  const oldCard = readAssistantMetadata({
    blocks: [
      {
        type: 'campus',
        title: 'Корпус',
        mapHref:
          'https://www.google.com/maps/search/?api=1&query=' +
          encodeURIComponent(summary),
        routeHref:
          'https://www.google.com/maps/dir/?api=1&destination=' +
          encodeURIComponent(summary),
      },
    ],
    sources: [],
  })
  assert.equal(oldCard?.blocks[0]?.mapHref, mapHref)
  assert.equal(oldCard?.blocks[0]?.routeHref, routeHref)
  assert.equal(restored?.blocks[0]?.href, '/navigation')
  const untrusted = readAssistantMetadata({
    blocks: [
      {
        type: 'campus',
        title: 'Корпус',
        routeHref: 'https://example.org/maps/dir/',
        mapHref: 'javascript:alert(1)',
      },
    ],
    sources: [],
  })
  assert.equal(untrusted?.blocks[0]?.routeHref, undefined)
  assert.equal(untrusted?.blocks[0]?.mapHref, undefined)
})

test('кампусы запрашивают уточнение при неоднозначности и не выдумывают отсутствующий адрес', () => {
  assert.match(campusAnswer(intent('покажи адрес корпуса')).text, /Уточни/)
  assert.match(
    campusAnswer(intent('где находится корпус 16?')).text,
    /несколько корпусов/,
  )
  assert.match(
    campusAnswer(intent('где находится корпус на лунной?')).text,
    /не нашлось/,
  )
  assert.equal(
    campusAnswer(intent('какие есть учебные корпуса?')).metadata?.blocks.length,
    8,
  )
  assert.equal(campusIntent('где следующая пара по расписанию?'), undefined)
})

test('запросы о личных задачах учитывают срок, статус, фильтры и не перехватывают срочную справку', () => {
  assert.deepEqual(taskIntent('что нужно сдать сегодня'), {
    name: 'get_upcoming_deadlines',
    range: 'today',
  })
  assert.deepEqual(taskIntent('что нужно сдать завтра'), {
    name: 'get_upcoming_deadlines',
    range: 'tomorrow',
  })
  assert.deepEqual(taskIntent('какие дедлайны на этой неделе'), {
    name: 'get_upcoming_deadlines',
    range: 'week',
  })
  assert.deepEqual(taskIntent('что я просрочил'), { name: 'get_overdue_tasks' })
  assert.deepEqual(taskIntent('есть ли у меня срочные задачи'), {
    name: 'get_tasks',
    filter: 'urgent',
  })
  assert.deepEqual(taskIntent('задачи без дедлайна'), {
    name: 'get_tasks',
    filter: 'undated',
  })
  assert.equal(taskIntent('срочно нужна справка об обучении'), undefined)
})

test('чтение личных задач использует подтверждённого владельца и JWT, игнорирует пользовательский ID от модели', async (t) => {
  const queries: URL[] = []
  const past = new Date(Date.now() - 3600000).toISOString()
  t.mock.method(
    globalThis,
    'fetch',
    async (input: URL | string | Request, init: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : input)
      queries.push(url)
      assert.equal(url.pathname, '/rest/v1/tasks')
      assert.equal(url.searchParams.get('owner_id'), 'eq.verified-owner')
      assert.equal(
        new Headers(init.headers).get('authorization'),
        'Bearer verified-jwt',
      )
      assert.equal(url.searchParams.get('status'), 'eq.pending')
      const row = {
        id: 'item',
        title: 'Сдать отчёт',
        status: 'pending',
        priority: 'high',
        due_at: past,
      }
      if (url.searchParams.get('due_at') === 'is.null')
        return Response.json([{ ...row, due_at: null }])
      if (url.searchParams.get('due_at')?.startsWith('lte.'))
        return Response.json([row])
      return Response.json([])
    },
  )
  let calls = 0
  const engine = createStudentIntelligence(
    new URL('https://project.supabase.co'),
    'sb_publishable_mock',
    {
      async selectFunction(_model, tools, prompt) {
        calls++
        assert(
          !prompt.includes('verified-owner') &&
            !prompt.includes('verified-jwt'),
        )
        assert(tools.some((tool) => tool.name === 'get_overdue_tasks'))
        return { name: 'get_overdue_tasks', args: { user_id: 'foreign-owner' } }
      },
    },
    'mock',
  )
  const run = (prompt: string) =>
    engine(
      'verified-owner',
      'verified-jwt',
      prompt,
      new AbortController().signal,
    )
  const overdue = await run('Что я просрочил?')
  assert.match(
    overdue?.metadata?.blocks[0]?.items?.[0]?.detail ?? '',
    /Высокий.*Просрочена/,
  )
  const undated = await run('Покажи задачи без срока')
  assert.match(
    undated?.metadata?.blocks[0]?.items?.[0]?.detail ?? '',
    /Без срока/,
  )
  const empty = await run('Что нужно сдать завтра?')
  assert.match(empty?.text ?? '', /нет активных задач/)
  const until = queries.at(-1)?.searchParams.getAll('due_at')
  assert.match(until?.[0] ?? '', /^gte\.\d{4}-\d{2}-\d{2}T21:00:00\.000Z$/)
  assert.match(until?.[1] ?? '', /^lt\.\d{4}-\d{2}-\d{2}T21:00:00\.000Z$/)
  assert.equal(calls, 3)
  assert.equal(queries.length, 3)
  const restored = readAssistantMetadata(
    JSON.parse(JSON.stringify(overdue?.metadata)),
  )
  assert.equal(restored?.blocks[0]?.href, '/tasks?view=overdue')
})
