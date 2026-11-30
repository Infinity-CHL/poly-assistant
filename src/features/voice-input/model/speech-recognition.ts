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
        'idle' | 'intro' | 'requesting' | 'listening' | 'finishing' | 'done'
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
  return draft + addition
}

export function createVoiceSession(
  Recognition: RecognitionConstructor,
  onState: (state: VoiceState) => void,
  onTranscript: (transcript: string) => void,
): VoiceSession {
  let recognition: SpeechRecognizer | undefined
  let phase: 'idle' | 'requesting' | 'listening' | 'finishing' = 'idle'
  let timeout: ReturnType<typeof setTimeout> | undefined
  let transcript = ''
  let finalTranscript = ''

  function release(hard: boolean) {
    clearTimeout(timeout)
    const current = recognition
    recognition = undefined
    phase = 'idle'
    if (!current) return
    current.onstart = current.onresult = current.onerror = current.onend = null
    if (hard) {
      try {
        current.abort()
      } catch {
        /* The browser has already ended the session. */
      }
    }
  }

  function finish(state: VoiceState, hard = false) {
    release(hard)
    onState(state)
  }

  function result() {
    if (finalTranscript && finalTranscript !== transcript)
      onTranscript(finalTranscript)
    return transcript
      ? ({ phase: 'done' } as const)
      : ({ phase: 'error', error: 'no-speech' } as const)
  }

  return {
    start() {
      if (recognition) return
      transcript = ''
      finalTranscript = ''
      try {
        const current = new Recognition()
        recognition = current
        current.lang = 'ru-RU'
        current.interimResults = true
        current.continuous = false
        current.onstart = () => {
          if (recognition !== current || phase !== 'requesting') return
          phase = 'listening'
          onState({ phase })
        }
        current.onresult = (event) => {
          if (recognition !== current) return
          const results = Array.from(event.results)
          const join = (items: SpeechResult[]) =>
            items
              .map((item) => item[0]?.transcript.trim() ?? '')
              .filter(Boolean)
              .join(' ')
          finalTranscript = join(results.filter((item) => item.isFinal))
          const interim = join(results.filter((item) => !item.isFinal))
          const text = [finalTranscript, interim].filter(Boolean).join(' ')
          if (text === transcript) return
          transcript = text
          onTranscript(text)
        }
        current.onerror = ({ error }) => {
          if (recognition === current)
            finish({ phase: 'error', error: speechError(error) }, true)
        }
        current.onend = () => {
          if (recognition === current) finish(result())
        }
        phase = 'requesting'
        onState({ phase })
        current.start()
      } catch (error) {
        const name = error instanceof Error ? error.name : ''
        finish(
          {
            phase: 'error',
            error:
              name === 'NotAllowedError' || name === 'SecurityError'
                ? 'not-allowed'
                : name === 'NotFoundError'
                  ? 'audio-capture'
                  : 'unavailable',
          },
          true,
        )
      }
    },
    stop() {
      const current = recognition
      if (!current || phase === 'finishing') return
      if (phase === 'requesting') {
        finish({ phase: 'idle' }, true)
        return
      }
      phase = 'finishing'
      onState({ phase })
      // Some implementations omit 'end' after stopping.
      timeout = setTimeout(() => finish(result(), true), 2_500)
      try {
        current.stop()
      } catch {
        finish({ phase: 'error', error: 'aborted' }, true)
      }
    },
    abort() {
      release(true)
    },
  }
}
