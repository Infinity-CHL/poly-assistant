import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/shared/ui/button'
import { ErrorState } from '@/shared/ui/states'
import { useAuth } from '../model/auth-context'
import { googleLinkingEnabled, googleOAuthEnabled } from '../model/social-config'
import { socialProviders, type SocialIntent, type SocialProvider } from '../model/social-auth'

const googleMark = (
  <svg aria-hidden="true" focusable="false" viewBox="0 0 48 48" className="size-5 shrink-0">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.28 5.48-4.8 7.18l7.73 6C44.38 38.03 46.98 31.88 46.98 24.55Z" />
    <path fill="#FBBC05" d="M10.53 28.59a14.41 14.41 0 0 1 0-9.18l-7.98-6.19a24 24 0 0 0 0 21.56l7.98-6.19Z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.9-5.8l-7.74-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.5 42.62 14.62 48 24 48Z" />
  </svg>
)

export function SocialAction({ provider, intent, disabled, onPending }: {
  provider: SocialProvider
  intent: SocialIntent
  disabled?: boolean
  onPending?: (pending: boolean) => void
}) {
  const { t } = useTranslation('auth')
  const { social } = useAuth()
  const processing = useRef(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState(false)

  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return
      processing.current = false
      setPending(false)
      onPending?.(false)
    }
    window.addEventListener('pageshow', onPageShow)
    return () => window.removeEventListener('pageshow', onPageShow)
  }, [onPending])

  async function begin() {
    if (!social || processing.current || disabled) return
    processing.current = true
    onPending?.(true)
    setPending(true)
    setError(false)
    try {
      await social.startSocial(provider, intent)
    } catch {
      setError(true)
      processing.current = false
      setPending(false)
      onPending?.(false)
    }
  }

  if (!googleOAuthEnabled || !social || (intent.kind === 'link' && !googleLinkingEnabled)) return null
  return (
    <div className="grid min-w-0 gap-2">
      <Button className="w-full" variant="outline" type="button" disabled={disabled}
        loading={pending} onClick={() => void begin()}>
        {googleMark}
        {t(intent.kind === 'link' ? 'socialLink' : 'socialContinue', { provider: socialProviders[provider].name })}
      </Button>
      {error && <ErrorState message={t(intent.kind === 'link' ? 'socialLinkError' : 'socialError')} />}
    </div>
  )
}
