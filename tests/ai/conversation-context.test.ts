import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { AssistantMetadata } from '../../src/shared/lib/assistant-response.ts'
import { mayNeedPrevious, resolveFollowUp } from '../../server/ai/follow-up.ts'
import { createChatStore, type PreviousTurn } from '../../server/ai/store.ts'
import { createStudentIntelligence } from '../../server/ai/student/intelligence.ts'
import { createKnowledgeRetrieval } from '../../server/ai/knowledge/rag.ts'

const now = new Date('2026-11-28T22:30:00Z')
const signal = new AbortController().signal
const url = new URL('https://example.supabase.co')
const week = { date: '2026-11-23', periodEnd: '2026-11-30' }
const schedule = {
  topic: 'schedule',
  date: '2026-11-30',
  periodEnd: '2026-12-01',
  tool: 'get_schedule',
} as const

function previous(
  context: AssistantMetadata['context'],
  blocks: AssistantMetadata['blocks'] = [],
): PreviousTurn {
  return {
    question: 'Предыдущий вопрос',
    answer: 'Ответ без повторения параметров',
    metadata: { blocks, sources: [], context },
  }
}

test('вторая пара наследует день, а послезавтра выбирает новую дату', () => {
  assert.deepEqual(
    resolveFollowUp('А во сколько вторая?', previous(schedule), now),
    {
      kind: 'schedule',
      intent: {
        name: 'get_schedule',
        args: { start: '2026-11-30', end: '2026-12-01', ordinal: 2 },
      },
    },
  )
  const reference = previous({
    ...schedule,
    lesson: 'lesson-2',
    subject: 'Математика',
    subjects: ['Математика'],
  })
  assert.deepEqual(resolveFollowUp('А какая аудитория?', reference, now), {
    kind: 'schedule',
    intent: {
      name: 'get_schedule',
      args: { start: '2026-11-30', end: '2026-12-01' },
    },
    selection: { id: 'lesson-2', detail: 'location' },
  })
  assert.deepEqual(resolveFollowUp('А послезавтра?', reference, now), {
    kind: 'schedule',
    intent: {
      name: 'get_schedule',
      args: { start: '2026-12-01', end: '2026-12-02' },
    },
  })
  assert.equal(
    resolveFollowUp(
      'А во сколько вторая?',
      previous({ ...schedule, ...week }),
      now,
    )?.kind,
    'schedule',
  )
  assert.deepEqual(
    resolveFollowUp(
      'А во сколько вторая?',
      previous({ ...schedule, ...week }),
      now,
    ),
    { kind: 'schedule', intent: 'clarify' },
  )
  assert.deepEqual(
    resolveFollowUp(
      'А математика?',
      previous({ ...schedule, subjects: ['Математика', 'Программирование'] }),
      now,
    ),
    {
      kind: 'schedule',
      intent: {
        name: 'get_schedule',
        args: { start: '2026-11-30', end: '2026-12-01' },
      },
      selection: { subject: 'Математика' },
    },
  )
})

test('weekday follow-ups keep the exam/free-time mode and never inherit the old day', () => {
  const now = new Date('2026-12-10T12:00:00Z')
  assert(mayNeedPrevious('А следующая среда?'))
  assert.deepEqual(resolveFollowUp('А следующая среда?', previous(schedule), now), {
    kind: 'schedule',
    intent: { name: 'get_schedule', args: { start: '2026-12-16', end: '2026-12-17' } },
  })
  assert.deepEqual(resolveFollowUp('А в эту пятницу?', previous({ ...schedule, tool: 'get_exam_schedule' }), now), {
    kind: 'schedule',
    intent: { name: 'get_exam_schedule', args: { start: '2026-12-11', end: '2026-12-12' } },
  })
  assert.deepEqual(resolveFollowUp('А следующая среда?', previous({ ...schedule, topic: 'free_time' }), now), {
    kind: 'schedule',
    intent: { name: 'get_free_time', args: { start: '2026-12-16', end: '2026-12-17' } },
  })
  assert.equal(resolveFollowUp('А следующая среда?', undefined, now)?.kind, 'clarify')
})

test('ссылка на корпус использует сохранённый код, список корпусов требует уточнения', () => {
  assert.deepEqual(
    resolveFollowUp(
      'А как туда добраться?',
      previous({ topic: 'campus', campus: 'pk' }),
      now,
    ),
    {
      kind: 'student',
      input: {
        campus: {
          name: 'get_campus_details',
          query: 'pk',
          all: false,
          travelTime: false,
        },
      },
    },
  )
  const blocks = [
    { type: 'campus', title: 'Корпус 1' },
    { type: 'campus', title: 'Корпус 2' },
  ] as const
  assert.equal(
    resolveFollowUp(
      'А как туда добраться?',
      previous({ topic: 'campus' }, [...blocks]),
      now,
    )?.kind,
    'clarify',
  )
})

test('уточнение справки повторно читает только опубликованный документ по ID', async (t) => {
  const context = previous({
    topic: 'document',
    document: 'enrollment-certificate',
  })
  for (const query of ['А можно подробнее?', 'Где её заказать?']) {
    assert(mayNeedPrevious(query))
    assert.deepEqual(resolveFollowUp(query, context, now), {
      kind: 'document',
      reference: { id: 'enrollment-certificate' },
    })
  }
  t.mock.method(
    globalThis,
    'fetch',
    async (input: URL | string | Request, init: RequestInit) => {
      const request = new URL(input instanceof Request ? input.url : input)
      assert.equal(request.pathname, '/rest/v1/knowledge_documents')
      assert.equal(request.searchParams.get('id'), 'eq.enrollment-certificate')
      assert.equal(
        new Headers(init.headers).get('authorization'),
        'Bearer student-jwt',
      )
      return Response.json([
        {
          id: 'enrollment-certificate',
          title: 'Справка об обучении',
          verified_on: '2026-11-29',
          published_at: '2026-11-29T00:00:00Z',
          source_id: 'mfc',
          source_title: 'МФЦ',
          source_url: 'https://mospolytech.ru/',
          answer: {
            summary: 'Свежая инструкция',
            steps: [
              'Закажите в личном кабинете.',
              'Приходите с удостоверением.',
            ],
          },
        },
      ])
    },
  )
  const retrieved = await createKnowledgeRetrieval(url, 'sb_publishable_mock')(
    'student-jwt',
    'Где её заказать?',
    signal,
    { id: 'enrollment-certificate' },
  )
  assert.match(retrieved?.text ?? '', /Свежая инструкция/)
  assert.match(retrieved?.text ?? '', /Закажите в личном кабинете/)
  assert.doesNotMatch(retrieved?.text ?? '', /Приходите|Госуслуг/)
  assert.equal(retrieved?.metadata.context.document, 'enrollment-certificate')
})

test('English task follow-ups preserve the period and clarify ambiguous references', () => {
  const earlier = previous({ topic: 'tasks', ...week, taskIds: ['first', 'second'] })
  assert.deepEqual(resolveFollowUp('And the urgent ones?', earlier, now, 'en'), {
    kind: 'student',
    input: {
      task: { name: 'get_tasks', filter: 'urgent' },
      scope: { start: week.date, end: week.periodEnd },
    },
  })
  assert.deepEqual(resolveFollowUp('When is it due?', earlier, now, 'en'), {
    kind: 'clarify',
    text: 'Which task do you mean?',
  })
})

test('срочные и просроченные задачи перечитываются внутри предыдущего периода; ссылка на одну задачу требует однозначности', async (t) => {
  const earlier = previous({
    topic: 'tasks',
    ...week,
    taskIds: ['first', 'second'],
    tool: 'get_upcoming_deadlines',
    filter: 'week',
  })
  for (const [question, name] of [
    ['А какие самые срочные?', 'get_tasks'],
    ['А что уже просрочено?', 'get_overdue_tasks'],
  ]) {
    const result = resolveFollowUp(question ?? '', earlier, now)
    assert(result?.kind === 'student' && 'task' in result.input)
    assert.equal(result.input.task.name, name)
    assert.deepEqual(result.input.scope, {
      start: week.date,
      end: week.periodEnd,
    })
  }
  assert.equal(
    resolveFollowUp('А какой у неё срок?', earlier, now)?.kind,
    'clarify',
  )
  const follow = resolveFollowUp('Покажи вторую задачу', earlier, now)
  assert(follow?.kind === 'student' && 'task' in follow.input)
  assert.equal(follow.input.scope?.id, 'second')
  const requests: URL[] = []
  t.mock.method(
    globalThis,
    'fetch',
    async (input: URL | string | Request, init: RequestInit) => {
      const request = new URL(input instanceof Request ? input.url : input)
      requests.push(request)
      assert.equal(request.searchParams.get('owner_id'), 'eq.current-owner')
      assert.equal(
        new Headers(init.headers).get('authorization'),
        'Bearer student-jwt',
      )
      return Response.json([])
    },
  )
  let calls = 0
  const chat = createStudentIntelligence(
    url,
    'sb_publishable_mock',
    {
      async selectFunction() {
        calls++
        return undefined
      },
    },
    'mock',
  )
  const filter = resolveFollowUp('А какие самые срочные?', earlier, now)
  assert(filter?.kind === 'student')
  await chat(
    'current-owner',
    'student-jwt',
    'А какие самые срочные?',
    signal,
    filter.input,
  )
  assert.deepEqual(requests[0]?.searchParams.getAll('due_at'), [
    'gte.2026-11-22T21:00:00.000Z',
    'lt.2026-11-29T21:00:00.000Z',
  ])
  await chat(
    'current-owner',
    'student-jwt',
    'Покажи вторую задачу',
    signal,
    follow.input,
  )
  assert.equal(requests[1]?.searchParams.get('id'), 'eq.second')
  assert.equal(calls, 2)
})

test('новая явная тема и новый чат не наследуют прежние ссылки', () => {
  const earlier = previous({ topic: 'campus', campus: 'pk' })
  assert.equal(
    resolveFollowUp('А как получить справку об обучении?', earlier, now),
    undefined,
  )
  assert.equal(
    resolveFollowUp('А какие у меня завтра пары?', earlier, now),
    undefined,
  )
  assert.equal(
    resolveFollowUp('А как туда добраться?', undefined, now)?.kind,
    'clarify',
  )
  assert.equal(resolveFollowUp('А завтра?', previous({}), now)?.kind, 'clarify')
})

test('перечтение хранилища восстанавливает контекст только в своём чате и у своего владельца', async (t) => {
  const taskDraft = { title: 'Private draft', priority: 'high', dueAt: null, needsDate: true }
  const chat = {
    chatId: 'my-chat',
    newChat: false,
    userMessageId: 'current',
    attemptId: 'attempt',
  }
  let completed = true
  t.mock.method(globalThis, 'fetch', async (input: URL | string | Request) => {
    const request = new URL(input instanceof Request ? input.url : input)
    assert.equal(request.pathname, '/rest/v1/chat_messages')
    assert.match(request.searchParams.get('select') ?? '', /chats!inner/)
    assert.equal(request.searchParams.get('limit'), '4')
    if (
      request.searchParams.get('chat_id') !== 'eq.my-chat' ||
      request.searchParams.get('chats.owner_id') !== 'eq.my-owner'
    )
      return Response.json([])
    return Response.json([
      {
        id: 'pending',
        role: 'assistant',
        status: 'pending',
        reply_to: 'current',
      },
      { id: 'current', role: 'user', content: 'А во сколько вторая?' },
      {
        id: 'previous-answer',
        role: 'assistant',
        status: completed ? 'completed' : 'interrupted',
        content: 'Время в карточке.',
        reply_to: 'previous-question',
        assistant_metadata: { blocks: [], sources: [], context: { ...schedule, taskClarification: 'date', taskDraft } },
      },
      {
        id: 'previous-question',
        role: 'user',
        content: 'Какие у меня завтра пары?',
      },
    ])
  })
  const store = () =>
    createChatStore({
      supabaseUrl: url,
      secretKey: 'sb_secret_mock',
      dailyLimits: { owner: 100, team: 30, student: 10 },
      globalDailyLimit: 100,
      globalTokenLimit: 3_100_000,
      tokenReservation: 30_720,
      chatLimit: 50,
      messageLimit: 200,
      contextLimit: 20,
    })
  const first = await store().previous?.('my-owner', chat, signal)
  const restored = await store().previous?.('my-owner', chat, signal)
  assert.deepEqual(restored, first)
  assert.deepEqual(restored?.metadata?.context.taskDraft, taskDraft)
  assert.equal(restored?.question, 'Какие у меня завтра пары?')
  assert.equal(restored?.answer, 'Время в карточке.')
  assert.equal(
    resolveFollowUp('А во сколько вторая?', restored, now)?.kind,
    'schedule',
  )
  assert.equal(
    await store().previous?.(
      'my-owner',
      { ...chat, chatId: 'other-chat' },
      signal,
    ),
    undefined,
  )
  assert.equal(await store().previous?.('other-owner', chat, signal), undefined)
  assert.equal(
    await store().previous?.(
      'my-owner',
      { ...chat, userMessageId: 'missing' },
      signal,
    ),
    undefined,
  )
  completed = false
  assert.equal(await store().previous?.('my-owner', chat, signal), undefined)
})
