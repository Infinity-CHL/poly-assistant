import { useCallback, useRef, useState } from 'react'

export const turnstileSiteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY?.trim()

const retryDelays = [750, 1500]
export const tokenLifetimeMs = 300_000
type Status = 'loading' | 'retrying' | 'ready' | 'error' | 'configuration' | 'browser' | 'clock' | 'expired' | 'timeout' | 'used'
type Report = Exclude<Status, 'used'>
export type CaptchaInput = { captchaToken?: string }

export function useTurnstile(enabled = true) {
  const siteKey = enabled ? turnstileSiteKey : undefined
  const [status, setStatus] = useState<Status>('loading')
  const [{ generation, retries }, setAttempt] = useState({ generation: 0, retries: 0 })
  const current = useRef({ generation: 0, used: false, token: '', expiresAt: 0, retries: 0 })

  const report = useCallback((generation: number, status: Report, token = '') => {
    const challenge = current.current
    if (generation !== challenge.generation || challenge.used) return
    challenge.token = status === 'ready' ? token : ''
    challenge.expiresAt = status === 'ready' ? Date.now() + tokenLifetimeMs : 0
    setStatus(status)
  }, [])

  const restart = useCallback((retries: number) => {
    if (!siteKey) return
    const generation = current.current.generation + 1
    current.current = { generation, used: false, token: '', expiresAt: 0, retries }
    setAttempt({ generation, retries })
    setStatus('loading')
  }, [siteKey])
  const reset = useCallback(() => restart(0), [restart])
  const retry = useCallback((generation: number) => {
    const challenge = current.current
    if (challenge.generation === generation && !challenge.used && challenge.retries < retryDelays.length)
      restart(challenge.retries + 1)
  }, [restart])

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

  return {
    siteKey, status, generation, report, reset, retry, take,
    retryDelay: retryDelays[retries],
    ready: !siteKey || status === 'ready',
  }
}
