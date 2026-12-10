import { useLanguage } from '@/shared/i18n'
import { VoiceWave } from '@/shared/ui/voice-wave'
import { Button, IconButton } from '@/shared/ui/button'
import { Icon } from '@/shared/ui/icon'
import { speechErrors, type VoiceState } from '../model/speech-recognition'
import type { useVoiceInput } from '../model/use-voice-input'

type Voice = ReturnType<typeof useVoiceInput>

const copy = {
  ru: { listening: 'Слушаю тебя…', reconnecting: 'Продолжаю слушать…', requesting: 'Ожидаем разрешение на микрофон…', finishing: 'Завершаем распознавание…', done: 'Текст добавлен. Его можно отредактировать.', stop: 'Остановить диктовку', close: 'Закрыть подсказку о диктовке', start: 'Голосовой ввод', confirm: 'Начать диктовку', cancel: 'Отмена', privacy: 'Речь может обрабатываться сервисом браузера. В поле появится текст, который можно проверить перед отправкой.' },
  en: { listening: 'Listening…', reconnecting: 'Resuming listening…', requesting: 'Waiting for microphone permission…', finishing: 'Finishing dictation…', done: 'Text added. You can edit it.', stop: 'Finish dictation', close: 'Close dictation notice', start: 'Voice input', confirm: 'Start dictation', cancel: 'Cancel', privacy: 'Speech may be processed by your browser’s service. Review the text before sending.' },
} as const
const englishErrors: Record<keyof typeof speechErrors, string> = {
  unsupported: 'Voice input is unavailable in this browser. You can type instead.',
  'not-allowed': 'Microphone access denied. Check your browser permissions.',
  'audio-capture': 'Microphone unavailable. Check your connection.',
  'no-speech': 'No speech detected. Try again.',
  network: 'Speech recognition service unavailable. Check your internet connection.',
  aborted: 'Dictation interrupted. Try again or type instead.',
  unavailable: 'Could not start dictation. Try again or type instead.',
}

function voiceMessage(state: VoiceState, language: 'ru' | 'en') {
  switch (state.phase) {
    case 'error':
      return (language === 'en' ? englishErrors : speechErrors)[state.error]
    case 'listening':
      return copy[language].listening
    case 'reconnecting':
      return copy[language].reconnecting
    case 'requesting':
      return copy[language].requesting
    case 'finishing':
      return copy[language].finishing
    case 'done':
      return copy[language].done
    default:
      return undefined
  }
}

export function VoiceInputButton({
  voice,
  disabled,
}: {
  voice: Voice
  disabled?: boolean
}) {
  const { state, id } = voice
  const { language } = useLanguage()
  const labels = copy[language]
  const active =
    state.phase === 'listening' ||
    state.phase === 'reconnecting' ||
    state.phase === 'requesting' ||
    state.phase === 'finishing'
  const label = active
    ? labels.stop
    : state.phase === 'intro'
      ? labels.close
      : labels.start
  return (
    <IconButton
      type="button"
      variant={active ? 'secondary' : 'ghost'}
      aria-label={label}
      title={label}
      aria-pressed={active}
      aria-describedby={state.phase === 'idle' ? undefined : id}
      disabled={disabled || state.phase === 'finishing'}
      onClick={voice.toggle}
    >
      <Icon
        name={active ? 'check' : 'microphone'}
        className={
          state.phase === 'listening' ? 'motion-safe:animate-pulse' : undefined
        }
      />
    </IconButton>
  )
}

export function VoiceInputFeedback({ voice }: { voice: Voice }) {
  const { state, id } = voice
  const { language } = useLanguage()
  const labels = copy[language]
  if (state.phase === 'intro')
    return (
      <div
        id={id}
        className="motion-notice flex flex-wrap items-center gap-2 rounded-lg border border-border bg-surface p-3 text-sm"
      >
        <p>
          {labels.privacy}
        </p>
        <Button type="button" variant="secondary" onClick={voice.confirm}>
          {labels.confirm}
        </Button>
        <Button type="button" variant="ghost" onClick={voice.cancel}>
          {labels.cancel}
        </Button>
      </div>
    )
  const message = voiceMessage(state, language)
  const active = ['requesting', 'listening', 'reconnecting', 'finishing'].includes(state.phase)
  return message ? (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-surface px-3 py-1.5">
      {active && <VoiceWave active={state.phase === 'listening'} />}
      <p id={id} role={state.phase === 'error' ? 'alert' : 'status'} className="min-w-0 flex-1 text-sm text-muted-foreground">
        {message}
      </p>
      {active && <Button type="button" variant="ghost" onClick={voice.discard}>{labels.cancel}</Button>}
    </div>
  ) : null
}
