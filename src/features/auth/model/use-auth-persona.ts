import { useContext, useLayoutEffect } from 'react'
import { authPersonaContext } from './auth-persona'

export function useAuthPersona({
  field,
  enabled = true,
  position = 0,
  passwordVisible = false,
  pending,
  reaction,
}: {
  enabled?: boolean
  field: 'email' | 'password' | 'otp' | null
  position?: number
  passwordVisible?: boolean
  pending: boolean
  reaction: 'success' | 'error' | null
}) {
  const update = useContext(authPersonaContext)
  useLayoutEffect(() => {
    if (!enabled) return
    const gaze = passwordVisible
      ? { direction: 'away' as const }
      : field === 'password'
        ? { direction: 'hidden' as const }
        : field === 'email' || field === 'otp'
          ? {
              direction:
                field === 'email' ? ('input' as const) : ('otp' as const),
              position,
            }
          : undefined
    update?.({ state: pending ? 'thinking' : (reaction ?? 'idle'), gaze })
  }, [enabled, field, pending, position, passwordVisible, reaction, update])
}
