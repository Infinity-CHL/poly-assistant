import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import { readEventData } from '../../src/shared/lib/event-stream.ts'
import {
  assistantRole,
  productionAccessIssue,
  readAssistantAccess,
} from '../../server/ai/access.ts'
import { createAssistantQueue } from '../../server/ai/queue.ts'
import { createAssistantServer } from '../../server/ai/http.ts'
import {
  assertProviderBudget,
  withProviderTurn,
} from '../../server/ai/provider-turn.ts'
import type { TurnRequest } from '../../server/ai/types.ts'

const owner = '10000000-0000-4000-8000-000000000001'
const student = '10000000-0000-4000-8000-000000000002'

function newTurn(): TurnRequest {
  return {
    chatId: randomUUID(),
    newChat: true,
    userMessageId: randomUUID(),
    attemptId: randomUUID(),
    text: 'Вопрос',
  }
}

test('default is owner-only and server-side membership determines access and quota tier', () => {
  assert.equal(
    assistantRole(student, owner, readAssistantAccess({})),
    undefined,
  )
  const allowlist = readAssistantAccess({
    ASSISTANT_ACCESS_MODE: 'allowlist',
    ASSISTANT_TEAM_USER_IDS: student,
  })
  assert.equal(assistantRole(student, owner, allowlist), undefined)
  assert.equal(assistantRole(owner, owner, allowlist), 'owner')
  assert.equal(
    assistantRole(
      student,
      owner,
      readAssistantAccess({
        ASSISTANT_ACCESS_MODE: 'allowlist',
        ASSISTANT_ALLOWED_USER_IDS: student,
        ASSISTANT_TEAM_USER_IDS: student,
      }),
    ),
    'team',
  )
  assert.equal(
    assistantRole(
      student,
      owner,
      readAssistantAccess({ ASSISTANT_ACCESS_MODE: 'authenticated' }),
    ),
    'student',
  )
  assert.throws(() =>
    readAssistantAccess({ ASSISTANT_ALLOWED_USER_IDS: 'student' }),
  )
})

test('production pilot requires an independent approval and a bounded allowlist', () => {
  const pilot = { ASSISTANT_FREEMIUM_PILOT_APPROVED: 'true' }
  const broad = { ASSISTANT_FREEMIUM_PUBLIC_ACCESS_APPROVED: 'true' }
  const allow = (allowed: string[]) =>
    readAssistantAccess({
      ASSISTANT_ACCESS_MODE: 'allowlist',
      ASSISTANT_ALLOWED_USER_IDS: allowed.join(','),
    })
  assert.equal(productionAccessIssue(readAssistantAccess({}), owner, {}), null)
  assert.ok(productionAccessIssue(allow([student]), owner, {}))
  assert.ok(productionAccessIssue(allow([student]), owner, broad))
  assert.equal(
    productionAccessIssue(allow([owner, student]), owner, pilot),
    null,
  )
  assert.ok(productionAccessIssue(allow([owner]), owner, pilot))
  const fifty = Array.from({ length: 50 }, () => randomUUID())
  assert.equal(
    productionAccessIssue(allow([...fifty, owner]), owner, pilot),
    null,
  )
  assert.ok(productionAccessIssue(allow([...fifty, student]), owner, pilot))
  const authenticated = readAssistantAccess({
    ASSISTANT_ACCESS_MODE: 'authenticated',
  })
  assert.ok(productionAccessIssue(authenticated, owner, pilot))
  assert.equal(productionAccessIssue(authenticated, owner, broad), null)
  assert.equal(
    productionAccessIssue(authenticated, owner, {
      ASSISTANT_SHARED_ACCESS_ENABLED: 'true',
    }),
    null,
  )
  assert.ok(
    productionAccessIssue(authenticated, owner, {
      ASSISTANT_SHARED_ACCESS_ENABLED: 'false',
    }),
  )
  assert.ok(
    productionAccessIssue(allow([student]), owner, {
      ASSISTANT_SHARED_ACCESS_ENABLED: 'true',
    }),
  )
})

test('queue caps waiting, removes disconnected and timed-out requests, and releases the next slot', async () => {
  const queue = createAssistantQueue(1, 30)
  function request(owner: string) {
    const cancel = new AbortController()
    return { owner, attempt: randomUUID(), cancel }
  }
  function acquire(entry: ReturnType<typeof request>) {
    return queue.acquire(entry, entry.cancel.signal, () => {})
  }
  const active = request(owner)
  const waiting = request(student)
  const release = await acquire(active)
  const pending = acquire(waiting)
  await assert.rejects(acquire(request(owner)), { code: 'rate_limited' })
  await assert.rejects(acquire(request('third')), { code: 'queue_full' })
  waiting.cancel.abort()
  await assert.rejects(pending, { name: 'AbortError' })
  await assert.rejects(acquire(request(student)), { code: 'queue_timeout' })
  const next = acquire(request(student))
  release()
  ;(await next)()
})

test('a turn can make at most one provider request within the reserved size', () => {
  withProviderTurn(() => {
    assert.throws(() => assertProviderBudget('ё', 1), { code: 'context_limit' })
    assertProviderBudget('ё', 2)
    assert.throws(() => assertProviderBudget('x', 2), {
      code: 'provider_unavailable',
    })
  })
  withProviderTurn(() => assertProviderBudget('x', 2))
})

test('two JWT accounts share the SSE queue, and only the owner of a request may cancel it', async (t) => {
  const admitted: string[] = []
  const server = createAssistantServer(
    {
      ownerId: owner,
      access: readAssistantAccess({ ASSISTANT_ACCESS_MODE: 'authenticated' }),
      async verifyUser(token) {
        return token === 'owner.mock.jwt'
          ? owner
          : token === 'student.mock.jwt'
            ? student
            : null
      },
      messageChars: 4000,
      async *chat(_history, signal) {
        yield 'Ответ'
        await once(signal, 'unused', { signal })
      },
      store: {
        async quota(id, role) {
          assert.equal(role, id === owner ? 'owner' : 'student')
          return id === owner ? 100 : 10
        },
        async begin(id, turn, role) {
          assert.equal(role, id === owner ? 'owner' : 'student')
          admitted.push(id)
          return {
            run: true,
            chatId: turn.chatId,
            answerId: randomUUID(),
            text: '',
            status: 'pending',
            history: [{ role: 'user', content: 'Вопрос' }],
          }
        },
        async finish() {},
      },
    },
    new Set(),
  )
  t.after(() => server.shutdown())
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  assert(address && typeof address !== 'string')
  const port = address.port
  async function post(path: string, token: string, body: unknown) {
    return fetch('http://127.0.0.1:' + port + '/api/assistant' + path, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + token,
      },
      body: JSON.stringify(body),
    })
  }
  const quota = await post('/quota', 'student.mock.jwt', {
    ownerId: owner,
    role: 'owner',
  })
  assert.deepEqual(await quota.json(), { remaining: 10 })
  const anonymous = await post('/quota', '', {})
  assert.equal(anonymous.status, 401)
  await anonymous.body?.cancel()

  const first = newTurn()
  const second = newTurn()
  const firstBody = (await post('/chat', 'owner.mock.jwt', first)).body
  assert(firstBody)
  const firstEvents = readEventData(firstBody)
  assert.match(String((await firstEvents.next()).value), /start/)
  assert.match(String((await firstEvents.next()).value), /delta/)
  const secondBody = (await post('/chat', 'student.mock.jwt', second)).body
  assert(secondBody)
  const secondEvents = readEventData(secondBody)
  assert.deepEqual(JSON.parse(String((await secondEvents.next()).value)), {
    type: 'queued',
  })
  assert.deepEqual(admitted, [owner])
  assert.equal(
    (
      await post('/chat/stop', 'owner.mock.jwt', {
        attemptId: second.attemptId,
      })
    ).status,
    204,
  )
  assert.equal(
    (
      await post('/chat/stop', 'student.mock.jwt', {
        attemptId: second.attemptId,
      })
    ).status,
    204,
  )
  assert.deepEqual(JSON.parse(String((await secondEvents.next()).value)), {
    type: 'end',
    status: 'interrupted',
  })
  assert.equal((await secondEvents.next()).done, true)
  assert.deepEqual(admitted, [owner])

  const pending = newTurn()
  const pendingBody = (await post('/chat', 'student.mock.jwt', pending)).body
  assert(pendingBody)
  const pendingEvents = readEventData(pendingBody)
  assert.match(String((await pendingEvents.next()).value), /queued/)
  await post('/chat/stop', 'owner.mock.jwt', { attemptId: first.attemptId })
  assert.match(String((await firstEvents.next()).value), /interrupted/)
  assert.match(String((await pendingEvents.next()).value), /start/)
  assert.match(String((await pendingEvents.next()).value), /delta/)
  assert.deepEqual(admitted, [owner, student])
  await post('/chat/stop', 'student.mock.jwt', { attemptId: pending.attemptId })
  assert.match(String((await pendingEvents.next()).value), /interrupted/)
})

test('PostgreSQL charges quotas atomically with the provider lease, rejects foreign history and replays prior requests', async () => {
  const db = await PGlite.create()
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create role supabase_auth_admin; create schema auth; create table auth.users (id uuid primary key);
      grant usage on schema auth to authenticated;
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$;
    `)
    for (const migration of [
      '20261127180000_catalog_and_schedule.sql',
      '20261127180100_student_data.sql',
      '20261128110000_chat_history.sql',
      '20261128120000_assistant_metadata.sql',
      '20261130100000_multi_user_assistant.sql',
      '20261130110000_assistant_model_usage.sql',
      '20261206133349_assistant_global_quota.sql',
      '20261215120000_assistant_finalize_deleted_chat.sql',
    ]) {
      await db.exec(
        await readFile(
          new URL('../../supabase/migrations/' + migration, import.meta.url),
          'utf8',
        ),
      )
    }
    const finalization = await db.query(
      `select n.nspname as schema, p.proname as name, p.prosecdef as definer, p.proconfig as settings,
              has_function_privilege('anon', p.oid, 'EXECUTE') as anon,
              has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated,
              has_function_privilege('service_role', p.oid, 'EXECUTE') as service
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where p.proname in ('finalize_assistant_attempt', 'finish_assistant_turn', 'finish_assistant_turn_with_usage')
       order by n.nspname, p.proname`,
    )
    assert.deepEqual(finalization.rows, [
      { schema: 'app_private', name: 'finalize_assistant_attempt', definer: true, settings: ['search_path=""'], anon: false, authenticated: false, service: false },
      { schema: 'public', name: 'finish_assistant_turn', definer: true, settings: ['search_path=""'], anon: false, authenticated: false, service: true },
      { schema: 'public', name: 'finish_assistant_turn_with_usage', definer: true, settings: ['search_path=""'], anon: false, authenticated: false, service: true },
    ])
    await db.query('insert into auth.users values ($1), ($2)', [owner, student])
    async function begin(
      id: string,
      turn: TurnRequest,
      limit = 10,
      global = 3,
      tokens = 300,
    ) {
      const result = await db.query<{
        value: { run: boolean; answerId: string }
      }>(
        'select public.begin_assistant_turn($1,$2,$3,$4,$5,$6,50,200,$7,20,$8,$9,100) as value',
        [
          id,
          turn.chatId,
          turn.newChat,
          turn.userMessageId,
          turn.attemptId,
          turn.text ?? null,
          limit,
          global,
          tokens,
        ],
      )
      const value = result.rows[0]?.value
      assert(value)
      return value
    }
    const quota = async (id: string) =>
      (
        await db.query<{ remaining: number }>(
          'select public.get_assistant_quota($1,10) as remaining',
          [id],
        )
      ).rows[0]?.remaining
    const recordModel = async (id: string, turn: TurnRequest, model: string) =>
      (
        await db.query<{ saved: boolean }>(
          "select public.begin_assistant_model($1,$2,'gigachat',$3,100,150) as saved",
          [id, turn.attemptId, model],
        )
      ).rows[0]?.saved
    const finish = async (
      id: string,
      turn: TurnRequest,
      answer: string,
      tokens?: number,
    ) =>
      (
        await db.query<{ saved: boolean }>(
          "select public.finish_assistant_turn_with_usage($1,$2,$3,$4,'completed','Готово',null,$5) as saved",
          [id, turn.chatId, answer, turn.attemptId, tokens ?? null],
        )
      ).rows[0]?.saved
    const a = newTurn()
    const b = newTurn()
    await db.exec('set role service_role')
    const results = await Promise.allSettled([
      begin(owner, a),
      begin(student, b),
    ])
    assert.equal(
      results.filter((result) => result.status === 'fulfilled').length,
      1,
    )
    assert.equal(
      results.filter((result) => result.status === 'rejected').length,
      1,
    )
    const [firstId, firstTurn, secondId, secondTurn] =
      results[0]?.status === 'fulfilled'
        ? ([owner, a, student, b] as const)
        : ([student, b, owner, a] as const)
    const winner = results.find((result) => result.status === 'fulfilled')
    assert(winner && winner.status === 'fulfilled')
    assert.equal(await quota(firstId), 9)
    assert.equal(await quota(secondId), 10)
    await assert.rejects(begin(secondId, firstTurn), /chat_not_found/)
    assert.equal(
      await finish(secondId, firstTurn, winner.value.answerId),
      false,
    )
    await assert.rejects(
      recordModel(secondId, firstTurn, 'GigaChat-2-Pro'),
      /invalid_request/,
    )
    assert.equal(await recordModel(firstId, firstTurn, 'GigaChat-2-Pro'), true)
    assert.equal(await recordModel(firstId, firstTurn, 'GigaChat-2'), false)
    assert.equal(
      await finish(firstId, firstTurn, winner.value.answerId, 70),
      true,
    )
    assert.equal((await begin(firstId, firstTurn)).run, false)
    assert.equal(await quota(firstId), 9)
    await assert.rejects(begin(firstId, newTurn(), 1), /quota_exceeded/)
    const secondAnswer = await begin(secondId, secondTurn)
    await assert.rejects(
      recordModel(secondId, secondTurn, 'GigaChat-2-Pro'),
      /model_quota_exceeded/,
    )
    assert.equal(await recordModel(secondId, secondTurn, 'GigaChat-2'), true)
    assert.equal(
      await finish(secondId, secondTurn, secondAnswer.answerId, 112),
      true,
    )
    await assert.rejects(
      begin(secondId, newTurn(), 10, 2, 300),
      /server_quota_exceeded/,
    )
    await assert.rejects(
      begin(secondId, newTurn(), 10, 3, 311),
      /server_quota_exceeded/,
    )
    assert.equal(await quota(secondId), 9)

    const renewed = {
      ...firstTurn,
      newChat: false,
      text: undefined,
      attemptId: randomUUID(),
    }
    const response = await begin(firstId, renewed, 10, 3, 400)
    assert.equal(await finish(firstId, renewed, response.answerId), true)
    await assert.rejects(
      begin(firstId, { ...firstTurn, newChat: false, text: undefined }),
      /invalid_request/,
    )
    await db.exec('reset role')
    const counts = await db.query(
      'select model, reserved_tokens, actual_tokens from app_private.assistant_model_usage order by model',
    )
    assert.deepEqual(counts.rows, [
      { model: 'GigaChat-2', reserved_tokens: 100, actual_tokens: 112 },
      { model: 'GigaChat-2-Pro', reserved_tokens: 100, actual_tokens: 70 },
    ])

    await db.exec('set role service_role')

    const highQuotaTurn = newTurn()
    const highQuotaAnswer = await begin(
      owner,
      highQuotaTurn,
      100,
      1000,
      3100000,
    )
    assert.equal(highQuotaAnswer.run, true)
    assert.equal(
      await finish(owner, highQuotaTurn, highQuotaAnswer.answerId),
      true,
    )

    await assert.rejects(
      begin(owner, newTurn(), 101, 1000, 3100000),
      /invalid_request/,
    )

    await assert.rejects(
      begin(owner, newTurn(), 100, 1001, 3100000),
      /invalid_request/,
    )

    const deleted = newTurn()
    const deletedAnswer = await begin(owner, deleted, 10, 1000, 3100000)
    assert.equal(await recordModel(owner, deleted, 'GigaChat-2-Max'), true)
    await db.exec('reset role')
    await db.query('delete from public.chats where id = $1', [deleted.chatId])
    await db.exec('set role service_role')
    assert.equal(await finish(student, deleted, deletedAnswer.answerId, 120), false)
    const successor = newTurn()
    await assert.rejects(begin(student, successor, 10, 1000, 3100000), /queue_full/)
    assert.equal(await finish(owner, deleted, deletedAnswer.answerId, 120), false)
    const successorAnswer = await begin(student, successor, 10, 1000, 3100000)
    assert.equal(await finish(owner, deleted, deletedAnswer.answerId, 250), false)
    await assert.rejects(begin(owner, newTurn(), 10, 1000, 3100000), /queue_full/)
    assert.equal(await finish(student, successor, successorAnswer.answerId), true)
    await db.exec('reset role')
    assert.deepEqual((await db.query(
      'select actual_tokens from app_private.assistant_model_usage where owner_id=$1 and attempt_id=$2',
      [owner, deleted.attemptId],
    )).rows, [{ actual_tokens: 120 }])

    await db.exec('set role authenticated')
    await assert.rejects(finish(owner, deleted, deletedAnswer.answerId), /permission denied/)
    await assert.rejects(
      recordModel(firstId, firstTurn, 'GigaChat-2-Pro'),
      /permission denied/,
    )
    await assert.rejects(
      db.query('select public.get_assistant_quota($1,10)', [owner]),
      /permission denied/,
    )
    await assert.rejects(
      db.query('select * from app_private.assistant_daily_budget'),
      /permission denied/,
    )
  } finally {
    await db.close()
  }
})
