import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, useSearchParams } from 'react-router'
import { useAuth } from '@/features/auth'
import { prepareGuestDemo, type GuestResult } from '@/features/guest-demo'
import { retireGuestSession, setGuestMode } from '@/shared/api/supabase'
import { routes } from '@/shared/config/routes'
import { Button, ButtonLink } from '@/shared/ui/button'
import { PolyPersona } from '@/shared/ui/poly-persona'
import { Card } from '@/shared/ui/surfaces'
import { ErrorState, LoadingState } from '@/shared/ui/states'
import { TurnstileChallenge, useTurnstile } from '@/shared/ui/turnstile'

function GuestAccessEnded({ disabled = false }: { disabled?: boolean }) {
  const { t } = useTranslation()
  return (
    <div className="grid gap-3">
      <ErrorState message={t(disabled ? 'guestUnavailable' : 'guestAccessEnded')} />
      <div className="grid gap-2">
        {!disabled && <ButtonLink to={routes.demo} reloadDocument>{t('guestNewSession')}</ButtonLink>}
        <ButtonLink to={routes.register} variant="outline">{t('guestRegister')}</ButtonLink>
      </div>
    </div>
  )
}

function GuestWorkspace() {
  const { t } = useTranslation()
  const { t: authT } = useTranslation('auth')
  const captcha = useTurnstile()
  const { take, reset } = captcha
  const [attempt, setAttempt] = useState(0)
  const [failure, setFailure] = useState<Exclude<GuestResult['status'], 'ready'>>()

  useEffect(() => {
    let active = true
    void prepareGuestDemo(take).then(async (outcome) => {
      if (!active) return
      if (outcome.status !== 'ready') {
        if (outcome.status !== 'captcha_required') reset()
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
  }, [attempt, reset, take])

  if (!failure) return <div className="flex justify-center"><LoadingState label={t('guestLoading')} /></div>
  if (failure === 'expired') return <Navigate to={routes.demo + '?ended=1'} replace />
  if (failure === 'disabled') return <GuestAccessEnded disabled />
  if (failure === 'captcha_required' || failure === 'captcha_rejected') return (
    <div className="space-y-3">
      {failure === 'captcha_rejected' && <ErrorState message={authT('captchaUnavailable')} />}
      <div className="text-center">
        <TurnstileChallenge challenge={captcha} reserveSpace={false} />
      </div>
      <Button className="w-full" disabled={!captcha.ready} onClick={() => {
        setFailure(undefined)
        setAttempt((value) => value + 1)
      }}>{t('guestContinue')}</Button>
    </div>
  )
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
    <main className="grid min-h-dvh min-w-0 place-items-center px-4 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] wrap-anywhere">
      <Card className="w-full max-w-[26rem] space-y-6 p-4 sm:p-8">
        <header className="grid justify-items-center gap-2 text-center">
          <PolyPersona size={100} star motion="calm" className="mb-1" />
          <h1 className="text-h1 font-semibold tracking-tight">{t('guestTitle')}</h1>
          <p className="text-sm text-muted-foreground">{t('guestDescription')}</p>
        </header>
        {isLoading || guestEnding ? (
          <div className="flex justify-center"><LoadingState label={t('guestLoading')} /></div>
        ) : params.get('ended') === '1' ? <GuestAccessEnded /> : <GuestWorkspace />}
      </Card>
    </main>
  )
}
