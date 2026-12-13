import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  readChatSummaries,
  readTranscript,
} from '../../src/shared/lib/chat-data.ts'
import {
  readText,
  readUuid,
  validCalendarDate,
  validTimestamp,
} from '../../src/shared/lib/data-validation.ts'
import { readEventData } from '../../src/shared/lib/event-stream.ts'
import {
  parseTaskEditor,
  validTaskChanges,
} from '../../src/shared/lib/task-values.ts'
import { readTaskAction } from '../../src/shared/lib/task-action.ts'
import { readTaskActionRequest, readTurn } from '../../server/ai/context.ts'
import { readProviderFunction } from '../../server/ai/providers/gigachat.ts'
import { validAvatarDimensions } from '../../src/widgets/profile/model/avatar-crop.ts'
import { normalizeSchedule } from '../../server/schedule/normalize.ts'
import { readFile } from 'node:fs/promises'

const uuid = '11111111-1111-4111-8111-aaaaaaaaaaaa'
const timestamp = '2026-12-01T10:00:00+03:00'

test('normalizes UUID, rejects malformed URLs and validates Unicode and real dates', () => {
  assert.equal(readUuid(uuid.toUpperCase()), uuid)
  for (const value of ['chat-id', ' ' + uuid, uuid + '/extra', '%2f', null])
    assert.equal(readUuid(value), null)
  assert.equal(readText('  Анна-Мария  ', 10), 'Анна-Мария')
  assert.equal(readText('🙂'.repeat(240), 240)?.length, 480)
  assert.equal(readText('🙂'.repeat(241), 240), null)
  assert.equal(readText(' \t\n ', 240), null)
  assert.equal(readText('А\0Б', 240), null)
  assert.equal(validCalendarDate('2028-02-29'), true)
  assert.equal(validCalendarDate('2026-02-29'), false)
  assert.equal(validTimestamp('2026-02-30T12:00:00Z'), false)
  assert.equal(validTimestamp(timestamp), true)
})

test('task input accepts future Moscow deadlines and retains unchanged past deadlines on edit', () => {
  const valid = {
    title: '  Дедлайн  ',
    description: ' ',
    priority: 'normal',
    date: '2020-01-02',
    clock: '00:15',
  }
  const instant = Date.parse('2020-01-01T21:15:00Z')
  const normalized = parseTaskEditor(valid, { now: instant - 1 })
  assert.deepEqual(normalized.draft, {
    title: 'Дедлайн',
    description: null,
    priority: 'normal',
    due_at: '2020-01-01T21:15:00.000Z',
  })
  assert.equal(parseTaskEditor(valid, { now: instant }).error, 'deadline_past')
  assert.deepEqual(parseTaskEditor(valid, { now: instant + 1, previousDue: normalized.draft?.due_at }).draft, normalized.draft)
  assert.equal(parseTaskEditor({ ...valid, title: '\u200b\u2060\u0007' }).field, 'title')
  assert.equal(parseTaskEditor({ ...valid, title: '👩‍🔬 相機' }, { now: instant - 1 }).draft?.title, '👩‍🔬 相機')
  for (const [field, overrides] of [
    ['title', { title: ' ' }],
    ['title', { title: 'я'.repeat(241) }],
    ['description', { description: 'я'.repeat(4001) }],
    ['priority', { priority: 'urgent' }],
    ['due-time', { date: '2026-02-30' }],
    ['due-time', { clock: '24:00' }],
    ['due-time', { clock: '' }],
  ] as const)
    assert.equal(parseTaskEditor({ ...valid, ...overrides }).field, field)
  assert.equal(
    parseTaskEditor({ ...valid, date: '', clock: null }).draft?.due_at,
    null,
  )
  assert.equal(validTaskChanges({ status: 'completed' }), true)
  assert.equal(validTaskChanges({ status: 'reopened' }), false)
  assert.equal(validTaskChanges({ due_at: 'infinity' }), false)
  assert.equal(validTaskChanges({}), false)
  assert.equal(validAvatarDimensions(8192, 4096), true)
  assert.equal(validAvatarDimensions(0, 320), false)
  assert.equal(validAvatarDimensions(9000, 9000), false)
})

test('chat boundaries reject malformed history and invalid action parameters while supporting legacy metadata', () => {
  assert.deepEqual(
    readChatSummaries([{ id: uuid, title: ' Чат ', updated_at: timestamp }]),
    [{ id: uuid, title: 'Чат', updated_at: timestamp }],
  )
  assert.throws(() =>
    readChatSummaries([
      { id: 'not-a-uuid', title: 'Чат', updated_at: timestamp },
    ]),
  )
  const message = {
    id: uuid,
    role: 'assistant',
    content: 'Ответ',
    created_at: timestamp,
    reply_to: null,
    status: 'completed',
  }
  assert.equal(readTranscript([message])[0]?.metadata, undefined)
  assert.throws(() => readTranscript([{ ...message, role: 'system' }]))
  assert.throws(() => readTranscript([{ ...message, created_at: 'broken' }]))
  const turn = {
    chatId: uuid,
    userMessageId: uuid,
    attemptId: uuid,
    newChat: true,
    text: '  Привет  ',
  }
  assert.equal(readTurn(turn, 6).text, 'Привет')
  assert.throws(() => readTurn({ ...turn, text: ' \n ' }, 6))
  assert.throws(() => readTurn({ ...turn, chatId: 'unknown' }, 6))
  const decision = {
    chatId: uuid,
    answerId: uuid,
    actionId: uuid,
    decision: 'confirm',
  }
  assert.deepEqual(readTaskActionRequest(decision), decision)
  assert.throws(() => readTaskActionRequest({ ...decision, ownerId: uuid }))
  assert.throws(() =>
    readTaskActionRequest({ ...decision, decision: 'complete' }),
  )
  assert.equal(
    readTaskAction({
      id: uuid,
      kind: 'create_task',
      state: 'awaiting_confirmation',
      before: null,
      expiresAt: timestamp,
      after: {
        title: 'Задача',
        dueAt: '2026-02-30T00:00:00Z',
        priority: 'normal',
        status: 'pending',
      },
    }),
    undefined,
  )
})

test('malformed provider arguments and oversized, incomplete or invalid UTF-8 SSE are rejected', async () => {
  const definitions = [{ name: 'get_schedule' }]
  const wire = (name: string, args: unknown) => ({
    choices: [
      {
        finish_reason: 'function_call',
        message: { function_call: { name, arguments: args } },
      },
    ],
  })
  assert.deepEqual(
    readProviderFunction(wire('get_schedule', '{"day":"today"}'), definitions),
    { name: 'get_schedule', args: { day: 'today' } },
  )
  for (const args of ['{', '[]', ['x'], null, 'x'.repeat(16_385)])
    assert.equal(
      readProviderFunction(wire('get_schedule', args), definitions),
      undefined,
    )
  assert.equal(
    readProviderFunction(wire('create_task', {}), definitions),
    undefined,
  )
  const encoder = new TextEncoder()
  for (const content of [
    encoder.encode('data: ' + 'x'.repeat(262_144) + '\n\n'),
    encoder.encode('data: incomplete'),
    Uint8Array.of(0xff),
  ]) {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(content)
        controller.close()
      },
    })
    await assert.rejects(Array.fromAsync(readEventData(stream)))
  }
})

test('fixtures with empty locations keep no fabricated venue and reject malformed rows', async () => {
  const payload = JSON.parse(
    await readFile(
      new URL(
        '../fixtures/university/group-261-322-weekly.json',
        import.meta.url,
      ),
      'utf8',
    ),
  )
  const slots = Object.values(payload.grid) as Record<
    string,
    Record<string, unknown>[]
  >[]
  const row = slots.flatMap((entry) => Object.values(entry).flat())[0]!
  row.auditories = []
  row.shortRooms = []
  const reading = { provenance: 'fixture' as const, payload }
  assert.ok(
    normalizeSchedule(reading, '261-322', 'regular').lessons.some(
      (lesson) => !lesson.locations.length,
    ),
  )
  row.auditories = { invalid: true }
  assert.throws(() => normalizeSchedule(reading, '261-322', 'regular'))
})
