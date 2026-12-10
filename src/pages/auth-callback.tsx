import { useTranslation } from 'react-i18next'
import { useEffect, useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router'
import { useAuth, validAuthCode } from '@/features/auth'
import { routes } from '@/shared/config/routes'
import { ErrorState, LoadingState } from '@/shared/ui/states'

let pending: { code: string; work: Promise<void> } | undefined

export default function AuthCallbackPage() {
  const { t: localT } = useTranslation('auth')
  const [params] = useSearchParams()
  const { exchange, isLoading, configured } = useAuth()
  const candidate = params.get('code')
  const code = validAuthCode(candidate) ? candidate : null
  const [result, setResult] = useState<'ready' | 'error' | null>(null)

  useEffect(() => {
    if (isLoading || !configured || !code || params.has('error')) return
    let active = true
    if (pending?.code !== code) pending = { code, work: exchange(code) }
    void pending.work.then(
      () => {
        if (active) setResult('ready')
      },
      () => {
        if (active) setResult('error')
      },
    )
    return () => {
      active = false
    }
  }, [code, configured, exchange, isLoading, params])

  if (result === 'ready') return <Navigate replace to={routes.home} />
  const failed =
    !code || !configured || result === 'error' || params.has('error')
  return (
    <section className="space-y-3">
      <h1 className="text-h1 font-semibold tracking-tight">
        {localT('verifyAccount')}
      </h1>
      {failed ? (
        <>
          <ErrorState message={localT('callbackError')} />
          <Link
            className="inline-flex min-h-11 items-center rounded-md font-semibold text-accent-foreground underline underline-offset-4"
            to={routes.login}
          >
            {localT('callbackBack')}
          </Link>
        </>
      ) : (
        <LoadingState label={localT('callbackLoading')} />
      )}
    </section>
  )
}
