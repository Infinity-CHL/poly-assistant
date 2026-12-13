import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useLanguage } from '@/shared/i18n'
import { useTheme } from '@/shared/theme/theme-context'
import { Button } from '../button'
import { loadTurnstile, type TurnstileApi } from './api'
import type { useTurnstile } from './use-turnstile'

export function TurnstileChallenge({ challenge }: { challenge: ReturnType<typeof useTurnstile> }) {
  const { t } = useTranslation('auth')
  const { language } = useLanguage()
  const { resolved } = useTheme()
  const host = useRef<HTMLDivElement>(null)
  const { siteKey, status, generation, report, reset } = challenge

  useEffect(() => {
    const element = host.current
    if (!siteKey || !element) return
    let active = true
    let api: TurnstileApi | undefined
    let widget: string | undefined
    void loadTurnstile().then((loaded) => {
      if (!active) return
      report(generation, 'loading')
      api = loaded
      widget = api.render(element, {
        sitekey: siteKey,
        language,
        theme: resolved,
        size: 'compact',
        appearance: 'interaction-only',
        retry: 'never',
        'response-field': false,
        'refresh-expired': 'never',
        'refresh-timeout': 'never',
        callback: (token) => { if (active) report(generation, 'ready', token) },
        'error-callback': () => {
          if (active) report(generation, 'error')
          return true
        },
        'expired-callback': () => { if (active) report(generation, 'expired') },
        'timeout-callback': () => { if (active) report(generation, 'expired') },
        'unsupported-callback': () => { if (active) report(generation, 'error') },
      })
    }).catch(() => { if (active) report(generation, 'error') })
    return () => {
      active = false
      if (widget !== undefined) api?.remove(widget)
    }
  }, [siteKey, generation, report, resolved, language])

  if (!siteKey) return null
  return (
    <div className="min-w-0 space-y-2">
      <div ref={host} />
      {status === 'loading' && <p role="status" className="text-sm text-muted-foreground">{t('captchaLoading')}</p>}
      {(status === 'error' || status === 'expired') && (
        <div className="space-y-2">
          <p role="alert" className="text-sm text-destructive">
            {t(status === 'expired' ? 'captchaExpired' : 'captchaUnavailable')}
          </p>
          <Button type="button" variant="outline" onClick={reset}>{t('captchaRetry')}</Button>
        </div>
      )}
    </div>
  )
}
