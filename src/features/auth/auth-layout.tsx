import { LanguagePicker } from '@/shared/ui/language-picker'
import { useState } from 'react'
import { Outlet, useLocation } from 'react-router'
import { PolyPersona } from '@/shared/ui/poly-persona'
import { Badge } from '@/shared/ui/surfaces'
import { brand } from '@/shared/config/brand'
import { routes } from '@/shared/config/routes'
import { authPersonaContext, type AuthPersonaCue } from './model/auth-persona'
import { useAuth } from './model/auth-context'

function AuthCard({ pathname }: { pathname: string }) {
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
        <LanguagePicker dropdown short />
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
      <div className="rounded-xl border border-border bg-surface p-4 sm:p-6">
        <authPersonaContext.Provider value={setCue}>
          <Outlet />
        </authPersonaContext.Provider>
      </div>
    </div>
  )
}

export function AuthLayout() {
  const { pathname } = useLocation()
  return (
    <main className="auth-layout grid place-items-center">
      <AuthCard key={pathname} pathname={pathname} />
    </main>
  )
}
