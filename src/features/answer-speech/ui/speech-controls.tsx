import { useRef } from 'react'
import { Button, IconButton } from '@/shared/ui/button'
import { Icon } from '@/shared/ui/icon'
import type { AnswerSpeech } from '../model/use-answer-speech'

export function SpeechControls({
  speech,
  id,
  text,
  label = 'Озвучить ответ',
}: {
  speech: AnswerSpeech
  id: string
  text: string
  label?: string
}) {
  const play = useRef<HTMLButtonElement>(null)
  if (!speech.supported) return null
  const state = speech.state?.id === id ? speech.state : null
  const playing = state?.status === 'speaking' || state?.status === 'paused'
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1">
      <Button
        ref={play}
        variant="ghost"
        className="max-w-full whitespace-normal text-left"
        onClick={() => speech.toggle(id, text)}
      >
        {state?.status === 'speaking'
          ? 'Пауза'
          : state?.status === 'paused'
            ? 'Продолжить'
            : label}
      </Button>
      {playing && (
        <IconButton
          aria-label="Остановить озвучивание"
          onClick={() => {
            play.current?.focus({ preventScroll: true })
            speech.stop()
          }}
        >
          <Icon name="close" />
        </IconButton>
      )}
      <span
        role="status"
        className={
          state?.error
            ? 'w-full text-sm text-destructive wrap-anywhere'
            : 'sr-only'
        }
      >
        {state?.error ??
          (playing
            ? state?.status === 'paused'
              ? 'Озвучивание на паузе.'
              : 'Идёт озвучивание.'
            : '')}
      </span>
    </div>
  )
}
