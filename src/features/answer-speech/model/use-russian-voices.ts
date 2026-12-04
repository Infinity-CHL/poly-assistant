import { useEffect, useState } from 'react'
import { localRussianVoices } from './russian-voices'

export function useRussianVoices() {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([])

  useEffect(() => {
    const engine = window.speechSynthesis
    if (!engine) return
    const refresh = () => setVoices(localRussianVoices(engine.getVoices()))
    engine.addEventListener('voiceschanged', refresh)
    window.addEventListener('focus', refresh)
    refresh()
    return () => {
      engine.removeEventListener('voiceschanged', refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [])

  return voices
}
