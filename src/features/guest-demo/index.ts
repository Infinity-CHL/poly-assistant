import { getGuestSupabaseClient } from '@/shared/api/supabase'
import { turnstileSiteKey } from '@/shared/ui/turnstile'
import { createGuestSession, type GuestResult } from './model/guest-session'

export type { GuestResult } from './model/guest-session'

let prepare: ReturnType<typeof createGuestSession> | undefined

export function prepareGuestDemo(takeCaptcha?: Parameters<ReturnType<typeof createGuestSession>>[0]): Promise<GuestResult> {
  const client = getGuestSupabaseClient()
  if (!client) return Promise.resolve({ status: 'unavailable' })
  prepare ??= createGuestSession(client, Boolean(turnstileSiteKey))
  return prepare(takeCaptcha)
}
