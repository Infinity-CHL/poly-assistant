import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  groupChatHistory,
  isNearLatest,
  shouldSubmitChatMessage,
} from '../../src/widgets/assistant/model/chat-presentation.ts'

test('история учитывает московскую полночь и границу семи календарных дней', () => {
  const now = new Date('2026-11-29T22:00:00Z')
  const history = [
    { id: 'today', updated_at: '2026-11-29T21:02:00Z' },
    { id: 'yesterday', updated_at: '2026-11-29T20:59:00Z' },
    { id: 'week', updated_at: '2026-11-22T21:00:00Z' },
    { id: 'older', updated_at: '2026-11-22T20:59:00Z' },
  ]
  assert.deepEqual(
    groupChatHistory(history, now).map((group) => [
      group.label,
      ...group.items.map((item) => item.id),
    ]),
    [
      ['Сегодня', 'today'],
      ['Вчера', 'yesterday'],
      ['Предыдущие 7 дней', 'week'],
      ['Более ранние', 'older'],
    ],
  )
  assert.deepEqual(groupChatHistory([], now), [])
})

test('отправка по Enter работает только на desktop и учитывает Shift и IME', () => {
  assert.equal(shouldSubmitChatMessage('Enter', false, false, true), true)
  assert.equal(shouldSubmitChatMessage('Enter', true, false, true), false)
  assert.equal(shouldSubmitChatMessage('Enter', false, true, true), false)
  assert.equal(shouldSubmitChatMessage('Enter', false, false, false), false)
})

test('чтение предыдущих сообщений отличается от позиции рядом с концом', () => {
  const viewport = { scrollHeight: 540, clientHeight: 400 }
  assert.equal(isNearLatest({ ...viewport, scrollTop: 140 }), true)
  assert.equal(isNearLatest({ ...viewport, scrollTop: 60 }), false)
})
