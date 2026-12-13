import { useCallback, useRef, useState } from 'react'

export const turnstileSiteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY?.trim()

type Status = 'loading' | 'ready' | 'error' | 'expired' | 'timeout' | 'used'
type Report = Exclude<Status, 'used'>
export type CaptchaInput = { captchaToken?: string }

export function useTurnstile(enabled = true) {
  const siteKey = enabled ? turnstileSiteKey : undefined
  const [status, setStatus] = useState<Status>('loading')
  const [generation, setGeneration] = useState(0)
  const current = useRef({ generation: 0, used: false, token: '', expiresAt: 0 })

  const report = useCallback((generation: number, status: Report, token = '') => {
    const challenge = current.current
    if (generation !== challenge.generation || challenge.used) return
    challenge.token = status === 'ready' ? token : ''
    challenge.expiresAt = Date.now() + 300_000
    setStatus(status)
  }, [])

  const reset = useCallback(() => {
    if (!siteKey) return
    const generation = current.current.generation + 1
    current.current = { generation, used: false, token: '', expiresAt: 0 }
    setGeneration(generation)
    setStatus('loading')
  }, [siteKey])

  const take = useCallback((): CaptchaInput | null => {
    if (!siteKey) return {}
    const challenge = current.current
    if (!challenge.token || challenge.used) return null
    if (Date.now() >= challenge.expiresAt) {
      report(challenge.generation, 'expired')
      return null
    }
    const captchaToken = challenge.token
    challenge.token = ''
    challenge.used = true
    setStatus('used')
    return { captchaToken }
  }, [siteKey, report])

  return { siteKey, status, generation, report, reset, take, ready: !siteKey || status === 'ready' }
}
