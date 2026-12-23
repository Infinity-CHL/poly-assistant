import {dataApiError, isAccessError, isTemporaryQueryError} from '@/shared/api/query-errors'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getSupabaseClient, isGuestMode, retireGuestSession, setGuestMode } from '@/shared/api/supabase'
import { routes } from '@/shared/config/routes'
import { forgetHomeQuestion } from '@/shared/lib/home-question'
import { stopBrowserPush } from '@/shared/lib/browser-push'
import { turnstileSiteKey } from '@/shared/ui/turnstile'
import { createSocialAuth } from '../api/social-auth'
import { googleLinkingEnabled, googleOAuthEnabled } from './social-config'
import { createAuthService } from '../api/service'
import { authContext } from './auth-context'
import { accountChanged, sessionEvent, type SessionState } from './auth-rules'

const recoveryKey = 'poly-assistant:password-recovery'

function unavailable(): never {
  throw new Error('Supabase не настроен')
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [client] = useState(getSupabaseClient)
  const [guest] = useState(isGuestMode)
  const [guestExpired, setGuestExpired] = useState(false)
  const leavingGuest = useRef(false)
  const [state, setState] = useState<SessionState>({
    loaded: !client,
    session: null,
    recovery: false,
  })
  const currentId = useRef<string | null | undefined>(undefined)
  const cache = useQueryClient()
  useEffect(() => {
    if (!client) return
    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((event, session) => {
      const id = session?.user.id ?? null
      if (accountChanged(currentId.current, id)) {
        cache.clear()
        if (!guest && import.meta.env.VITE_WEB_PUSH_ENABLED === 'true')
          void stopBrowserPush().catch(() => undefined)
      }
      if (currentId.current !== id) forgetHomeQuestion(id)
      currentId.current = id
      let restoringRecovery = event === 'PASSWORD_RECOVERY'
      if (!guest) {
        try {
          if (event === 'PASSWORD_RECOVERY' && id)
            localStorage.setItem(recoveryKey, id)
          const recoveryAccount = localStorage.getItem(recoveryKey)
          if (event === 'SIGNED_OUT' || (id && recoveryAccount !== id))
            localStorage.removeItem(recoveryKey)
          restoringRecovery ||= Boolean(id && recoveryAccount === id)
        } catch {
          // Storage may be unavailable. The current recovery event still works.
        }
      }
      setState((previous) =>
        sessionEvent(
          previous,
          restoringRecovery ? 'PASSWORD_RECOVERY' : event,
          session,
        ),
      )
    })
    return () => subscription.unsubscribe()
  }, [client, cache, guest])

  const user = state.session?.user ?? null
  const profile = useQuery({
    queryKey: ['profile', user?.id],
    enabled: Boolean(client && user && !state.recovery),
    staleTime: 60_000,
    refetchInterval: guest ? 30_000 : false,
    refetchOnWindowFocus: guest ? 'always' : true,
    queryFn: async ({ signal }) => {
      if (!client || !user) throw new Error('Сессия недоступна')
      const { data, error, status } = await client
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .abortSignal(signal)
        .maybeSingle()
      if (error) throw dataApiError(error, status)
      if (!data) throw new Error('Профиль недоступен')
      return data
    },
  })
  const guestExpiry = guest && user ? Date.parse(user.created_at) + 86_400_000 : undefined
  useEffect(() => {
    if (guestExpiry === undefined) return
    const check = () => {
      if (Date.now() >= guestExpiry) setGuestExpired(true)
    }
    const timer = setTimeout(check, Math.max(0, guestExpiry - Date.now()))
    document.addEventListener('visibilitychange', check)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [guestExpiry])
  const guestEnding = guest && state.loaded && (
    !user || guestExpired || isAccessError(profile.error)
  )
  useEffect(() => {
    if (!guestEnding || leavingGuest.current || !isGuestMode()) return
    leavingGuest.current = true
    cache.clear()
    forgetHomeQuestion(null)
    void retireGuestSession().catch(() => undefined).finally(() => {
      setGuestMode(false)
      window.location.replace(routes.demo + '?ended=1')
    })
  }, [cache, guestEnding])

  const service = useMemo(
    () =>
      client
        ? createAuthService(client, Boolean(turnstileSiteKey))
        : {
            signIn: unavailable,
            signUp: unavailable,
            signOut: unavailable,
            requestReset: unavailable,
            resendSignup: unavailable,
            verifyEmailOtp: unavailable,
            updatePassword: unavailable,
            exchange: unavailable,
          },
    [client],
  )

  const social = useMemo(() => {
    const url = import.meta.env.VITE_SUPABASE_URL?.trim()
    return client && url && !guest
      ? createSocialAuth(client.auth, new URL(url).origin, googleOAuthEnabled, window, googleLinkingEnabled)
      : null
  }, [client, guest])

  return (
    <authContext.Provider
      value={{
        ...service,
        social,
        guestEnding,
        user,
        session: state.session,
        recovery: state.recovery,
        profile: profile.data ?? null,
        configured: Boolean(client),
        isLoading: !state.loaded,
        isAuthenticated: Boolean(user),
        isProfileLoading: Boolean(user && !state.recovery && profile.isPending),
        profileError: Boolean(user && profile.isError && (!profile.data || !isTemporaryQueryError(profile.error))),
        refreshProfile: profile.refetch,
      }}
    >
      {children}
    </authContext.Provider>
  )
}
