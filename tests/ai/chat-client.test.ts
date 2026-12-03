import { waitForAssistantHost } from '../../src/features/assistant-chat/api/host-readiness.ts'
import { assistantApiOrigin } from '../../src/shared/config/assistant-api.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  loadAssistantQuota,
  stopAnswer,
  streamAnswer,
  type TurnRequest,
} from '../../src/features/assistant-chat/api/client.ts'

const answerId = '44444444-4444-4444-8444-444444444444'
const turn: TurnRequest = {
  chatId: '11111111-1111-4111-8111-111111111111',
  newChat: true,
  userMessageId: 'message',
  attemptId: 'attempt',
  text: 'Вопрос',
}

test('чат отправляет только текст и идентификаторы операции, читает SSE по мере получения', async (t) => {
  const encoder = new TextEncoder()
  let controller: ReadableStreamDefaultController<Uint8Array> | undefined
  const body = new ReadableStream<Uint8Array>({
    start(value) {
      controller = value
    },
  })
  const signal = new AbortController().signal
  const fetch = t.mock.method(
    globalThis,
    'fetch',
    async (url: string, config: RequestInit) => {
      assert.equal(url, '/api/assistant/chat')
      assert.equal(config.signal, signal)
      assert.equal(
        new Headers(config.headers).get('Authorization'),
        'Bearer mock-access-token',
      )
      assert.deepEqual(JSON.parse(String(config.body)), turn)
      return new Response(body, {
        headers: { 'Content-Type': 'text/event-stream' },
      })
    },
  )
  const stream = streamAnswer(turn, 'mock-access-token', signal)
  const frame = (value: unknown) =>
    encoder.encode('data: ' + JSON.stringify(value) + '\r\n\r\n')
  const first = stream.next()
  assert(controller)
  controller.enqueue(frame({ type: 'start', chatId: turn.chatId, answerId }))
  assert.deepEqual((await first).value, {
    type: 'start',
    chatId: turn.chatId,
    answerId,
  })
  const delta = frame({ type: 'delta', text: 'Поток' })
  const split = delta.findIndex((byte) => byte > 127) + 1
  controller.enqueue(delta.slice(0, split))
  controller.enqueue(delta.slice(split))
  assert.deepEqual((await stream.next()).value, {
    type: 'delta',
    text: 'Поток',
  })
  controller.enqueue(frame({ type: 'end', status: 'completed' }))
  controller.close()
  assert.deepEqual((await stream.next()).value, {
    type: 'end',
    status: 'completed',
  })
  assert.equal((await stream.next()).done, true)
  assert.equal(fetch.mock.callCount(), 1)
})

test('чат показывает безопасные ошибки без автоматического повтора', async (t) => {
  const signal = new AbortController().signal
  const fetch = t.mock.method(globalThis, 'fetch', async () =>
    Response.json(
      { code: 'quota_exceeded', message: 'internal detail' },
      { status: 429 },
    ),
  )
  await assert.rejects(
    streamAnswer(turn, undefined, signal).next(),
    /Сессия истекла/,
  )
  assert.equal(fetch.mock.callCount(), 0)
  await assert.rejects(
    streamAnswer(turn, 'token', signal).next(),
    /Дневной лимит/,
  )
  assert.equal(fetch.mock.callCount(), 1)
  fetch.mock.mockImplementationOnce(
    async () => new Response('internal error HTML', { status: 502 }),
  )
  await assert.rejects(
    streamAnswer(turn, 'token', signal).next(),
    /Не удалось связаться/,
  )
  assert.equal(fetch.mock.callCount(), 2)
})

test('mock SSE сохраняет полученный текст при остановке и повторяет сетевой запрос с теми же идентификаторами', async (t) => {
  const requests: string[] = []
  const encoder = new TextEncoder()
  let streamController: ReadableStreamDefaultController<Uint8Array> | undefined
  const frame = (value: unknown) =>
    encoder.encode('data: ' + JSON.stringify(value) + '\n\n')
  const fetch = t.mock.method(
    globalThis,
    'fetch',
    async (path: string, init: RequestInit) => {
      if (path.endsWith('/stop')) {
        assert.deepEqual(JSON.parse(String(init.body)), {
          attemptId: turn.attemptId,
        })
        streamController?.enqueue(frame({ type: 'end', status: 'interrupted' }))
        streamController?.close()
        return new Response(null, { status: 204 })
      }
      requests.push(String(init.body))
      return new Response(
        new ReadableStream({
          start(controller) {
            streamController = controller
            controller.enqueue(
              frame({ type: 'start', chatId: turn.chatId, answerId }),
            )
            controller.enqueue(
              frame({ type: 'delta', text: 'Полученный фрагмент' }),
            )
            if (requests.length > 1) controller.close()
          },
        }),
        { headers: { 'Content-Type': 'text/event-stream' } },
      )
    },
  )
  const signal = new AbortController().signal
  const stream = streamAnswer(turn, 'token', signal)
  assert.equal((await stream.next()).value?.type, 'start')
  assert.deepEqual((await stream.next()).value, {
    type: 'delta',
    text: 'Полученный фрагмент',
  })
  await stopAnswer(turn.attemptId, 'token')
  assert.deepEqual((await stream.next()).value, {
    type: 'end',
    status: 'interrupted',
  })
  await assert.rejects(
    Array.fromAsync(streamAnswer(turn, 'token', signal)),
    /Не удалось связаться/,
  )
  assert.equal(fetch.mock.callCount(), 3)
  await assert.rejects(
    Array.fromAsync(streamAnswer(turn, 'token', signal)),
    /Не удалось связаться/,
  )
  assert.equal(fetch.mock.callCount(), 4)
  assert.equal(new Set(requests).size, 1)
})

test('production accepts only an HTTPS origin and warms Render without JWT or POST', async (t) => {
  const origin = 'https://poly-assistant-api.onrender.com'
  assert.equal(assistantApiOrigin(origin + '/'), origin)
  assert.equal(assistantApiOrigin(''), undefined)
  for (const invalid of [
    'http://example.org',
    'https://example.org/api',
    'https://user@example.org',
    'https://*.example.org',
  ]) {
    assert.throws(() => assistantApiOrigin(invalid))
  }
  const fetch = t.mock.method(
    globalThis,
    'fetch',
    async (url: string, options: RequestInit) => {
      assert.equal(url, origin + '/healthz')
      assert.equal(options.method, undefined)
      assert.equal(options.headers, undefined)
      assert.equal(options.credentials, 'omit')
      return Response.json({ status: 'ok' })
    },
  )
  const controller = new AbortController()
  assert.equal(await waitForAssistantHost(origin, controller.signal), true)
  controller.abort()
  await assert.rejects(waitForAssistantHost(origin, controller.signal), {
    name: 'AbortError',
  })
  assert.equal(fetch.mock.callCount(), 1)
})

test('client reads an interrupted queued turn and validates the authenticated quota response', async (t) => {
  let remaining = 9
  t.mock.method(
    globalThis,
    'fetch',
    async (url: string, init?: RequestInit) => {
      assert.equal(
        new Headers(init?.headers).get('Authorization'),
        'Bearer token',
      )
      if (url === '/api/assistant/quota') return Response.json({ remaining })
      assert.equal(url, '/api/assistant/chat')
      return new Response(
        'data: {"type":"queued"}\n\ndata: {"type":"end","status":"interrupted"}\n\n',
        {
          headers: { 'Content-Type': 'text/event-stream' },
        },
      )
    },
  )
  const signal = new AbortController().signal
  const events = await Array.fromAsync(streamAnswer(turn, 'token', signal))
  assert.deepEqual(events, [
    { type: 'queued' },
    { type: 'end', status: 'interrupted' },
  ])
  assert.equal(await loadAssistantQuota('token', signal), 9)
  remaining = -1
  await assert.rejects(loadAssistantQuota('token', signal), {
    code: 'storage_unavailable',
  })
})
