import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  appendDictation,
  createVoiceSession,
  getSpeechRecognition,
  type SpeechRecognizer,
  type SpeechResultEvent,
  type VoiceState,
} from '../../src/features/voice-input/model/speech-recognition.ts'

class MockRecognition implements SpeechRecognizer {
  lang = ''
  interimResults = false
  continuous = true
  onstart: SpeechRecognizer['onstart'] = null
  onresult: SpeechRecognizer['onresult'] = null
  onerror: SpeechRecognizer['onerror'] = null
  onend: SpeechRecognizer['onend'] = null
  starts = 0
  stops = 0
  aborts = 0
  start() {
    this.starts += 1
  }
  stop() {
    this.stops += 1
  }
  abort() {
    this.aborts += 1
  }
}

function mockSession() {
  const instance = new MockRecognition()
  const state: VoiceState[] = []
  const transcripts: string[] = []
  class MockConstructor extends MockRecognition {
    constructor() {
      super()
      return instance
    }
  }
  const session = createVoiceSession(
    MockConstructor,
    (next) => state.push(next),
    (text) => transcripts.push(text),
  )
  return { instance, state, transcripts, session }
}

function result(...parts: [string, boolean][]): SpeechResultEvent {
  return {
    results: parts.map(([transcript, isFinal]) => ({
      isFinal,
      0: { transcript },
    })),
  }
}

test('распознавание по нажатию заменяет промежуточный текст и сохраняет исходный черновик', () => {
  const { instance, state, transcripts, session } = mockSession()
  assert.equal(instance.starts, 0)
  session.start()
  assert.equal(instance.lang, 'ru-RU')
  assert.equal(instance.interimResults, true)
  assert.deepEqual(state.at(-1), { phase: 'requesting' })
  instance.onstart?.()
  instance.onresult?.(result(['расп', false]))
  instance.onresult?.(result(['расписание', false]))
  instance.onresult?.(result(['расписание', true], ['зав', false]))
  instance.onresult?.(result(['расписание', true], ['завтра', true]))
  instance.onresult?.(result(['расписание', true], ['завтра', true]))
  instance.onend?.()
  assert.deepEqual(transcripts, [
    'расп',
    'расписание',
    'расписание зав',
    'расписание завтра',
  ])
  assert.equal(
    appendDictation('Покажи', 'расписание завтра', 50),
    'Покажи расписание завтра',
  )
  assert.equal(
    appendDictation('Покажи\n', 'расписание завтра', 50),
    'Покажи\nрасписание завтра',
  )
  assert.equal(appendDictation('12345', 'добавка', 5), '12345')
  assert.deepEqual(
    state.map((next) => next.phase),
    ['requesting', 'listening', 'done'],
  )
})

test('остановка ждёт окончательный результат, а прерывание отключает поздние события', () => {
  const { instance, state, transcripts, session } = mockSession()
  session.start()
  instance.onstart?.()
  session.stop()
  session.stop()
  assert.equal(instance.stops, 1)
  assert.deepEqual(state.at(-1), { phase: 'finishing' })
  instance.onresult?.(result(['готово', true]))
  instance.onend?.()
  assert.deepEqual(transcripts, ['готово'])
  assert.deepEqual(state.at(-1), { phase: 'done' })
  session.start()
  const late = instance.onresult
  session.abort()
  late?.(result(['позднее событие', true]))
  assert.equal(instance.aborts, 1)
  assert.equal(instance.onend, null)
  assert.deepEqual(transcripts, ['готово'])
})

test('повторное нажатие отменяет ещё открытый запрос разрешения', () => {
  const { instance, state, session } = mockSession()
  session.start()
  session.stop()
  assert.equal(instance.stops, 0)
  assert.equal(instance.aborts, 1)
  assert.deepEqual(state.at(-1), { phase: 'idle' })
})

test('распознавание сообщает об отказе, отсутствии микрофона, тишине и сетевом сбое', () => {
  for (const error of [
    'not-allowed',
    'audio-capture',
    'no-speech',
    'network',
    'aborted',
  ] as const) {
    const { instance, state, session } = mockSession()
    session.start()
    instance.onerror?.({ error })
    assert.deepEqual(state.at(-1), { phase: 'error', error })
    assert.equal(instance.onresult, null)
    assert.equal(instance.aborts, 1)
  }
  const { instance, state, session } = mockSession()
  session.start()
  instance.onend?.()
  assert.deepEqual(state.at(-1), { phase: 'error', error: 'no-speech' })
})

test('поддержка проверяется по стандартному или префиксному конструктору', () => {
  class Fallback extends MockRecognition {}
  assert.equal(
    getSpeechRecognition({
      SpeechRecognition: MockRecognition,
      webkitSpeechRecognition: Fallback,
    }),
    MockRecognition,
  )
  assert.equal(
    getSpeechRecognition({ webkitSpeechRecognition: Fallback }),
    Fallback,
  )
  assert.equal(getSpeechRecognition({}), undefined)
})
