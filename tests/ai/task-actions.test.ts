import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import {
  taskCommand,
  taskClarification,
  matchTaskSubjects,
  createTaskActionProposer,
} from '../../server/ai/student/task-actions.ts'
import { readTaskActionRequest } from '../../server/ai/context.ts'
import { readAssistantMetadata } from '../../src/shared/lib/assistant-response.ts'
import type {
  TaskActionDecision,
  TaskActionKind,
  TaskActionValues,
} from '../../src/shared/lib/task-action.ts'

const owner = randomUUID()
const other = randomUUID()
const chat = randomUUID()
const differentChat = randomUUID()
const signal = new AbortController().signal
const base: TaskActionValues = {
  title: 'Лабораторная по программированию',
  priority: 'normal',
  dueAt: null,
  status: 'pending',
}

test('распознаёт команды над задачами и рассчитывает срок по Москве', () => {
  const now = new Date('2026-11-29T20:00:00Z')
  assert.deepEqual(
    taskCommand('Добавь лабораторную по программированию до пятницы.', now)
      ?.patch,
    {
      title: 'лабораторную по программированию',
      dueAt: '2026-12-04T20:59:00.000Z',
      priority: 'normal',
      status: 'pending',
    },
  )
  assert.equal(
    taskCommand('Создай задачу подготовиться к экзамену', now)?.patch.dueAt,
    null,
  )
  assert.equal(
    taskCommand('Перенеси дедлайн лабораторной на понедельник', now)?.patch
      .dueAt,
    '2026-11-30T20:59:00.000Z',
  )
  assert.equal(
    taskCommand('Поставь высокий приоритет этой задаче', now)?.patch.priority,
    'high',
  )
  assert.equal(
    taskCommand('Отметь лабораторную выполненной', now)?.kind,
    'complete_task',
  )
  assert.equal(
    taskCommand('Удали задачу по программированию', now)?.kind,
    'delete_task',
  )
  assert.equal(
    taskCommand('Добавь задачу «Отчёт» до 31.02', now)?.needsDate,
    true,
  )
  assert.equal(taskCommand('Объясни, как удалить задачу'), undefined)
  assert.equal(taskCommand('Закажи справку'), undefined)
})

test('понимает разговорные задачи, динамические сокращения и уточнение срока', () => {
  const cmd = taskCommand('добавь задачу мне нужно сделать лабу по орг')
  assert.equal(cmd?.kind, 'create_task')
  assert.equal(cmd?.patch.title, 'сделать лабу по орг')
  assert.equal(cmd?.needsDate, true)
  assert.equal(taskCommand('Надо сделать лабу по ОРГ')?.kind, 'create_task')
  assert.equal(taskCommand('Нужно ли делать лабу?'), undefined)
  assert.equal(taskCommand('Мне не нужно делать лабу'), undefined)
  assert.equal(taskCommand('Не добавляй задачу'), undefined)
  assert.equal(taskCommand('Добавь задачу мне не нужно делать лабу'), undefined)
  assert.equal(taskCommand('Добавь задачу отчёт без срока')?.needsDate, false)
  const quoted = taskCommand('Добавь задачу «Лабораторная GE» без срока')
  assert.equal(quoted?.patch.title, 'Лабораторная GE')
  assert.equal(quoted?.needsDate, false)
  const literal = taskCommand('Добавь задачу «Отчёт без срока»')
  assert.equal(literal?.patch.title, 'Отчёт без срока')
  assert.equal(literal?.needsDate, true)
  const subjects = ['Основы российской государственности', 'Теория вероятностей']
  assert.deepEqual(matchTaskSubjects('орг', subjects), [subjects[0]])
  assert.deepEqual(matchTaskSubjects('ORG', subjects), [subjects[0]])
  assert.deepEqual(matchTaskSubjects('ТВ', subjects), [subjects[1]])
  assert.deepEqual(matchTaskSubjects('ОРГ', [...subjects, 'Основы рациональной геометрии']), [subjects[0], 'Основы рациональной геометрии'])
  assert.deepEqual(matchTaskSubjects('XYZ', subjects), [])
  const metadata = readAssistantMetadata({
    blocks: [], sources: [],
    context: { taskClarification: 'date', taskDraft: {
      title: 'сделать лабу — ' + subjects[0], priority: 'normal', dueAt: null, needsDate: true,
    } },
  })
  const previous = { question: 'Уточни срок', answer: 'Когда?', metadata }
  const clarified = taskClarification('без срока', previous)
  assert.equal(clarified?.patch.title, 'сделать лабу — ' + subjects[0])
  assert.equal(clarified?.patch.dueAt, null)
  assert.equal(clarified?.needsDate, false)
  const dated = taskClarification('до 2026-12-18', previous)
  assert.equal(dated?.patch.title, 'сделать лабу — ' + subjects[0])
  assert.equal(dated?.patch.dueAt, '2026-12-18T20:59:00.000Z')
  assert.equal(dated?.needsDate, false)
  assert.equal(taskClarification('до 2026-12-18', undefined), undefined)
  assert.equal(taskCommand('Мне нужно сделать лабу по ОРГ')?.kind, 'create_task')
})

test('сохраняет поля черновика при последовательных уточнениях на RU/EN', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-17T12:00:00+03:00') })
  const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail('Unexpected storage request'))
  const propose = createTaskActionProposer(new URL('https://example.invalid'), 'fixture')
  const initial = { kind: 'create_task' as const, target: '', patch: { dueAt: null }, needsDate: true }
  let result = await propose(owner, 'jwt', initial, undefined, signal, 'en')
  assert.equal(result.metadata?.context.taskClarification, 'title')
  const previous = () => ({
    question: 'Add a task',
    answer: result.text,
    metadata: readAssistantMetadata(result.metadata),
  })
  for (const [reply, field] of [
    ['Set the priority to high', 'title'],
    ['Название: Конспект по стажировке', 'date'],
    ['Дисциплина: Теория вероятностей', 'date'],
    ['Deadline: 2026-12-18 at 18:30', undefined],
  ] as const) {
    const turn = previous()
    const command = taskClarification(reply, turn)
    assert(command, reply)
    result = await propose(owner, 'jwt', command, turn, signal, 'en')
    assert.equal(result.metadata?.context.taskClarification, field)
  }

  assert.equal(result.metadata?.taskAction?.state, 'awaiting_confirmation')
  assert.deepEqual(result.metadata?.taskAction?.after, {
    title: 'Конспект по стажировке — Теория вероятностей',
    priority: 'high',
    dueAt: '2026-12-18T15:30:00.000Z',
    status: 'pending',
  })
  assert.equal(fetch.mock.callCount(), 0)
})

test('сохраняет срок и приоритет до выбора неоднозначной дисциплины', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-17T12:00:00+03:00') })
  const subjects = ['Основы российской государственности', 'Основы рациональной геометрии'] as const
  const propose = createTaskActionProposer(new URL('https://example.invalid'), 'fixture')
  let previous = {
    question: 'Добавь задачу сделать лабу по ОРГ',
    answer: 'Уточни дисциплину',
    metadata: readAssistantMetadata({
      blocks: [], sources: [],
      context: { taskClarification: 'subject', subjects, taskDraft: {
        title: 'сделать лабу по ОРГ', priority: 'normal', dueAt: null, needsDate: true,
      } },
    }),
  }
  for (const reply of ['Срок: до 2026-12-18', 'Поставь высокий приоритет']) {
    const command = taskClarification(reply, previous)
    assert(command)
    const result = await propose(owner, 'jwt', command, previous, signal)
    assert.equal(result.metadata?.context.taskClarification, 'subject')
    assert.deepEqual(result.metadata?.context.subjects, subjects)
    previous = { question: reply, answer: result.text, metadata: readAssistantMetadata(result.metadata) }
  }
  const command = taskClarification(subjects[1], previous)
  assert(command)
  const { metadata } = await propose(owner, 'jwt', command, previous, signal)
  assert.equal(metadata?.taskAction?.state, 'awaiting_confirmation')
  assert.deepEqual(metadata?.taskAction?.after, {
    title: 'сделать лабу — ' + subjects[1],
    priority: 'high',
    dueAt: '2026-12-18T20:59:00.000Z',
    status: 'pending',
  })
})

test('не присоединяет смену темы и подтверждение к черновику без названия', () => {
  const previous = {
    question: 'Добавь задачу',
    answer: 'Укажи название',
    metadata: readAssistantMetadata({
      blocks: [], sources: [],
      context: { taskClarification: 'title', taskDraft: {
        title: '', priority: 'high', dueAt: null, needsDate: true,
      } },
    }),
  }
  for (const reply of [
    'Покажи расписание на завтра', 'What classes do I have tomorrow?',
    'Где находится корпус?', 'Confirm', 'Подтверди',
  ]) {
    assert.equal(taskClarification(reply, previous), undefined, reply)
  }
  assert.equal(taskClarification('Название: Конспект', undefined), undefined)
})

test('предложение читает только задачи владельца и не выполняет запись', async (t) => {
  const id = randomUUID()
  let writes = 0
  t.mock.method(
    globalThis,
    'fetch',
    async (resource: URL | string | Request, init: RequestInit) => {
      const url = new URL(resource instanceof Request ? resource.url : resource)
      assert.equal(url.pathname, '/rest/v1/tasks')
      assert.equal(url.searchParams.get('owner_id'), 'eq.' + owner)
      assert.equal(url.searchParams.get('id'), 'eq.' + id)
      assert.equal(
        new Headers(init.headers).get('authorization'),
        'Bearer mock.jwt.value',
      )
      if (init.method !== 'GET') writes++
      return Response.json([
        {
          id,
          title: base.title,
          priority: base.priority,
          due_at: null,
          status: 'pending',
          updated_at: '2026-11-30T10:00:00Z',
        },
      ])
    },
  )
  const proposer = createTaskActionProposer(
    new URL('https://test.supabase.co'),
    'sb_publishable_mock',
  )
  const command = taskCommand('Поставь высокий приоритет этой задаче')
  assert(command)
  const previous = {
    question: 'Покажи лабораторную',
    answer: 'Готово',
    metadata: { blocks: [], sources: [], context: { taskIds: [id] } },
  }
  assert.match(
    (await proposer(owner, 'mock.jwt.value', command, undefined, signal)).text,
    /Уточни название/,
  )
  const proposed = await proposer(
    owner,
    'mock.jwt.value',
    command,
    previous,
    signal,
  )
  const restored = readAssistantMetadata(
    JSON.parse(JSON.stringify(proposed.metadata)),
  )?.taskAction
  assert.equal(restored?.state, 'awaiting_confirmation')
  assert.equal(restored?.before?.priority, 'normal')
  assert.equal(restored?.after?.priority, 'high')
  assert.equal(writes, 0)
  const input = {
    chatId: chat,
    answerId: randomUUID(),
    actionId: randomUUID(),
    decision: 'confirm',
  }
  assert.deepEqual(readTaskActionRequest(input), input)
  assert.throws(() => readTaskActionRequest({ ...input, priority: 'high' }), {
    code: 'invalid_request',
  })
})

test('PostgreSQL сохраняет и выполняет только подтверждённые действия, выдерживает повторы и изоляцию', async () => {
  const db = await PGlite.create()
  try {
    await db.exec(
      "create role anon; create role authenticated; create role service_role bypassrls; create role supabase_auth_admin; create schema auth; create table auth.users (id uuid primary key); grant usage on schema auth to authenticated; create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;",
    )
    for (const file of [
      '20261127180000_catalog_and_schedule.sql',
      '20261127180100_student_data.sql',
      '20261128100000_student_workflows.sql',
      '20261128110000_chat_history.sql',
      '20261128120000_assistant_metadata.sql',
      '20261129100000_assistant_task_actions.sql',
      '20261205192523_assistant_task_proposal_batch.sql',
    ]) {
      await db.exec(
        await readFile(
          new URL('../../supabase/migrations/' + file, import.meta.url),
          'utf8',
        ),
      )
    }
    await db.query('insert into auth.users(id) values ($1),($2)', [
      owner,
      other,
    ])
    await db.query(
      "insert into public.chats(id, owner_id, title) values ($1,$3,'Тест'),($2,$3,'Другой чат')",
      [chat, differentChat, owner],
    )
    type Proposal = { id: string; answer: string }
    async function propose(
      kind: TaskActionKind,
      before: TaskActionValues | null,
      after: TaskActionValues | null,
      extra: Record<string, unknown> = {},
    ): Promise<Proposal> {
      const id = randomUUID()
      const answer = randomUUID()
      const userMessage = randomUUID()
      await db.query(
        "insert into public.chat_messages(id, chat_id,role,content,status) values ($1,$2,'user','Вопрос','completed')",
        [userMessage, chat],
      )
      await db.query(
        "insert into public.chat_messages(id, chat_id,role,content,status,reply_to,assistant_metadata,attempt_id,generation_started_at) values ($1,$2,'assistant','Предложение','completed',$3,$4::jsonb,$5,now())",
        [
          answer,
          chat,
          userMessage,
          JSON.stringify({
            blocks: [],
            sources: [],
            context: { topic: 'tasks' },
            taskAction: {
              id,
              kind,
              before,
              after,
              state: 'awaiting_confirmation',
              expiresAt: new Date(Date.now() + 60_000).toISOString(),
              ...extra,
            },
          }),
          randomUUID(),
        ],
      )
      return { id, answer }
    }
    const statement =
      'select public.decide_assistant_task_action($1,$2,$3,$4,$5) as result'
    async function decide(
      proposal: Proposal,
      decision: TaskActionDecision,
      by = owner,
      inChat = chat,
    ) {
      const result = await db.query<{ result: unknown }>(statement, [
        by,
        inChat,
        proposal.answer,
        proposal.id,
        decision,
      ])
      const metadata = readAssistantMetadata(result.rows[0]?.result)
      assert(metadata?.taskAction)
      return metadata
    }
    async function tasks(user = owner) {
      return (
        await db.query<{
          id: string
          title: string
          priority: string
          updated_at: string
          status: string
        }>(
          'select id,title,priority,updated_at::text,status from public.tasks where owner_id=$1',
          [user],
        )
      ).rows
    }
    const creation = await propose('create_task', null, base)
    assert.deepEqual(await tasks(), [])
    await assert.rejects(decide(creation, 'confirm', other), /chat_not_found/)
    await assert.rejects(
      decide(creation, 'confirm', owner, differentChat),
      /chat_not_found/,
    )
    await assert.rejects(
      decide({ ...creation, id: randomUUID() }, 'confirm'),
      /chat_not_found/,
    )
    const created = await decide(creation, 'confirm')
    assert.equal(created.taskAction?.state, 'completed')
    assert.deepEqual(await decide(creation, 'confirm'), created)
    const [task] = await tasks()
    assert(task)
    assert.deepEqual(created.context.taskIds, [task.id])
    assert.equal((await tasks()).length, 1)
    const persisted = await db.query<{ assistant_metadata: unknown }>(
      'select assistant_metadata from public.chat_messages where id=$1',
      [creation.answer],
    )
    assert.deepEqual(
      readAssistantMetadata(persisted.rows[0]?.assistant_metadata),
      created,
    )
    await assert.rejects(
      db.query("update public.chat_messages set status='pending' where id=$1", [
        creation.answer,
      ]),
      /invalid_request/,
    )

    const cancelled = await propose('create_task', null, base)
    assert.equal(
      (await decide(cancelled, 'cancel')).taskAction?.state,
      'cancelled',
    )
    assert.equal(
      (await decide(cancelled, 'confirm')).taskAction?.state,
      'cancelled',
    )
    const timedOut = await propose('create_task', null, base, {
      expiresAt: '2000-01-01T00:00:00Z',
    })
    assert.equal(
      (await decide(timedOut, 'confirm')).taskAction?.state,
      'expired',
    )
    assert.equal((await tasks()).length, 1)

    const version = async () => ({
      taskId: task.id,
      expectedVersion: (await tasks())[0]?.updated_at,
    })
    const stale = await propose(
      'update_task',
      base,
      { ...base, title: 'Чужой вариант' },
      await version(),
    )
    await db.query(
      "update public.tasks set title='Изменено в учебном плане' where id=$1",
      [task.id],
    )
    assert.equal((await decide(stale, 'confirm')).taskAction?.state, 'expired')
    assert.equal((await tasks())[0]?.title, 'Изменено в учебном плане')
    const updated = {
      ...base,
      title: 'Лабораторная',
      priority: 'high' as const,
    }
    const change = await propose(
      'update_task',
      { ...base, title: 'Изменено в учебном плане' },
      updated,
      await version(),
    )
    assert.equal(
      (await decide(change, 'confirm')).taskAction?.state,
      'completed',
    )
    assert.equal((await tasks())[0]?.priority, 'high')

    const complete = await propose(
      'complete_task',
      updated,
      { ...updated, status: 'completed' },
      await version(),
    )
    assert.equal(
      (await decide(complete, 'confirm')).taskAction?.state,
      'completed',
    )
    assert.equal((await tasks())[0]?.status, 'completed')
    const deletion = await propose(
      'delete_task',
      { ...updated, status: 'completed' },
      null,
      await version(),
    )
    await assert.rejects(decide(deletion, 'confirm'), /invalid_request/)
    assert.equal((await tasks()).length, 1)
    assert.equal(
      (await decide(deletion, 'confirm_delete')).taskAction?.state,
      'completed',
    )
    assert.equal(
      (await decide(deletion, 'confirm_delete')).taskAction?.state,
      'completed',
    )
    assert.deepEqual(await tasks(), [])

    await db.query(
      "insert into public.tasks(owner_id,title) values ($1,'Чужая')",
      [other],
    )
    const foreign = (await tasks(other))[0]
    assert(foreign)
    const forged = await propose('delete_task', base, null, {
      taskId: foreign.id,
      expectedVersion: foreign.updated_at,
    })
    assert.equal(
      (await decide(forged, 'confirm_delete')).taskAction?.state,
      'expired',
    )
    assert.equal((await tasks(other)).length, 1)
    const constraint = await propose('create_task', null, base, {
      after: { ...base, priority: 'invalid' },
    })
    const failed = await db.query<{
      result: { taskAction: { state: string } }
    }>(statement, [owner, chat, constraint.answer, constraint.id, 'confirm'])
    assert.equal(failed.rows[0]?.result.taskAction.state, 'failed')
    assert.deepEqual(await tasks(), [])
    const batch = await propose('create_task', null, base)
    const second = randomUUID()
    await db.query(
      "update public.chat_messages set assistant_metadata = (assistant_metadata - 'taskAction') || jsonb_build_object('taskActions', jsonb_build_array((assistant_metadata->'taskAction') || jsonb_build_object('editable',true), (assistant_metadata->'taskAction') || jsonb_build_object('id',$2::text))) where id=$1",
      [batch.answer, second],
    )
    const v2 =
      'select public.decide_assistant_task_action_v2($1,$2,$3,$4,$5,$6) as result'
    const patch = {
      title: 'Отчёт по сетям',
      dueAt: '2026-12-12T20:59:00Z',
      priority: 'high',
    }
    const changeBatch = [
      owner,
      chat,
      batch.answer,
      batch.id,
      'confirm',
      JSON.stringify(patch),
    ]
    await assert.rejects(
      db.query(v2, [other, ...changeBatch.slice(1)]),
      /chat_not_found/,
    )
    await assert.rejects(
      db.query(v2, [
        ...changeBatch.slice(0, 5),
        JSON.stringify({ ...patch, owner_id: other }),
      ]),
      /invalid_request/,
    )
    const batchResult = await db.query<{ result: unknown }>(v2, changeBatch)
    const cards = readAssistantMetadata(
      batchResult.rows[0]?.result,
    )?.taskActions
    assert.deepEqual(
      cards?.map((card) => card.state),
      ['completed', 'awaiting_confirmation'],
    )
    assert.equal(cards?.[0]?.after?.title, patch.title)
    assert.equal(cards?.[0]?.after?.priority, 'high')
    assert.deepEqual((await db.query(v2, changeBatch)).rows, batchResult.rows)
    const undone = await db.query<{ result: unknown }>(v2, [
      owner,
      chat,
      batch.answer,
      second,
      'cancel',
      null,
    ])
    assert.deepEqual(
      readAssistantMetadata(undone.rows[0]?.result)?.taskActions?.map(
        (card) => card.state,
      ),
      ['completed', 'cancelled'],
    )
    assert.equal((await tasks()).length, 1)
    assert.equal((await tasks())[0]?.title, patch.title)
    await assert.rejects(
      db.query("update public.chat_messages set status='pending' where id=$1", [
        batch.answer,
      ]),
      /invalid_request/,
    )
    await db.exec('set role authenticated')
    await assert.rejects(db.query(v2, changeBatch), /permission denied/)
    await assert.rejects(
      db.query(statement, [
        owner,
        chat,
        forged.answer,
        forged.id,
        'confirm_delete',
      ]),
      { code: '42501' },
    )
    await db.exec('reset role')
  } finally {
    await db.close()
  }
})

test('ссылка на несколько задач требует названия и сохраняет предложенное действие', async (t) => {
  const id = randomUUID()
  const lookup = t.mock.method(globalThis, 'fetch', async (input: URL | string | Request) => {
    const url = new URL(input instanceof Request ? input.url : input)
    assert.equal(url.searchParams.get('owner_id'), 'eq.' + owner)
    assert.equal(url.searchParams.get('id'), null)
    return Response.json([{ id, title: 'Lab report', due_at: null, priority: 'normal',
      status: 'pending', updated_at: '2026-12-11T09:00:00Z' }])
  })
  const propose = createTaskActionProposer(new URL('https://example.invalid'), 'fixture')
  const question = 'Mark it as done'
  const command = taskCommand(question)
  assert(command)
  const previous = { question: 'List tasks', answer: 'Two tasks', metadata: {
    blocks: [], sources: [], context: { taskIds: [id, randomUUID()] },
  } }
  const clarify = await propose(owner, 'jwt', command, previous, signal, 'en')
  assert.equal(lookup.mock.callCount(), 0)
  assert.equal(clarify.metadata?.context.taskClarification, 'target')
  assert.equal(clarify.metadata?.taskAction, undefined)
  const turn = { question, answer: clarify.text, metadata: readAssistantMetadata(clarify.metadata) }
  const clarified = taskClarification('"Lab report"', turn)
  assert(clarified)
  const { metadata } = await propose(owner, 'jwt', clarified, turn, signal, 'en')
  assert.equal(lookup.mock.callCount(), 1)
  assert.equal(metadata?.taskAction?.state, 'awaiting_confirmation')
  assert.equal(metadata?.taskAction?.after?.status, 'completed')
})
