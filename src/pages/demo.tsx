import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, useSearchParams } from 'react-router'
import { useAuth } from '@/features/auth'
import { prepareGuestDemo, type GuestResult } from '@/features/guest-demo'
import { retireGuestSession, setGuestMode } from '@/shared/api/supabase'
import { routes } from '@/shared/config/routes'
import { ButtonLink } from '@/shared/ui/button'
import { LanguagePicker } from '@/shared/ui/language-picker'
import { PageHeader } from '@/shared/ui/page-heading'
import { ErrorState, LoadingState } from '@/shared/ui/states'

function GuestAccessEnded({ disabled = false }: { disabled?: boolean }) {
  const { t } = useTranslation()
  return (
    <div className="grid gap-3">
      <ErrorState message={t(disabled ? 'guestUnavailable' : 'guestAccessEnded')} />
      <div className="flex flex-wrap gap-2">
        {!disabled && <ButtonLink to={routes.demo} reloadDocument>{t('guestNewSession')}</ButtonLink>}
        <ButtonLink to={routes.register} variant="outline">{t('guestRegister')}</ButtonLink>
      </div>
    </div>
  )
}

function GuestWorkspace() {
  const { t } = useTranslation()
  const [attempt, setAttempt] = useState(0)
  const [failure, setFailure] = useState<Exclude<GuestResult['status'], 'ready'>>()

  useEffect(() => {
    let active = true
    void prepareGuestDemo().then(async (outcome) => {
      if (!active) return
      if (outcome.status !== 'ready') {
        if (outcome.status === 'expired' || outcome.status === 'disabled') {
          await retireGuestSession().catch(() => undefined)
          if (!active) return
        }
        setFailure(outcome.status)
        return
      }
      try {
        setGuestMode(true)
        window.location.replace(routes.home)
      } catch {
        setFailure('unavailable')
      }
    })
    return () => { active = false }
  }, [attempt])

  if (!failure) return <LoadingState label={t('guestLoading')} />
  if (failure === 'expired') return <Navigate to={routes.demo + '?ended=1'} replace />
  if (failure === 'disabled') return <GuestAccessEnded disabled />
  return <ErrorState message={t('guestUnavailable')} retry={() => {
    setFailure(undefined)
    setAttempt((value) => value + 1)
  }} />
}

export default function DemoPage() {
  const { t } = useTranslation()
  const { isLoading, user, recovery, guestEnding } = useAuth()
  const [params] = useSearchParams()
  if (!isLoading && user && !guestEnding) return <Navigate to={recovery ? routes.resetPassword : routes.home} replace />
  return (
    <main className="mx-auto max-w-3xl px-4 py-6 wrap-anywhere">
      <PageHeader title={t('guestTitle')} description={t('guestDescription')} action={<LanguagePicker dropdown short />} />
      {isLoading || guestEnding ? <LoadingState label={t('guestLoading')} />
        : params.get('ended') === '1' ? <GuestAccessEnded /> : <GuestWorkspace />}
      <ButtonLink className="mt-4" variant="outline" to={routes.welcome}>{t('guestBack')}</ButtonLink>
    </main>
  )
}
