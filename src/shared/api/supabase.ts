import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from './database.types'

let client: SupabaseClient<Database> | undefined
let guestClient: SupabaseClient<Database> | undefined
const guestModeKey = 'poly-assistant:guest-mode'

export function isGuestMode() {
  return import.meta.env.VITE_GUEST_DEMO_ENABLED === 'true' &&
    typeof window !== 'undefined' && sessionStorage.getItem(guestModeKey) === '1'
}

export function setGuestMode(enabled: boolean) {
  if (enabled) sessionStorage.setItem(guestModeKey, '1')
  else sessionStorage.removeItem(guestModeKey)
}

export function getSupabaseClient(): SupabaseClient<Database> | undefined {
  if (isGuestMode()) return getGuestSupabaseClient()
  const url = import.meta.env.VITE_SUPABASE_URL?.trim()
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()

  if (!url || !key) return undefined

  client ??= createClient<Database>(url, key, {
    auth: { flowType: 'pkce', detectSessionInUrl: false },
    db: { retry: false },
  })
  return client
}

export function requireSupabaseClient() {
  const client = getSupabaseClient()
  if (!client) throw new Error('Подключение недоступно')
  return client
}

export function getGuestSupabaseClient() {
  const url = import.meta.env.VITE_SUPABASE_URL?.trim()
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
  if (!url || !key || import.meta.env.VITE_GUEST_DEMO_ENABLED !== 'true') return
  guestClient ??= createClient<Database>(url, key, {
    auth: {
      flowType: 'pkce',
      detectSessionInUrl: false,
      storageKey: 'poly-assistant:guest:' + new URL(url).origin,
    },
    db: { retry: false },
  })
  return guestClient
}
