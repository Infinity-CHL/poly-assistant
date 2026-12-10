interface SpeechResult {
  readonly isFinal: boolean
  readonly [index: number]: { readonly transcript: string } | undefined
}

export interface SpeechResultEvent {
  readonly results: ArrayLike<SpeechResult>
}

export interface SpeechRecognizer {
  lang: string
  interimResults: boolean
  continuous: boolean
  onstart: (() => void) | null
  onresult: ((event: SpeechResultEvent) => void) | null
  onerror: ((event: { readonly error: string }) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}

type RecognitionConstructor = new () => SpeechRecognizer
interface RecognitionEnvironment {
  SpeechRecognition?: RecognitionConstructor
  webkitSpeechRecognition?: RecognitionConstructor
}

export function getSpeechRecognition(environment?: RecognitionEnvironment) {
  if (typeof environment?.SpeechRecognition === 'function')
    return environment.SpeechRecognition
  if (typeof environment?.webkitSpeechRecognition === 'function')
    return environment.webkitSpeechRecognition
}

export const speechErrors = {
  unsupported:
    'В этом браузере голосовой ввод недоступен. Можно ввести вопрос вручную.',
  'not-allowed':
    'Доступ к микрофону запрещён. Проверь разрешения сайта в браузере.',
  'audio-capture': 'Микрофон недоступен. Проверь, что он подключён.',
  'no-speech': 'Не удалось услышать речь. Попробуй ещё раз.',
  network:
    'Сервис распознавания речи недоступен. Проверь подключение к интернету.',
  aborted:
    'Распознавание прервано. Можно повторить или продолжить ввод вручную.',
  unavailable:
    'Не удалось начать распознавание. Попробуй ещё раз или введи вопрос вручную.',
} as const

type SpeechError = keyof typeof speechErrors
export type VoiceState =
  | {
      phase:
        'idle' | 'intro' | 'requesting' | 'listening' | 'reconnecting' | 'finishing' | 'done'
    }
  | { phase: 'error'; error: SpeechError }

function speechError(code: string): SpeechError {
  if (code === 'service-not-allowed') return 'not-allowed'
  return Object.hasOwn(speechErrors, code)
    ? (code as SpeechError)
    : 'unavailable'
}

export interface VoiceSession {
  start(): void
  stop(): void
  abort(): void
}

export function appendDictation(
  draft: string,
  transcript: string,
  limit: number,
) {
  const text = transcript.trim()
  if (!text || draft.length >= limit) return draft
  const separator = draft && !/\s$/u.test(draft) ? ' ' : ''
  const addition = (separator + text).slice(0, limit - draft.length).trimEnd()
  // A text field limit is expressed in UTF-16 units. Avoid leaving half a pair.
  return draft + addition.replace(/[\uD800-\uDBFF]$/u, '').trimEnd()
}

export function createVoiceSession(
  Recognition: RecognitionConstructor,
  onState: (state: VoiceState) => void,
  onTranscript: (transcript: string) => void,
  locale = 'ru-RU',
): VoiceSession {
  let recognition: SpeechRecognizer | undefined
  let phase: 'idle' | 'requesting' | 'listening' | 'reconnecting' | 'finishing' = 'idle'
  let timeout: ReturnType<typeof setTimeout> | undefined
  let retry: ReturnType<typeof setTimeout> | undefined
  let transcript = ''
  let committed = ''
  let finalTranscript = ''
  let emptyRestarts = 0
  let started = false

  function publish(text: string) {
    if (text === transcript) return
    transcript = text
    onTranscript(text)
  }

  function detach(hard: boolean) {
    clearTimeout(timeout)
    const current = recognition
    recognition = undefined
    if (!current) return
    current.onstart = current.onresult = current.onerror = current.onend = null
    if (hard) {
      try { current.abort() } catch { /* Already ended. */ }
    }
  }

  function release(hard: boolean) {
    clearTimeout(retry)
    detach(hard)
    phase = 'idle'
  }

  function finish(state: VoiceState, hard = false) {
    release(hard)
    onState(state)
  }

  function commit() {
    if (finalTranscript) {
      committed = [committed, finalTranscript].filter(Boolean).join(' ')
      emptyRestarts = 0
    }
    finalTranscript = ''
    publish(committed)
  }

  function complete(hard = false) {
    commit()
    finish(committed ? { phase: 'done' } : { phase: 'error', error: 'no-speech' }, hard)
  }

  function reconnect(hard = false) {
    if (phase === 'finishing') { complete(hard); return }
    if (!started) { finish({ phase: 'error', error: 'no-speech' }, hard); return }
    if (!finalTranscript) emptyRestarts += 1
    commit()
    detach(hard)
    // Avoid a tight restart loop on browsers that repeatedly end immediately.
    if (emptyRestarts >= 12) {
      finish({ phase: 'error', error: 'no-speech' })
      return
    }
    phase = 'reconnecting'
    onState({ phase })
    retry = setTimeout(() => {
      if (phase === 'reconnecting') open()
    }, Math.min(250 * 2 ** Math.min(emptyRestarts, 3), 2_000))
  }

  function open() {
    try {
      const current = new Recognition()
      recognition = current
      current.lang = locale
      current.interimResults = true
      current.continuous = true
      current.onstart = () => {
        if (recognition !== current || (phase !== 'requesting' && phase !== 'reconnecting')) return
        clearTimeout(timeout)
        started = true
        phase = 'listening'
        onState({ phase })
      }
      current.onresult = (event) => {
        if (recognition !== current) return
        const results = Array.from(event.results)
        const join = (items: SpeechResult[]) => items
          .map((item) => item[0]?.transcript.trim() ?? '')
          .filter(Boolean).join(' ')
        finalTranscript = join(results.filter((item) => item.isFinal))
        const interim = join(results.filter((item) => !item.isFinal))
        publish([committed, finalTranscript, interim].filter(Boolean).join(' '))
      }
      current.onerror = ({ error }) => {
        if (recognition !== current) return
        if (error === 'no-speech' && started) { reconnect(true); return }
        commit()
        finish({ phase: 'error', error: speechError(error) }, true)
      }
      current.onend = () => {
        if (recognition === current) reconnect()
      }
      timeout = setTimeout(() => {
        if (recognition === current) {
          commit()
          finish({ phase: 'error', error: 'unavailable' }, true)
        }
      }, 30_000)
      current.start()
    } catch (error) {
      const name = error instanceof Error ? error.name : ''
      commit()
      finish({ phase: 'error', error:
        name === 'NotAllowedError' || name === 'SecurityError' ? 'not-allowed'
          : name === 'NotFoundError' ? 'audio-capture' : 'unavailable',
      }, true)
    }
  }

  return {
    start() {
      if (phase !== 'idle') return
      transcript = committed = finalTranscript = ''
      emptyRestarts = 0
      started = false
      phase = 'requesting'
      onState({ phase })
      open()
    },
    stop() {
      if (phase === 'idle' || phase === 'finishing') return
      if (phase === 'requesting') { finish({ phase: 'idle' }, true); return }
      if (phase === 'reconnecting') { complete(true); return }
      const current = recognition
      if (!current) { complete(); return }
      phase = 'finishing'
      onState({ phase })
      clearTimeout(timeout)
      timeout = setTimeout(() => complete(true), 2_500)
      try { current.stop() } catch { complete(true) }
    },
    abort() { release(true) },
  }
}
