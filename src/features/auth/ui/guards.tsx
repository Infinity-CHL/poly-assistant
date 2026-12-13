import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, Outlet, useLocation } from 'react-router'
import { isGuestMode, setGuestMode } from '@/shared/api/supabase'
import { Button } from '@/shared/ui/button'
import { Skeleton, SkeletonStatus } from '@/shared/ui/skeleton'
import { Card } from '@/shared/ui/surfaces'
import { ErrorState, LoadingState } from '@/shared/ui/states'
import { routes } from '@/shared/config/routes'
import { useAuth } from '../model/auth-context'
import {
  guardDecision,
  isComplete,
  safeDestination,
  type StudentRole,
} from '../model/auth-rules'

function Guard({ mode }: { mode: 'private' | 'public' | 'onboarding' }) {
  const { t: localT } = useTranslation('auth')
  const { t } = useTranslation()
  const auth = useAuth()
  const guest = isGuestMode()
  const expiry = auth.user?.is_anonymous ? Date.parse(auth.user.created_at) + 86_400_000 : undefined
  const [expired, setExpired] = useState(false)
  useEffect(() => {
    if (expiry === undefined || !Number.isFinite(expiry)) return
    const timeout = setTimeout(() => setExpired(true), Math.max(0, expiry - Date.now()))
    return () => clearTimeout(timeout)
  }, [expiry])
  function leaveGuest(destination: string) {
    setGuestMode(false)
    window.location.replace(destination)
  }
  const location = useLocation()
  const next = safeDestination(new URLSearchParams(location.search).get('next'))
  const decision = guardDecision(
    {
      loading: auth.isLoading,
      signedIn: auth.isAuthenticated,
      pending: auth.isProfileLoading,
      failed: auth.profileError,
      complete: isComplete(auth.profile),
      recovery: auth.recovery,
    },
    mode,
  )
  const StatusContainer = mode === 'private' ? 'main' : 'div'
  const statusClass =
    mode === 'private'
      ? 'auth-layout grid place-items-center'
      : 'grid place-items-center'
  if (guest && !auth.isLoading && (expired || !auth.user)) {
    return (
      <StatusContainer className={statusClass}>
        <div className="w-full max-w-md space-y-3">
          <ErrorState message={t('guestExpired')} />
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => leaveGuest(routes.register)}>{t('guestRegister')}</Button>
            <Button variant="outline" onClick={() => leaveGuest(routes.welcome)}>{t('guestExit')}</Button>
          </div>
        </div>
      </StatusContainer>
    )
  }
  switch (decision) {
    case 'loading':
      return (
        <StatusContainer className={statusClass}>
          {mode === 'private' && location.pathname === routes.profile ? (
            <Card className="w-full max-w-lg">
              <SkeletonStatus
                label={localT('loadingProfile')}
                className="space-y-4"
              >
                <div className="flex items-center gap-3">
                  <Skeleton className="size-12 shrink-0 rounded-full" />
                  <div className="w-full space-y-2">
                    <Skeleton className="h-5 w-2/3" />
                    <Skeleton className="h-4 w-1/2" />
                  </div>
                </div>
                <Skeleton className="h-11" />
                <Skeleton className="h-11" />
              </SkeletonStatus>
            </Card>
          ) : (
            <LoadingState label={localT('checkingAccess')} />
          )}
        </StatusContainer>
      )
    case 'error':
      return (
        <StatusContainer className={statusClass}>
          <div className="w-full max-w-md space-y-3">
            <ErrorState
              message={localT('profileFailed')}
              retry={() => void auth.refreshProfile()}
            />
            <Button
              variant="outline"
              onClick={() => guest ? leaveGuest(routes.welcome) : void auth.signOut().catch(() => undefined)}
            >
              {localT('signOut')}
            </Button>
          </div>
        </StatusContainer>
      )
    case 'reset':
      return <Navigate replace to={routes.resetPassword} />
    case 'login':
      return (
        <Navigate
          replace
          to={
            routes.login +
            '?next=' +
            encodeURIComponent(safeDestination(location.pathname + location.search))
          }
        />
      )
    case 'onboarding':
      return <Navigate replace to={routes.onboarding} />
    case 'home':
      return <Navigate replace to={mode === 'public' ? next : routes.home} />
    default:
      return <Outlet />
  }
}

export function ProtectedRoute() {
  return <Guard mode="private" />
}
export function PublicOnlyRoute() {
  return <Guard mode="public" />
}
export function OnboardingGuard() {
  return <Guard mode="onboarding" />
}

export function RoleGuard({ allowed }: { allowed: readonly StudentRole[] }) {
  const { t: localT } = useTranslation('auth')
  const auth = useAuth()
  if (auth.isLoading || auth.isProfileLoading)
    return <p role="status">{localT('checkingAccess')}</p>
  if (!auth.isAuthenticated || auth.recovery)
    return <Navigate replace to={routes.login} />
  // There is currently no server-assigned elevated role in the schema.
  return auth.profile && allowed.includes('student') ? (
    <Outlet />
  ) : (
    <p role="alert">{localT('forbidden')}</p>
  )
}
