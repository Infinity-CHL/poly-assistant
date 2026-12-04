import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/shared/api/database.types'
import { normalizeProfileName } from '../../../shared/lib/profile-name.ts'
import {
  authErrorCode,
  validAuthCode,
  validEmail,
  validOtp,
  validPassword,
} from '../model/auth-rules.ts'

export type OtpPurpose = 'signup' | 'recovery'

function isAccountExistenceError(error: unknown) {
  const code = authErrorCode(error)
  return (
    code === 'user_already_exists' ||
    code === 'email_exists' ||
    code === 'user_not_found'
  )
}

export function createAuthService(client: SupabaseClient<Database>) {
  const { auth } = client
  const callback = () => new URL('/auth/callback', window.location.origin).href
  function emailInput(value: string) {
    if (!validEmail(value)) throw new Error('Проверьте email.')
    return value.trim()
  }
  return {
    async signIn(email: string, password: string) {
      if (!password) throw new Error('Введите пароль.')
      const { error } = await auth.signInWithPassword({
        email: emailInput(email),
        password,
      })
      if (error) throw error
    },
    async signUp(name: string, email: string, password: string) {
      const normalizedName = normalizeProfileName(name)
      if (!normalizedName || !validPassword(password))
        throw new Error('Проверьте поля регистрации.')
      const { data, error } = await auth.signUp({
        email: emailInput(email),
        password,
        options: {
          emailRedirectTo: callback(),
          data: { display_name: normalizedName },
        },
      })
      if (isAccountExistenceError(error)) return false
      if (error) throw error
      return data.session !== null
    },
    async signOut() {
      const { error } = await auth.signOut({ scope: 'local' })
      if (error) throw error
    },
    async requestReset(email: string) {
      // Keep a single public response for known and unknown addresses.
      const { error } = await auth.resetPasswordForEmail(emailInput(email), {
        redirectTo: callback(),
      })
      if (
        error &&
        (error.status === 0 ||
          error.status === 429 ||
          (error.status ?? 0) >= 500 ||
          error.name === 'AuthRetryableFetchError')
      )
        throw error
    },
    async resendSignup(email: string) {
      const { error } = await auth.resend({
        type: 'signup',
        email: emailInput(email),
        options: { emailRedirectTo: callback() },
      })
      if (error && !isAccountExistenceError(error)) throw error
    },
    async verifyEmailOtp(purpose: OtpPurpose, email: string, token: string) {
      if (!validOtp(token)) throw new Error('Введите шестизначный код.')
      const { data, error } = await auth.verifyOtp({
        email: emailInput(email),
        token,
        type: purpose === 'recovery' ? 'recovery' : 'email',
      })
      if (error) throw error
      if (!data.session) throw new Error('Missing OTP session')
    },
    async updatePassword(password: string) {
      if (!validPassword(password)) throw new Error('Проверьте новый пароль.')
      const { error } = await auth.updateUser({ password })
      if (error) throw error
    },
    async exchange(code: string) {
      if (!validAuthCode(code)) throw new Error('Ссылка недействительна.')
      const { error } = await auth.exchangeCodeForSession(code)
      if (error) throw error
    },
  }
}
