import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, useLocation, useSearchParams } from 'react-router'
import { finishSocialCallback, googleOAuthEnabled, useAuth } from '@/features/auth'
import { routes } from '@/shared/config/routes'
import { ErrorState, LoadingState } from '@/shared/ui/states'

export default function SocialCallbackPage() {
  const { key } = useLocation()
  return <SocialCallback key={key} />
}

function SocialCallback() {
  const { t } = useTranslation('auth')
  const [params] = useSearchParams()
  const { hash } = useLocation()
  const { social, isLoading, recovery } = useAuth()
  const work = useRef<ReturnType<typeof finishSocialCallback>>(null)
  const [result, setResult] = useState<Awaited<ReturnType<typeof finishSocialCallback>>>()

  useEffect(() => {
    if (isLoading) return
    let mounted = true
    const query = new URLSearchParams(params)
    const fragment = new URLSearchParams(hash.slice(1))
    for (const key of ['error', 'error_code']) {
      if (!query.has(key) && fragment.has(key)) query.set(key, fragment.get(key)!)
    }
    work.current ??= social && googleOAuthEnabled && !recovery
      ? finishSocialCallback(query, social.exchangeSocial)
      : Promise.resolve({ kind: 'failed', back: routes.login })
    void work.current.then((outcome) => {
      if (!mounted) return
      // Remove transient parameters from history, including on errors.
      window.history.replaceState(window.history.state, '', routes.socialCallback)
      setResult(outcome)
    })
    return () => { mounted = false }
  }, [hash, isLoading, params, recovery, social])

  if (result?.kind === 'success') return <Navigate replace to={result.destination} />
  const failed = !googleOAuthEnabled || (!isLoading && (!social || recovery)) || Boolean(result)
  return (
    <section className="space-y-3">
      <h1 className="text-h2 font-semibold">{t('socialCallback')}</h1>
      {failed ? (
        <>
          <ErrorState message={t(result?.kind === 'cancelled' ? 'socialCancelled'
            : result?.expired ? 'socialExpired'
              : result?.back && result.back !== routes.login ? 'socialLinkError' : 'socialError')} />
          <Link className="inline-flex min-h-11 items-center rounded-md font-semibold text-accent-foreground underline"
            replace to={result?.back ?? routes.login}>
            {t(result?.back && result.back !== routes.login ? 'signInMethods' : 'callbackBack')}
          </Link>
        </>
      ) : <LoadingState label={t('callbackLoading')} />}
    </section>
  )
}
