import { Link, Navigate, Outlet, useLocation } from 'react-router'
import { Button } from '@/shared/ui/button'
import { BrandLogo } from '@/shared/ui/brand-logo'
import { PolyPersona } from '@/shared/ui/poly-persona'
import { ErrorState, LoadingState } from '@/shared/ui/states'
import { brand } from '@/shared/config/brand'
import { routes } from '@/shared/config/routes'
import { useAuth } from '../model/auth-context'
import {
  guardDecision,
  isComplete,
  safeDestination,
  type StudentRole,
} from '../model/auth-rules'

export function AuthLayout() {
  const { pathname } = useLocation()
  const brandPanel =
    pathname === routes.login ||
    pathname === routes.register ||
    pathname === routes.onboarding
  return (
    <main className="auth-layout grid place-items-center">
      <div
        className={
          brandPanel
            ? 'grid w-full max-w-5xl overflow-hidden rounded-xl border border-border bg-surface lg:grid-cols-[1fr_1.05fr]'
            : 'w-full max-w-md rounded-xl border border-border bg-surface'
        }
      >
        {brandPanel && (
          <section
            className="relative hidden min-w-0 overflow-hidden bg-assistant-surface p-10 lg:flex lg:flex-col lg:justify-center"
            aria-label={brand.tagline}
          >
            <div className="relative mb-6 grid w-fit place-items-center text-accent-foreground">
              <span className="hero-orbits size-64" />
              <PolyPersona state="greeting" size={220} className="relative" />
            </div>
            <p className="text-display font-semibold tracking-tight">
              {brand.displayName}
            </p>
            <p className="mt-2 max-w-sm text-assistant-muted">
              {brand.tagline}
            </p>
          </section>
        )}
        <div className="min-w-0 p-4 sm:p-8 lg:p-10">
          <Link
            to={routes.home}
            className="mb-3 inline-flex rounded-md lg:mb-5"
            aria-label={brand.displayName + ' — главная'}
          >
            <BrandLogo />
          </Link>
          <Outlet />
        </div>
      </div>
    </main>
  )
}

function Guard({ mode }: { mode: 'private' | 'public' | 'onboarding' }) {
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
  switch (decision) {
    case 'loading':
      return (
        <main className="auth-layout grid place-items-center">
          <LoadingState label="Проверяем доступ…" />
        </main>
      )
    case 'error':
      return (
        <main className="auth-layout grid place-items-center">
          <div className="w-full max-w-md space-y-3">
            <ErrorState
              message="Не удалось загрузить профиль."
              retry={() => void auth.refreshProfile()}
            />
            <Button
              variant="outline"
              onClick={() => void auth.signOut().catch(() => undefined)}
            >
              Выйти
            </Button>
          </div>
        </main>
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
  const auth = useAuth()
  if (auth.isLoading || auth.isProfileLoading)
    return <p role="status">Проверяем доступ…</p>
  if (!auth.isAuthenticated || auth.recovery)
    return <Navigate replace to={routes.login} />
  // There is currently no server-assigned elevated role in the schema.
  return auth.profile && allowed.includes('student') ? (
    <Outlet />
  ) : (
    <p role="alert">Доступ запрещён.</p>
  )
}
