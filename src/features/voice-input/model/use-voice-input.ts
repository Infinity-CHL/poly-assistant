import { useCallback, useId, useLayoutEffect, useRef, useState } from 'react'
import {
  appendDictation,
  createVoiceSession,
  getSpeechRecognition,
  type VoiceSession,
  type VoiceState,
} from './speech-recognition'

import { speechLocales, useLanguage } from '@/shared/i18n'

const privacyKey = 'poly-voice-privacy-seen'
let explainedInTab = false

function hasSeenExplanation() {
  try {
    return explainedInTab || sessionStorage.getItem(privacyKey) === '1'
  } catch {
    return explainedInTab
  }
}

function markExplained() {
  explainedInTab = true
  try {
    sessionStorage.setItem(privacyKey, '1')
  } catch {
    /* Tab-local confirmation is enough. */
  }
}

export function useVoiceInput({
  value,
  onChange,
  maxLength,
  disabled = false,
  scope,
}: {
  value: string
  onChange: (text: string) => void
  maxLength: number
  disabled?: boolean
  scope?: string | null
}) {
  const id = useId()
  const { language } = useLanguage()
  const [state, setState] = useState<VoiceState>({ phase: 'idle' })
  const [binding, setBinding] = useState({ scope, disabled, language })
  if (binding.scope !== scope || binding.disabled !== disabled || binding.language !== language) {
    setBinding({ scope, disabled, language })
    setState({ phase: 'idle' })
  }
  const session = useRef<VoiceSession>(null)
  const originalDraft = useRef(value)

  const release = useCallback(() => {
    session.current?.abort()
    session.current = null
  }, [])

  const cancel = useCallback(() => {
    release()
    setState((current) =>
      current.phase === 'idle' ? current : { phase: 'idle' },
    )
  }, [release])

  useLayoutEffect(() => {
    const stopOnHide = () => {
      if (document.hidden && session.current) cancel()
    }
    const stopOnPageHide = () => {
      if (session.current) cancel()
    }
    document.addEventListener('visibilitychange', stopOnHide)
    window.addEventListener('pagehide', stopOnPageHide)
    return () => {
      release()
      document.removeEventListener('visibilitychange', stopOnHide)
      window.removeEventListener('pagehide', stopOnPageHide)
    }
  }, [cancel, disabled, release, scope, language])

  function start() {
    if (disabled || document.hidden || session.current) return
    const Recognition = getSpeechRecognition(
      window as Window & Parameters<typeof getSpeechRecognition>[0],
    )
    if (!Recognition) {
      setState({ phase: 'error', error: 'unsupported' })
      return
    }
    if (!hasSeenExplanation()) {
      setState({ phase: 'intro' })
      return
    }
    const initialText = value
    originalDraft.current = value
    const current = createVoiceSession(
      Recognition,
      (next) => {
        if (session.current !== current) return
        if (
          next.phase === 'idle' ||
          next.phase === 'done' ||
          next.phase === 'error'
        )
          session.current = null
        setState(next)
      },
      (transcript) => {
        if (session.current === current)
          onChange(appendDictation(initialText, transcript, maxLength))
      },
      speechLocales[language],
    )
    session.current = current
    current.start()
  }

  return {
    id,
    state,
    toggle: () => {
      if (session.current) session.current.stop()
      else if (state.phase === 'intro') cancel()
      else start()
    },
    confirm: () => {
      markExplained()
      start()
    },
    cancel,
    discard: () => {
      if (session.current) onChange(originalDraft.current)
      cancel()
    },
    edit: (text: string) => {
      if (session.current || state.phase !== 'idle') cancel()
      onChange(text)
    },
  }
}
