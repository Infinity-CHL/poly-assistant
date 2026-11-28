import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  streamAnswer,
  type TurnRequest,
} from '../../src/features/assistant-chat/api/client.ts'

const turn: TurnRequest = {
  chatId: 'chat',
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
  controller.enqueue(
    frame({ type: 'start', chatId: 'chat', answerId: 'answer' }),
  )
  assert.deepEqual((await first).value, {
    type: 'start',
    chatId: 'chat',
    answerId: 'answer',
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
