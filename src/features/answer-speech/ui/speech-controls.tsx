import { useLanguage } from '@/shared/i18n'
import { useRef } from 'react'
import { Button, IconButton } from '@/shared/ui/button'
import { Icon } from '@/shared/ui/icon'
import type { AnswerSpeech } from '../model/use-answer-speech'

export function SpeechControls({
  speech,
  id,
  text,
  label,
}: {
  speech: AnswerSpeech
  id: string
  text: string
  label?: string
}) {
  const { language } = useLanguage()
  const en = language === 'en'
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
          ? (en ? 'Pause' : 'Пауза')
          : state?.status === 'paused'
            ? (en ? 'Resume' : 'Продолжить')
            : label ?? (en ? 'Read answer aloud' : 'Озвучить ответ')}
      </Button>
      {playing && (
        <IconButton
          aria-label={en ? 'Stop playback' : 'Остановить озвучивание'}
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
              ? (en ? 'Playback paused.' : 'Озвучивание на паузе.')
              : (en ? 'Playing answer.' : 'Идёт озвучивание.')
            : '')}
      </span>
    </div>
  )
}
