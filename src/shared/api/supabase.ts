import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { authTransport } from './auth-exchange'
import type { Database } from './database.types'

let client: SupabaseClient<Database> | undefined
let guestClient: SupabaseClient<Database> | undefined
let retiringGuest: Promise<void> | undefined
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
    global: { fetch: authTransport(new URL(url).origin) },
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
      storageKey: guestStorageKey(url),
    },
    db: { retry: false },
  })
  return guestClient
}

function guestStorageKey(url: string) {
  return 'poly-assistant:guest:' + new URL(url).origin
}

/** Clear only the anonymous SDK session. The student's SDK uses a different key. */
export function retireGuestSession(): Promise<void> {
  const guest = getGuestSupabaseClient()
  const url = import.meta.env.VITE_SUPABASE_URL?.trim()
  if (!guest || !url) return Promise.resolve()
  const key = guestStorageKey(url)
  retiringGuest ??= new Promise<void>((resolve) => {
    let finished = false
    const saved = guestStorageOwner(key)
    const { data: { subscription } } = guest.auth.onAuthStateChange((event) => {
      // The SDK emits SIGNED_OUT after clearing local storage, before revoking
      // the token over the network. The browser can leave even while offline.
      if (event === 'SIGNED_OUT') finish()
    })
    const timer = setTimeout(finish, 2_000)
    function finish() {
      if (finished) return
      finished = true
      clearTimeout(timer)
      subscription.unsubscribe()
      if (saved && guestStorageOwner(key) === saved) {
        localStorage.removeItem(key)
        localStorage.removeItem(key + '-user')
        localStorage.removeItem(key + '-code-verifier')
      }
      resolve()
    }
    void guest.auth.stopAutoRefresh()
      .then(() => guest.auth.signOut({ scope: 'local' }))
      .then(finish, finish)
  })
  return retiringGuest
}

function guestStorageOwner(key: string) {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null')
    return typeof saved?.user?.id === 'string' ? saved.user.id as string : undefined
  } catch {
    return undefined
  }
}
