import { i18n } from '@/shared/i18n'
import { useTranslation } from 'react-i18next'
import { LanguagePicker } from '@/shared/ui/language-picker'
import { useEffect, useState, type ReactNode } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router'
import { Button } from '@/shared/ui/button'
import { PolyPersona } from '@/shared/ui/poly-persona'
import { Skeleton, SkeletonStatus } from '@/shared/ui/skeleton'
import { Badge, Card } from '@/shared/ui/surfaces'
import { brand } from '@/shared/config/brand'
import { ErrorState, LoadingState } from '@/shared/ui/states'
import { routes } from '@/shared/config/routes'
import { authPersonaContext, type AuthPersonaCue } from '../model/auth-persona'
import { useAuth } from '../model/auth-context'
import {
  guardDecision,
  isComplete,
  safeDestination,
  type StudentRole,
} from '../model/auth-rules'

function AuthCard({
  pathname,
  beforeEntry,
}: {
  pathname: string
  beforeEntry?: ReactNode
}) {
  const auth = useAuth()
  const [cue, setCue] = useState<AuthPersonaCue>({ state: 'idle' })
  const signInRoute = pathname === routes.login || pathname === routes.register
  const showPersona =
    signInRoute ||
    pathname === routes.forgotPassword ||
    pathname === routes.resetPassword
  const signedIn =
    signInRoute && cue.state === 'thinking' && auth.isAuthenticated
  return (
    <div className="grid w-full min-w-0 max-w-md gap-3">
      <div className="justify-self-end">
        <LanguagePicker dropdown />
      </div>
      {showPersona && (
        <div>
          <PolyPersona
            star
            greet
            motion="calm"
            settle
            size={200}
            className="mx-auto w-[clamp(180px,48vw,220px)]"
            state={signedIn ? 'success' : cue.state}
            gaze={signedIn ? undefined : cue.gaze}
          />
          <div className="mt-1 flex items-center justify-center gap-2">
            <span className="text-h2 font-extrabold">{brand.displayName}</span>
            <Badge tone="brand">Beta</Badge>
          </div>
        </div>
      )}
      {signInRoute && !auth.isLoading && !auth.isAuthenticated && beforeEntry}
      <div className="rounded-xl border border-border bg-surface p-4 sm:p-6">
        <authPersonaContext.Provider value={setCue}>
          <Outlet />
        </authPersonaContext.Provider>
      </div>
    </div>
  )
}

function authTitles(): Record<string, string> {
  return {
    [routes.login]: i18n.t('loginTitle', { ns: 'auth' }),
    [routes.register]: i18n.t('registerTitle', { ns: 'auth' }),
    [routes.forgotPassword]: i18n.t('passwordRecovery', { ns: 'auth' }),
    [routes.resetPassword]: i18n.t('newPassword', { ns: 'auth' }),
    [routes.authCallback]: i18n.t('verifyAccount', { ns: 'auth' }),
    [routes.onboarding]: i18n.t('profileSetup', { ns: 'auth' }),
  }
}

export function AuthLayout({ beforeEntry }: { beforeEntry?: ReactNode }) {
  const { t: localT } = useTranslation('auth')
  const { pathname } = useLocation()
  useEffect(() => {
    document.title =
      (authTitles()[pathname] ?? localT('missingPage')) +
      ' · ' +
      brand.displayName
  }, [pathname, localT])
  return (
    <main className="auth-layout grid place-items-center">
      <AuthCard key={pathname} pathname={pathname} beforeEntry={beforeEntry} />
    </main>
  )
}

function Guard({ mode }: { mode: 'private' | 'public' | 'onboarding' }) {
  const { t: localT } = useTranslation('auth')
  const auth = useAuth()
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
              onClick={() => void auth.signOut().catch(() => undefined)}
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
            encodeURIComponent(safeDestination(location.pathname))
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
