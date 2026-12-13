import { getGuestSupabaseClient } from '@/shared/api/supabase'
import { createGuestSession, type GuestResult } from './model/guest-session'

export type { GuestResult } from './model/guest-session'

let prepare: ReturnType<typeof createGuestSession> | undefined

export function prepareGuestDemo(): Promise<GuestResult> {
  const client = getGuestSupabaseClient()
  if (!client) return Promise.resolve({ status: 'unavailable' })
  prepare ??= createGuestSession(client)
  return prepare()
}
