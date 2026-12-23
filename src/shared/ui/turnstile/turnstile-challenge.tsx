import { useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLanguage } from '@/shared/i18n'
import { useTheme } from '@/shared/theme/theme-context'
import { Button } from '../button'
import { loadTurnstile, type TurnstileApi } from './api'
import { reportTurnstileIssue, turnstileFailure } from './diagnostics'
import { tokenLifetimeMs, type useTurnstile } from './use-turnstile'

const failureMessages = {
  error: 'captchaUnavailable',
  configuration: 'captchaConfiguration',
  browser: 'captchaBrowser',
  clock: 'captchaClock',
  expired: 'captchaExpired',
  timeout: 'captchaTimeout',
} as const

export function TurnstileChallenge({
  challenge,
  reserveSpace = true,
}: {
  challenge: ReturnType<typeof useTurnstile>
  reserveSpace?: boolean
}) {
  const { t } = useTranslation('auth')
  const { language } = useLanguage()
  const { resolved } = useTheme()
  const host = useRef<HTMLDivElement>(null)
  const { siteKey, status, generation, report, reset, retry, retryDelay } = challenge
  const [size, setSize] = useState<'compact' | 'flexible' | null>(null)
  const [interactive, setInteractive] = useState(false)

  useLayoutEffect(() => {
    const element = host.current
    if (!siteKey || !element) return
    const measure = () => setSize(element.clientWidth >= 300 ? 'flexible' : 'compact')
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [siteKey])

  useLayoutEffect(() => {
    const element = host.current
    if (!siteKey || !element || !size) return
    let active = true
    let failed = false
    let completed = false
    let api: TurnstileApi | undefined
    let widget: string | undefined
    let quietTimeout: number | undefined
    let expiryTimeout: number | undefined
    let retryTimeout: number | undefined
    setInteractive(false)
    report(generation, 'loading')

    function fail(status: keyof typeof failureMessages, automatic = false) {
      if (!active || failed) return false
      failed = true
      window.clearTimeout(quietTimeout)
      window.clearTimeout(expiryTimeout)
      if (automatic && !completed && retryDelay !== undefined) {
        report(generation, 'retrying')
        retryTimeout = window.setTimeout(() => retry(generation), retryDelay)
      } else report(generation, status)
      return true
    }
    function timeout() {
      if (fail('timeout')) reportTurnstileIssue('widget-timeout')
    }
    void loadTurnstile().then((loaded) => {
      if (!active) return
      api = loaded
      quietTimeout = window.setTimeout(timeout, 45_000)
      widget = api.render(element, {
        sitekey: siteKey,
        language,
        theme: resolved,
        size,
        appearance: 'interaction-only',
        retry: 'never',
        'response-field': false,
        'refresh-expired': 'never',
        'refresh-timeout': 'never',
        // Let Cloudflare time an interactive challenge once the iframe is shown.
        'before-interactive-callback': () => {
          if (!active || failed) return
          window.clearTimeout(quietTimeout)
          setInteractive(true)
        },
        callback: (token) => {
          if (!active || failed || completed) return
          if (typeof token !== 'string' || !token.trim() || token.length > 2048) {
            if (fail('error')) reportTurnstileIssue('widget-error')
            return
          }
          completed = true
          window.clearTimeout(quietTimeout)
          report(generation, 'ready', token)
          expiryTimeout = window.setTimeout(() => { fail('expired') }, tokenLifetimeMs)
        },
        'error-callback': (code) => {
          const failure = turnstileFailure(code)
          if (fail(failure.status, failure.automatic)) reportTurnstileIssue('widget-error', code)
          return true
        },
        'expired-callback': () => { fail('expired') },
        'timeout-callback': timeout,
        'unsupported-callback': () => {
          if (fail('browser')) reportTurnstileIssue('widget-unsupported')
        },
      })
    }, () => { fail('error') }).catch(() => {
      if (fail('error')) reportTurnstileIssue('widget-render')
    })
    return () => {
      active = false
      window.clearTimeout(quietTimeout)
      window.clearTimeout(expiryTimeout)
      window.clearTimeout(retryTimeout)
      if (widget !== undefined) api?.remove(widget)
    }
  }, [siteKey, generation, report, resolved, language, size, retry, retryDelay])

  if (!siteKey) return null
  return (
    <div className={`grid min-w-0 items-start ${reserveSpace ? (size === 'flexible' ? 'min-h-[65px]' : 'min-h-[140px]') : ''}`}>
      <div ref={host} className={`col-start-1 row-start-1 min-w-0 ${!reserveSpace && size === 'compact' ? 'grid justify-items-center' : ''}`} />
      {status === 'loading' && !interactive && <p role="status" className="col-start-1 row-start-1 text-sm text-muted-foreground">{t('captchaLoading')}</p>}
      {status === 'retrying' && <p role="status" className="col-start-1 row-start-2 text-sm text-muted-foreground">{t('captchaRetrying')}</p>}
      {status in failureMessages && (
        <div className="col-start-1 row-start-2 space-y-2">
          <p role="alert" className="text-sm text-destructive">
            {t(failureMessages[status as keyof typeof failureMessages])}
          </p>
          {status === 'error' && <p className="text-sm text-muted-foreground">{t('captchaNetworkHint')}</p>}
          {status !== 'configuration' && <Button type="button" variant="outline" onClick={reset}>{t('captchaRetry')}</Button>}
        </div>
      )}
    </div>
  )
}
