import assert from 'node:assert/strict'
import { once } from 'node:events'
import { test, type TestContext } from 'node:test'
import { readEventData } from '../../src/shared/lib/event-stream.ts'
import { boundContext, readTurn } from '../../server/ai/context.ts'
import { createEngine } from '../../server/ai/engine.ts'
import { createAssistantServer } from '../../server/ai/http.ts'
import type { ChatStore } from '../../server/ai/store.ts'
import {
  buildSystemPrompt,
  systemPromptVersion,
} from '../../server/ai/system-prompt.ts'
import {
  ChatError,
  type ChatMessage,
  type FinalStatus,
  type TurnRequest,
} from '../../server/ai/types.ts'

const chatId = '11111111-1111-4111-8111-111111111111'
const userMessageId = '22222222-2222-4222-8222-222222222222'
const attemptId = '33333333-3333-4333-8333-333333333333'
const input: TurnRequest = {
  chatId,
  newChat: true,
  userMessageId,
  attemptId,
  text: 'Кто ты?',
}
const trusted: ChatMessage[] = [{ role: 'user', content: 'Данные из базы' }]

test('системный промпт с московским временем и лимиты применяются до генерации', async () => {
  assert.match(systemPromptVersion, /^\d+\.\d+\.\d+$/)
  const prompt = buildSystemPrompt(new Date('2026-11-27T22:15:00.000Z'))
  assert.match(prompt, /28 ноября 2026/)
  assert.match(prompt, /01:15/)
  const chat = createEngine(
    {
      countTokens: async (_model, texts) => texts.map(() => 10),
      async *streamText(_model, messages, maxTokens) {
        assert.match(messages[0]?.content ?? '', /Ты — Поли/)
        assert.deepEqual(messages.slice(1), trusted)
        assert.equal(maxTokens, 2048)
        yield 'Я Поли.'
      },
    },
    'mock',
    12288,
    2048,
  )
  assert.deepEqual(
    await Array.fromAsync(chat(trusted, new AbortController().signal)),
    ['Я Поли.'],
  )
  const history = Array.from({ length: 25 }, (_, i): ChatMessage => ({
    role: 'user',
    content: String(i),
  }))
  const measured = await boundContext(prompt, history, 150, async (texts) => {
    assert.equal(texts.length, 21)
    return texts.map(() => 10)
  })
  assert.deepEqual(measured.slice(1), history.slice(-2))
})

test('валидация чата не принимает присланную историю, роли или идентификатор владельца', () => {
  assert.deepEqual(readTurn(input, 4000), input)
  for (const extra of [
    { ownerId: chatId },
    { role: 'assistant' },
    { messages: [{ role: 'system' }] },
    { text: 'а'.repeat(4001) },
  ]) {
    assert.throws(() => readTurn({ ...input, ...extra }, 4000), {
      code: 'invalid_request',
    })
  }
})

async function start(
  t: TestContext,
  chat: ReturnType<typeof createEngine>,
  store: ChatStore,
) {
  const server = createAssistantServer(
    {
      ownerId: 'owner',
      messageChars: 4000,
      chat,
      store,
      verifyUser: async (token) =>
        token === 'owner.test.jwt'
          ? 'owner'
          : token === 'other.test.jwt'
            ? 'other'
            : null,
    },
    new Set(['http://localhost:5173']),
  )
  t.after(
    () =>
      new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      ),
  )
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  assert(address && typeof address !== 'string')
  const url = 'http://127.0.0.1:' + address.port + '/api/assistant/chat'
  return (
    body: unknown = input,
    token = 'owner.test.jwt',
    suffix = '',
    origin = 'http://localhost:5173',
  ) =>
    fetch(url + suffix, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json',
        Origin: origin,
      },
      body: JSON.stringify(body),
    })
}

function mockStore(finish: ChatStore['finish']): ChatStore {
  return {
    begin: async (ownerId, turn) => {
      assert.equal(ownerId, 'owner')
      assert.equal(turn.chatId, chatId)
      return {
        chatId,
        answerId: 'answer',
        status: 'pending',
        run: true,
        text: '',
        history: trusted,
      }
    },
    finish,
  }
}

test('HTTP отклоняет запросы без сессии, от другого аккаунта и с чужого origin', async (t) => {
  const denied = async () => assert.fail('Нельзя обращаться к хранилищу')
  const post = await start(t, () => assert.fail('Нельзя генерировать'), {
    begin: denied,
    finish: denied,
  })
  for (const [token, status, code, origin] of [
    ['', 401, 'unauthorized'],
    ['bad.test.jwt', 401, 'unauthorized'],
    ['other.test.jwt', 403, 'forbidden'],
    ['owner.test.jwt', 403, 'forbidden', 'https://example.com'],
  ] as const) {
    const response = await post(input, token, '', origin)
    assert.equal(response.status, status)
    assert.equal((await response.json()).code, code)
  }
  const invalid = await post({ ...input, text: 'я'.repeat(40_000) })
  assert.equal(invalid.status, 400)
  await invalid.json()
})

test('HTTP передаёт фрагменты до конца генерации, блокирует параллельный запрос и сохраняет остановку', async (t) => {
  const persisted: { status: FinalStatus; text: string }[] = []
  const post = await start(
    t,
    async function* (history, signal) {
      assert.deepEqual(history, trusted)
      yield 'Первый фрагмент'
      await new Promise<void>((_resolve, reject) => {
        if (signal.aborted) reject(signal.reason)
        else
          signal.addEventListener('abort', () => reject(signal.reason), {
            once: true,
          })
      })
    },
    mockStore(async (_owner, _turn, _id, status, text) => {
      persisted.push({ status, text })
    }),
  )
  const first = await post()
  assert.equal(first.status, 200)
  assert.equal(first.headers.get('cache-control'), 'no-store')
  assert(first.body)
  const stream = readEventData(first.body)
  assert.equal(JSON.parse(String((await stream.next()).value)).type, 'start')
  assert.deepEqual(JSON.parse(String((await stream.next()).value)), {
    type: 'delta',
    text: 'Первый фрагмент',
  })
  assert.deepEqual(persisted, [])
  const parallel = await post()
  assert.equal(parallel.status, 429)
  assert.equal((await parallel.json()).code, 'rate_limited')
  assert.equal((await post({ attemptId }, undefined, '/stop')).status, 204)
  assert.deepEqual(JSON.parse(String((await stream.next()).value)), {
    type: 'end',
    status: 'interrupted',
  })
  assert.equal((await stream.next()).done, true)
  assert.deepEqual(persisted, [
    { status: 'interrupted', text: 'Первый фрагмент' },
  ])
})

test('ошибка модели скрыта, сохраняется статус и освобождается блокировка', async (t) => {
  const persisted: FinalStatus[] = []
  let failed = false
  const post = await start(
    t,
    async function* () {
      if (!failed) {
        failed = true
        throw new ChatError('timeout')
      }
      yield 'Готово'
    },
    mockStore(async (_owner, _turn, _id, status) => {
      persisted.push(status)
    }),
  )
  for (const expected of ['error', 'completed']) {
    const result = await post()
    assert(result.body)
    const frames = (await Array.fromAsync(readEventData(result.body))).map(
      (value) => JSON.parse(value),
    )
    assert.equal(frames.at(-1).status, expected)
    if (expected === 'error') assert.equal(frames.at(-1).code, 'timeout')
  }
  assert.deepEqual(persisted, ['error', 'completed'])
})
