import { useLanguage } from '@/shared/i18n'
import { useCallback, useEffect, useRef, useState } from 'react'
import { speechChunks } from './speech-text'
import { localRussianVoices, selectRussianVoice } from './russian-voices'

type State = {
  id: string
  scope: string
  status: 'speaking' | 'paused' | 'error'
  error?: string
}

export function useAnswerSpeech(
  rate: number,
  viewScope: string,
  preferredVoice: string | null,
) {
  const { language } = useLanguage()
  const scope = viewScope + ':' + language
  const supported =
    typeof window !== 'undefined' &&
    Boolean(window.speechSynthesis && window.SpeechSynthesisUtterance)
  const [state, setState] = useState<State | null>(null)
  const playback = useRef<{
    id: string
    scope: string
    utterance: SpeechSynthesisUtterance | null
  }>(null)

  const cancel = useCallback(() => {
    if (!playback.current) return
    playback.current = null
    window.speechSynthesis.cancel()
  }, [])

  const stop = useCallback(() => {
    cancel()
    setState(null)
  }, [cancel])

  useEffect(() => {
    if (supported) window.speechSynthesis.getVoices()
    function onVisibilityChange() {
      if (document.hidden && playback.current) stop()
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange)
      cancel()
    }
  }, [scope, supported, stop, cancel])

  const speak = useCallback(
    (id: string, text: string) => {
      if (!supported || document.hidden) return
      cancel()
      const base = { id, scope }
      const chunks = speechChunks(text)
      if (!chunks.length) return
      const engine = window.speechSynthesis
      const voice = selectRussianVoice(
        localRussianVoices(engine.getVoices(), language),
        preferredVoice,
      )
      if (!voice) {
        setState({
          ...base,
          status: 'error',
          error: language === 'en'
            ? 'A local English voice is required. Check your device’s speech settings.'
            : 'Для озвучивания нужен локальный русский голос. Проверь настройки речи устройства.',
        })
        return
      }

      const localVoice = voice
      const request = {
        ...base,
        utterance: null as SpeechSynthesisUtterance | null,
      }
      playback.current = request
      setState({ ...base, status: 'speaking' })
      let index = 0

      function playNext() {
        if (playback.current !== request) return
        const chunk = chunks[index++]
        if (!chunk) {
          playback.current = null
          setState(null)
          return
        }
        try {
          const utterance = new SpeechSynthesisUtterance(chunk)
          request.utterance = utterance
          utterance.lang = localVoice.lang
          utterance.voice = localVoice
          utterance.rate = rate
          utterance.onend = playNext
          utterance.onerror = (event) => {
            if (playback.current !== request) return
            playback.current = null
            setState({
              ...base,
              status: 'error',
              error:
                event.error === 'not-allowed'
                  ? language === 'en' ? 'Your browser blocked autoplay. Select Read answer aloud.' : 'Браузер заблокировал автовоспроизведение. Нажми «Озвучить ответ».'
                  : language === 'en' ? 'We couldn’t play the answer. Try again.' : 'Не удалось воспроизвести речь. Попробуй ещё раз.',
            })
          }
          // Some engines keep the paused state after cancelling a previous answer.
          if (engine.paused) engine.resume()
          engine.speak(utterance)
        } catch {
          playback.current = null
          setState({
            ...base,
            status: 'error',
            error: language === 'en' ? 'Speech playback is unavailable.' : 'Озвучивание сейчас недоступно.',
          })
        }
      }

      playNext()
    },
    [cancel, rate, scope, supported, preferredVoice, language],
  )

  function toggle(id: string, text: string) {
    if (playback.current?.id !== id || state?.scope !== scope) {
      speak(id, text)
    } else if (state.status === 'paused') {
      window.speechSynthesis.resume()
      setState({ id, scope, status: 'speaking' })
    } else {
      window.speechSynthesis.pause()
      setState({ id, scope, status: 'paused' })
    }
  }

  return {
    supported,
    state: state?.scope === scope ? state : null,
    speak,
    toggle,
    stop,
  }
}

export type AnswerSpeech = ReturnType<typeof useAnswerSpeech>
