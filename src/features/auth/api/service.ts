import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/shared/api/database.types'

export function createAuthService(client: SupabaseClient<Database>) {
  const { auth } = client
  const callback = () => new URL('/auth/callback', window.location.origin).href
  return {
    async signIn(email: string, password: string) {
      const { error } = await auth.signInWithPassword({
        email: email.trim(),
        password,
      })
      if (error) throw error
    },
    async signUp(name: string, email: string, password: string) {
      const { data, error } = await auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: callback(),
          data: { display_name: name.trim() },
        },
      })
      if (error) throw error
      return data.session !== null
    },
    async signOut() {
      const { error } = await auth.signOut({ scope: 'local' })
      if (error) throw error
    },
    async requestReset(email: string) {
      // Keep a single public response for known and unknown addresses.
      await auth.resetPasswordForEmail(email.trim(), { redirectTo: callback() })
    },
    async updatePassword(password: string) {
      const { error } = await auth.updateUser({ password })
      if (error) throw error
    },
    async exchange(code: string) {
      const { error } = await auth.exchangeCodeForSession(code)
      if (error) throw error
    },
  }
}
