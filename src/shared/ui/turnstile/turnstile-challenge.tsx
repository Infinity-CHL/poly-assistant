import { useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLanguage } from '@/shared/i18n'
import { useTheme } from '@/shared/theme/theme-context'
import { Button } from '../button'
import { loadTurnstile, type TurnstileApi } from './api'
import { reportTurnstileIssue } from './diagnostics'
import type { useTurnstile } from './use-turnstile'

const failureMessages = {
  error: 'captchaUnavailable',
  expired: 'captchaExpired',
  timeout: 'captchaTimeout',
} as const

export function TurnstileChallenge({ challenge }: { challenge: ReturnType<typeof useTurnstile> }) {
  const { t } = useTranslation('auth')
  const { language } = useLanguage()
  const { resolved } = useTheme()
  const host = useRef<HTMLDivElement>(null)
  const { siteKey, status, generation, report, reset } = challenge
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
    setInteractive(false)
    report(generation, 'loading')

    function fail(status: keyof typeof failureMessages) {
      if (!active || failed) return false
      failed = true
      window.clearTimeout(quietTimeout)
      report(generation, status)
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
          if (typeof token !== 'string' || !token || token.length > 2048) {
            if (fail('error')) reportTurnstileIssue('widget-error')
            return
          }
          completed = true
          window.clearTimeout(quietTimeout)
          report(generation, 'ready', token)
        },
        'error-callback': (code) => {
          const status = code === '110600' || code === '110620' ? 'timeout' : 'error'
          if (fail(status)) reportTurnstileIssue('widget-error', code)
          return true
        },
        'expired-callback': () => { fail('expired') },
        'timeout-callback': timeout,
        'unsupported-callback': () => {
          if (fail('error')) reportTurnstileIssue('widget-unsupported')
        },
      })
    }, () => { fail('error') }).catch(() => {
      if (fail('error')) reportTurnstileIssue('widget-render')
    })
    return () => {
      active = false
      window.clearTimeout(quietTimeout)
      if (widget !== undefined) api?.remove(widget)
    }
  }, [siteKey, generation, report, resolved, language, size])

  if (!siteKey) return null
  return (
    <div className={`grid min-w-0 items-start ${size === 'flexible' ? 'min-h-[65px]' : 'min-h-[140px]'}`}>
      <div ref={host} className="col-start-1 row-start-1 min-w-0" />
      {status === 'loading' && !interactive && <p role="status" className="col-start-1 row-start-1 text-sm text-muted-foreground">{t('captchaLoading')}</p>}
      {status in failureMessages && (
        <div className="col-start-1 row-start-2 space-y-2">
          <p role="alert" className="text-sm text-destructive">
            {t(failureMessages[status as keyof typeof failureMessages])}
          </p>
          <Button type="button" variant="outline" onClick={reset}>{t('captchaRetry')}</Button>
        </div>
      )}
    </div>
  )
}
