import type { AuthChangeEvent, Session } from '@supabase/supabase-js'
import { routes } from '../../../shared/config/routes.ts'
import { readInternationalCategory } from '../../../shared/lib/international-categories.ts'
import { readText, readUuid } from '../../../shared/lib/data-validation.ts'

import { normalizeProfileName } from '../../../shared/lib/profile-name.ts'

export { profileNameLimit } from '../../../shared/lib/profile-name.ts'
export const otpLength = 6
export function validOtp(value: string) {
  return /^[0-9]+$/.test(value) && value.length === otpLength
}
export function validAuthCode(value: string | null): value is string {
  return value !== null && /^[A-Za-z0-9_-]{1,256}$/.test(value)
}

export type StudentRole = 'student' | 'curator' | 'admin'
export type ProfileSelection = {
  display_name: string | null
  group_id: string | null
}

export function isComplete(profile: ProfileSelection | null | undefined) {
  return Boolean(
    profile && profile.display_name !== null && readUuid(profile.group_id),
  )
}

export function safeDestination(value: unknown) {
  if (typeof value !== 'string') return '/'
  const [rawPath, search] = value.split(/[?#]/, 2)
  const path = /^\/assistant(?:\/[a-f0-9-]+)?\/?$/i.test(rawPath ?? '')
    ? rawPath?.toLowerCase().replace(/\/$/, '')
    : rawPath
  if (path === routes.assistant && value.includes('?')) {
    const topic = readInternationalCategory(new URLSearchParams(search).get('topic'))
    if (topic) return routes.assistant + '?topic=' + topic
  }
  const valid = [
    '/',
    '/assistant',
    '/schedule',
    '/tasks',
    '/navigation',
    '/documents',
    '/notifications',
    '/profile',
    '/more',
    routes.internationalApp,
    '/settings',
  ]
  return path &&
    (valid.includes(path) ||
      (path.startsWith(routes.internationalApp + '/') &&
        readInternationalCategory(path.slice(routes.internationalApp.length + 1))) ||
      (path.startsWith('/assistant/') &&
        readUuid(path.slice('/assistant/'.length))))
    ? path
    : '/'
}

export function validEmail(value: string) {
  const email = readText(value, 254)
  return (
    email !== null &&
    new TextEncoder().encode(email).length <= 254 &&
    /^[^\s@]+@(?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.)+[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?$/iu.test(email) &&
    !email.includes('..') &&
    !email.startsWith('.') &&
    !email.includes('.@')
  )
}

export function validName(value: string) {
  return normalizeProfileName(value) !== null
}

const commonPasswords = new Set([
  '123456', '1234567', '12345678', '123456789', '1234567890',
  'password', 'password1', 'password-1', 'qwerty', 'qwerty123',
  'abc123', '111111', '654321', '000000', 'admin123', 'letmein', 'iloveyou',
  'passwordpassword', 'password12345678', '123456789012345', '1234567890123456',
  'qwertyuiopasdfgh', 'qwerty123456789', 'letmeinletmein123', 'iloveyouiloveyou',
])

export function newPasswordIssue(value: string) {
  if ([...value].length < 6) return 'passwordLength'
  if (new TextEncoder().encode(value).length > 72) return 'passwordTooLong'
  if (commonPasswords.has(value.toLowerCase()) || /^(.)\1+$/su.test(value))
    return 'passwordCommon'
}

export function validPassword(value: string) {
  return newPasswordIssue(value) === undefined
}

export function authErrorCode(error: unknown) {
  return error && typeof error === 'object' && 'code' in error
    ? error.code
    : null
}

export function authMessage(error: unknown, language?: string) {
  if (language === 'en') {
    const code = authErrorCode(error)
    if (error && typeof error === 'object') {
      if ('status' in error && error.status === 429) return 'Too many attempts. Try again later.'
      if ('message' in error && error.message === 'poly_disposable_email')
        return 'Use a permanent email address.'
      if ('message' in error && error.message === 'poly_email_required')
        return 'Enter a valid email address.'
    }
    switch (code) {
      case 'invalid_credentials': return 'Incorrect email address or password.'
      case 'email_not_confirmed': return 'Confirm your email using the code or request a new one.'
      case 'otp_expired':
      case 'otp_disabled':
      case 'invalid_otp': return 'The code is incorrect or expired. Check it or request another one.'
      case 'captcha_failed': return 'Verification was rejected. Complete a new check and try again.'
      case 'weak_password': return 'Choose a stronger password.'
      case 'over_request_rate_limit':
      case 'over_email_send_rate_limit':
      case 'over_sms_send_rate_limit': return 'Too many attempts. Try again later.'
      default: return 'We couldn’t complete the request. Check your connection and try again.'
    }
  }
  if (error && typeof error === 'object') {
    if ('status' in error && error.status === 429)
      return 'Слишком много попыток. Повторите позже.'
    if ('message' in error) {
      switch (error.message) {
        case 'poly_disposable_email':
          return 'Укажите постоянный email. Этот домен используется для одноразовой почты.'
        case 'poly_email_required':
          return 'Введите корректный email.'
      }
    }
  }
  switch (authErrorCode(error)) {
    case 'invalid_credentials':
      return 'Неверный email или пароль.'
    case 'email_not_confirmed':
      return 'Подтвердите email. Введите код из письма или запросите новый.'
    case 'otp_expired':
    case 'otp_disabled':
    case 'invalid_otp':
      return 'Код неверный или просрочен. Проверьте его или запросите новый.'
    case 'captcha_failed':
      return 'Проверка отклонена. Пройди новую проверку и повтори попытку.'
    case 'weak_password':
      return 'Пароль не соответствует требованиям безопасности.'
    case 'over_request_rate_limit':
    case 'over_email_send_rate_limit':
    case 'over_sms_send_rate_limit':
      return 'Слишком много попыток. Повторите позже.'
    default:
      return 'Операция не выполнена. Проверьте соединение и повторите попытку.'
  }
}

export interface SessionState {
  loaded: boolean
  session: Session | null
  recovery: boolean
}

export function sessionEvent(
  previous: SessionState,
  event: AuthChangeEvent,
  session: Session | null,
): SessionState {
  return {
    loaded: true,
    session,
    recovery: Boolean(
      session &&
      (event === 'PASSWORD_RECOVERY' ||
        (previous.recovery && previous.session?.user.id === session.user.id)),
    ),
  }
}

export function accountChanged(
  previous: string | null | undefined,
  current: string | null,
) {
  return previous !== undefined && previous !== current
}

export function guardDecision(
  input: {
    loading: boolean
    signedIn: boolean
    recovery: boolean
    pending: boolean
    failed: boolean
    complete: boolean
  },
  mode: 'private' | 'public' | 'onboarding',
) {
  if (input.loading) return 'loading'
  if (input.recovery) return 'reset'
  if (!input.signedIn) return mode === 'public' ? 'allow' : 'login'
  if (input.pending) return 'loading'
  if (input.failed) return 'error'
  if (mode === 'public') return input.complete ? 'home' : 'onboarding'
  if (mode === 'onboarding') return input.complete ? 'home' : 'allow'
  return input.complete ? 'allow' : 'onboarding'
}
