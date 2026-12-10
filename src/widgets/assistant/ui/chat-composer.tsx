import { useTranslation } from 'react-i18next'
import { useEffect, useLayoutEffect, useRef } from 'react'
import {
  VoiceInputButton,
  VoiceInputFeedback,
  useVoiceInput,
} from '@/features/voice-input'
import { maxMessageLength } from '@/features/assistant-chat'
import { Button, IconButton } from '@/shared/ui/button'
import { Textarea } from '@/shared/ui/fields'
import { useTheme } from '@/shared/theme/theme-context'
import { Icon } from '@/shared/ui/icon'
import { shouldSubmitChatMessage } from '../model/chat-presentation'

export function ChatComposer({
  scope,
  draft,
  setDraft,
  waiting,
  stopping,
  disabled,
  notice,
  canRetry,
  onListening,
  send,
  cancel,
  retry,
}: {
  scope: string | null
  draft: string
  setDraft: (value: string) => void
  waiting: boolean
  stopping: boolean
  disabled: boolean
  notice: string | null
  canRetry: boolean
  onListening: (listening: boolean) => void
  send: (text: string) => void
  cancel: () => Promise<void>
  retry: () => void
}) {
  const { t } = useTranslation()
  const voiceEnabled = useTheme().preferences.voice
  const voice = useVoiceInput({
    value: draft,
    onChange: setDraft,
    maxLength: maxMessageLength,
    disabled: !voiceEnabled || disabled || waiting,
    scope,
  })
  const textarea = useRef<HTMLTextAreaElement>(null)
  const inputRow = useRef<HTMLDivElement>(null)
  const listening = voice.state.phase === 'listening' || voice.state.phase === 'reconnecting'
  const dictating = listening || voice.state.phase === 'requesting' || voice.state.phase === 'finishing'
  useEffect(() => {
    onListening(listening)
    return () => onListening(false)
  }, [listening, onListening])

  useLayoutEffect(() => {
    const field = textarea.current
    const row = inputRow.current
    if (!field || !row || CSS.supports('field-sizing', 'content')) return
    function fit() {
      if (!field || field.clientWidth === 0) return
      field.style.height = 'auto'
      field.style.height = field.scrollHeight + 'px'
    }
    fit()
    let width = row.clientWidth
    const observer = new ResizeObserver(() => {
      if (row.clientWidth === width) return
      width = row.clientWidth
      fit()
    })
    observer.observe(row)
    return () => observer.disconnect()
  }, [draft])

  return (
    <form
      className="flex shrink-0 flex-col gap-1.5"
      onSubmit={(event) => {
        event.preventDefault()
        if (!waiting && !disabled && !dictating) {
          voice.cancel()
          send(draft)
        }
      }}
    >
      <div
        className={
          notice || canRetry
            ? 'flex flex-wrap items-center justify-between gap-x-2 text-sm'
            : 'contents'
        }
      >
        <p role="status" className={notice ? 'motion-notice' : 'sr-only'}>
          {notice}
        </p>
        {canRetry && (
          <Button
            variant="ghost"
            disabled={waiting}
            onClick={(event) => {
              if (event.detail === 0)
                textarea.current?.focus({ preventScroll: true })
              voice.cancel()
              retry()
            }}
          >
            {t('retryQuestion')}
          </Button>
        )}
      </div>
      <div
        ref={inputRow}
        data-winter-cap
        className="a11y-field flex min-w-0 items-end gap-1 rounded-xl border border-control-border bg-surface p-1.5 sm:p-2"
      >
        <label htmlFor="assistant-message" className="sr-only">
          {t('chatMessage')}
        </label>
        <Textarea
          ref={textarea}
          id="assistant-message"
          rows={1}
          value={draft}
          onChange={(event) => voice.edit(event.target.value)}
          maxLength={maxMessageLength}
          disabled={disabled}
          placeholder={t('chatPlaceholder')}
          className="chat-composer-field flex-1 resize-none border-0 bg-transparent py-2.5 [field-sizing:content]"
          onKeyDown={(event) => {
            if (
              shouldSubmitChatMessage(
                event.key,
                event.shiftKey,
                event.nativeEvent.isComposing,
                window.matchMedia('(any-hover: hover) and (any-pointer: fine)')
                  .matches,
              )
            ) {
              event.preventDefault()
              if (!waiting && !dictating && draft.trim())
                event.currentTarget.form?.requestSubmit()
            }
          }}
        />
        {voiceEnabled && (
          <VoiceInputButton voice={voice} disabled={disabled || waiting} />
        )}
        {waiting ? (
          <IconButton
            type="button"
            aria-label={t('stopGeneration')}
            title={t('stopGeneration')}
            variant="outline"
            disabled={stopping}
            onClick={(event) => {
              if (event.detail === 0)
                textarea.current?.focus({ preventScroll: true })
              void cancel()
            }}
          >
            <Icon name="close" />
          </IconButton>
        ) : (
          <IconButton
            type="submit"
            aria-label={t('sendMessage')}
            title={t('sendMessage')}
            variant="default"
            className="bg-primary text-white"
            disabled={disabled || dictating || !draft.trim()}
            onClick={(event) => {
              if (event.detail === 0)
                textarea.current?.focus({ preventScroll: true })
            }}
          >
            <Icon name="send" className="text-white" />
          </IconButton>
        )}
      </div>
      {voiceEnabled && !waiting && !disabled && (
        <VoiceInputFeedback voice={voice} />
      )}
    </form>
  )
}
