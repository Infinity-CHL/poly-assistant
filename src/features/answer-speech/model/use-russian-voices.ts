import { useLanguage } from '@/shared/i18n'
import { useEffect, useState } from 'react'
import { localRussianVoices } from './russian-voices'

export function useRussianVoices() {
  const { language } = useLanguage()
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([])

  useEffect(() => {
    const engine = window.speechSynthesis
    if (!engine) return
    const refresh = () => setVoices(localRussianVoices(engine.getVoices(), language))
    engine.addEventListener('voiceschanged', refresh)
    window.addEventListener('focus', refresh)
    refresh()
    return () => {
      engine.removeEventListener('voiceschanged', refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [language])

  return voices
}
