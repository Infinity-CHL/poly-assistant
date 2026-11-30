import { Button, IconButton } from '@/shared/ui/button'
import { Icon } from '@/shared/ui/icon'
import { speechErrors, type VoiceState } from '../model/speech-recognition'
import type { useVoiceInput } from '../model/use-voice-input'

type Voice = ReturnType<typeof useVoiceInput>

function voiceMessage(state: VoiceState) {
  switch (state.phase) {
    case 'error':
      return speechErrors[state.error]
    case 'listening':
      return 'Слушаю тебя…'
    case 'requesting':
      return 'Ожидаем разрешение на микрофон…'
    case 'finishing':
      return 'Завершаем распознавание…'
    case 'done':
      return 'Текст добавлен. Его можно отредактировать.'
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
  const active =
    state.phase === 'listening' ||
    state.phase === 'requesting' ||
    state.phase === 'finishing'
  const label = active
    ? 'Остановить диктовку'
    : state.phase === 'intro'
      ? 'Закрыть подсказку о диктовке'
      : 'Голосовой ввод'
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
        name="microphone"
        className={
          state.phase === 'listening' ? 'motion-safe:animate-pulse' : undefined
        }
      />
    </IconButton>
  )
}

export function VoiceInputFeedback({ voice }: { voice: Voice }) {
  const { state, id } = voice
  if (state.phase === 'intro')
    return (
      <div
        id={id}
        className="motion-notice flex flex-wrap items-center gap-2 rounded-lg border border-border bg-surface p-3 text-sm"
      >
        <p>
          Речь может обрабатываться сервисом браузера. В поле появится текст,
          который можно проверить перед отправкой.
        </p>
        <Button type="button" variant="secondary" onClick={voice.confirm}>
          Начать диктовку
        </Button>
        <Button type="button" variant="ghost" onClick={voice.cancel}>
          Отмена
        </Button>
      </div>
    )
  const message = voiceMessage(state)
  return message ? (
    <p
      id={id}
      role={state.phase === 'error' ? 'alert' : 'status'}
      className="text-sm text-muted-foreground"
    >
      {message}
    </p>
  ) : null
}
