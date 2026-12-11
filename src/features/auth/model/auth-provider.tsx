import {dataApiError, isTemporaryQueryError} from '@/shared/api/query-errors'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getSupabaseClient } from '@/shared/api/supabase'
import { forgetHomeQuestion } from '@/shared/lib/home-question'
import { stopBrowserPush } from '@/shared/lib/browser-push'
import { createAuthService } from '../api/service'
import { authContext } from './auth-context'
import { accountChanged, sessionEvent, type SessionState } from './auth-rules'

const recoveryKey = 'poly-assistant:password-recovery'

function unavailable(): never {
  throw new Error('Supabase не настроен')
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [client] = useState(getSupabaseClient)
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
        if (import.meta.env.VITE_WEB_PUSH_ENABLED === 'true')
          void stopBrowserPush().catch(() => undefined)
      }
      if (currentId.current !== id) forgetHomeQuestion(id)
      currentId.current = id
      let restoringRecovery = event === 'PASSWORD_RECOVERY'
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
      setState((previous) =>
        sessionEvent(
          previous,
          restoringRecovery ? 'PASSWORD_RECOVERY' : event,
          session,
        ),
      )
    })
    return () => subscription.unsubscribe()
  }, [client, cache])

  const user = state.session?.user ?? null
  const profile = useQuery({
    queryKey: ['profile', user?.id],
    enabled: Boolean(client && user && !state.recovery),
    staleTime: 60_000,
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
  const service = useMemo(
    () =>
      client
        ? createAuthService(client)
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

  return (
    <authContext.Provider
      value={{
        ...service,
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
