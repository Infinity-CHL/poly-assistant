import { useTranslation } from 'react-i18next'
import { LanguagePicker } from '@/shared/ui/language-picker'
import { confirmLanguage, hasLanguagePreference, useLanguage } from '@/shared/i18n'
import { useState } from 'react'
import { Outlet, useLocation } from 'react-router'
import { Button } from '@/shared/ui/button'
import { PolyPersona } from '@/shared/ui/poly-persona'
import { Badge, Card } from '@/shared/ui/surfaces'
import { brand } from '@/shared/config/brand'
import { LoadingState } from '@/shared/ui/states'
import { routes } from '@/shared/config/routes'
import { authPersonaContext, type AuthPersonaCue } from './model/auth-persona'
import { useAuth } from './model/auth-context'

function LanguageEntry({ onContinue }: { onContinue: () => void }) {
  const { language } = useLanguage()
  const { t } = useTranslation()
  const [pending, setPending] = useState(false)
  return (
    <Card className="grid w-full max-w-sm gap-4 text-center">
      <PolyPersona size={112} star motion="calm" className="mx-auto" />
      <h1 className="text-h2 font-semibold">{t('chooseAppLanguage')}</h1>
      <p className="text-sm text-muted-foreground">{t('chooseAppLanguageHint')}</p>
      <div className="grid gap-2">
        {(['ru', 'en'] as const).map((value) => (
          <Button key={value} lang={value} variant={language === value ? 'secondary' : 'outline'}
            disabled={pending} onClick={() => {
              setPending(true)
              void confirmLanguage(value).then(onContinue).finally(() => setPending(false))
            }}>
            {value === 'ru' ? 'Русский' : 'English'}
          </Button>
        ))}
      </div>
    </Card>
  )
}

function AuthCard({ pathname }: { pathname: string }) {
  const auth = useAuth()
  const [cue, setCue] = useState<AuthPersonaCue>({ state: 'idle' })
  const signInRoute = pathname === routes.login || pathname === routes.register
  const [languageReady, setLanguageReady] = useState(hasLanguagePreference)
  const showPersona =
    signInRoute ||
    pathname === routes.forgotPassword ||
    pathname === routes.resetPassword
  const signedIn =
    signInRoute && cue.state === 'thinking' && auth.isAuthenticated
  if (signInRoute && !languageReady) {
    if (auth.isLoading) return <LoadingState />
    if (!auth.isAuthenticated) return <LanguageEntry onContinue={() => setLanguageReady(true)} />
  }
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
