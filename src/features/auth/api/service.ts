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

function isAddressSpecificResponse(error: unknown) {
  const code = authErrorCode(error)
  return (
    code === 'user_already_exists' ||
    code === 'email_exists' ||
    code === 'user_not_found' ||
    code === 'over_email_send_rate_limit'
  )
}

export function createAuthService(client: SupabaseClient<Database>, captchaRequired = false) {
  const { auth } = client
  const otpRequests = new Map<string, Promise<void>>()

  function requireCaptcha(token?: string) {
    if (captchaRequired && !token?.trim())
      throw Object.assign(new Error('Verification required'), { code: 'captcha_failed' })
  }

  function sendOtpOnce(
    purpose: OtpPurpose,
    address: string,
    send: () => Promise<void>,
  ) {
    const key = purpose + ':' + address.toLowerCase()
    const existing = otpRequests.get(key)
    if (existing) return existing
    const request = send().finally(() => otpRequests.delete(key))
    otpRequests.set(key, request)
    return request
  }
  const callback = () => new URL('/auth/callback', window.location.origin).href
  function emailInput(value: string) {
    if (!validEmail(value)) throw new Error('Проверьте email.')
    return value.trim()
  }
  return {
    async signIn(email: string, password: string, captchaToken?: string) {
      requireCaptcha(captchaToken)
      if (!password) throw new Error('Введите пароль.')
      const { error } = await auth.signInWithPassword({
        email: emailInput(email),
        password,
        ...(captchaToken && { options: { captchaToken } }),
      })
      if (error) throw error
    },
    async signUp(name: string, email: string, password: string, captchaToken?: string) {
      requireCaptcha(captchaToken)
      const normalizedName = normalizeProfileName(name)
      if (!normalizedName || !validPassword(password))
        throw new Error('Проверьте поля регистрации.')
      const { data, error } = await auth.signUp({
        email: emailInput(email),
        password,
        options: {
          emailRedirectTo: callback(),
          ...(captchaToken && { captchaToken }),
          data: { display_name: normalizedName },
        },
      })
      if (isAddressSpecificResponse(error)) return false
      if (error) throw error
      return data.session !== null
    },
    async signOut() {
      const { error } = await auth.signOut({ scope: 'local' })
      if (error) throw error
    },
    async requestReset(email: string, captchaToken?: string) {
      requireCaptcha(captchaToken)
      const address = emailInput(email)
      return sendOtpOnce('recovery', address, async () => {
        const { error } = await auth.resetPasswordForEmail(address, {
          redirectTo: callback(),
          ...(captchaToken && { captchaToken }),
        })
        if (
          error &&
          !isAddressSpecificResponse(error) &&
          (error.code === 'captcha_failed' ||
            error.status === 0 ||
            error.status === 429 ||
            (error.status ?? 0) >= 500 ||
            error.name === 'AuthRetryableFetchError')
        )
          throw error
      })
    },
    async resendSignup(email: string, captchaToken?: string) {
      requireCaptcha(captchaToken)
      const address = emailInput(email)
      return sendOtpOnce('signup', address, async () => {
        const { error } = await auth.resend({
          type: 'signup',
          email: address,
          options: { emailRedirectTo: callback(), ...(captchaToken && { captchaToken }) },
        })
        if (error && !isAddressSpecificResponse(error)) throw error
      })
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
