import type { AuthChangeEvent, Session } from '@supabase/supabase-js'

export type StudentRole = 'student' | 'curator' | 'admin'
export type ProfileSelection = {
  display_name: string | null
  group_id: string | null
}

export function isComplete(profile: ProfileSelection | null | undefined) {
  return Boolean(profile?.display_name?.trim() && profile.group_id)
}

export function safeDestination(value: unknown) {
  if (typeof value !== 'string') return '/'
  const path = value.split(/[?#]/, 1)[0]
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
    '/settings',
  ]
  return path &&
    (valid.includes(path) || /^\/assistant\/[a-z0-9_-]+$/i.test(path))
    ? path
    : '/'
}

export function validEmail(value: string) {
  return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())
}

export function validName(value: string) {
  return Boolean(value.trim()) && [...value.trim()].length <= 120
}

export function validPassword(value: string) {
  return value.length >= 8 && new TextEncoder().encode(value).length <= 72
}

export function authErrorCode(error: unknown) {
  return error && typeof error === 'object' && 'code' in error ? error.code : null
}

export function authMessage(error: unknown) {
  switch (authErrorCode(error)) {
    case 'invalid_credentials':
      return 'Неверный email или пароль.'
    case 'email_not_confirmed':
      return 'Подтвердите email. Введите код из письма или запросите новый.'
    case 'otp_expired':
    case 'otp_disabled':
    case 'invalid_otp':
      return 'Код неверный или просрочен. Проверьте его или запросите новый.'
    case 'weak_password':
      return 'Пароль не соответствует требованиям безопасности.'
    case 'over_request_rate_limit':
    case 'over_email_send_rate_limit':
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
