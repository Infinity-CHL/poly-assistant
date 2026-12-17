import { routes } from '@/shared/config/routes'
import { safeDestination } from '@/shared/lib/auth-return'
import { validAuthCode, validEmail } from './auth-rules.ts'

export const socialProviders = {
  google: { name: 'Google', origin: 'https://accounts.google.com', queryParams: { prompt: 'select_account' } },
} as const
export type SocialProvider = keyof typeof socialProviders

function validProvider(value: unknown): value is SocialProvider {
  return typeof value === 'string' && Object.hasOwn(socialProviders, value)
}
export const signInMethodsRoute = routes.settings + '#sign-in-methods'

export type SocialIntent =
  | { kind: 'sign-in'; next: string }
  | { kind: 'link'; owner: string }

export type SocialAttempt = {
  provider: SocialProvider
  state: string
  flowId: string
  startedAt: number
  intent: SocialIntent
}

const statePattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
const attemptLifetime = 10 * 60_000
export const socialAttemptKey = 'poly:oauth-attempt'

export function socialCallbackDestination(intent: SocialIntent) {
  return intent.kind === 'link' ? signInMethodsRoute : safeDestination(intent.next)
}

function parseAttempt(storage: Pick<Storage, 'getItem'>, now: number): SocialAttempt | undefined {
  try {
    const raw = storage.getItem(socialAttemptKey)
    const value: unknown = raw && JSON.parse(raw)
    if (!value || typeof value !== 'object' ||
      !('provider' in value) || !validProvider(value.provider) ||
      !('state' in value) || typeof value.state !== 'string' || !statePattern.test(value.state) ||
      !('flowId' in value) || typeof value.flowId !== 'string' || !/^[a-zA-Z0-9_-]{8,64}$/.test(value.flowId) ||
      !('startedAt' in value) || typeof value.startedAt !== 'number' ||
      !Number.isFinite(value.startedAt) || value.startedAt > now ||
      !('intent' in value) || !value.intent || typeof value.intent !== 'object' ||
      !('kind' in value.intent)) return
    const { provider, state, flowId, startedAt, intent } = value
    if (intent.kind === 'sign-in' && 'next' in intent)
      return { provider, state, flowId, startedAt, intent: { kind: 'sign-in', next: safeDestination(intent.next) } }
    if (intent.kind === 'link' && 'owner' in intent && typeof intent.owner === 'string' && statePattern.test(intent.owner))
      return { provider, state, flowId, startedAt, intent: { kind: 'link', owner: intent.owner } }
  } catch {
    // Storage can be disabled or cleared during the redirect. Restart OAuth.
  }
}

export function readSocialAttempt(storage: Pick<Storage, 'getItem'>, now: number) {
  const attempt = parseAttempt(storage, now)
  return attempt && now - attempt.startedAt < attemptLifetime ? attempt : undefined
}

export function consumeSocialCallback(storage: Pick<Storage, 'getItem' | 'removeItem'>, params: URLSearchParams, now: number) {
  const attempt = parseAttempt(storage, now)
  if (!attempt || params.getAll('attempt').length !== 1 || params.get('attempt') !== attempt.state)
    return { kind: 'invalid' } as const

  storage.removeItem(socialAttemptKey)
  const back = attempt.intent.kind === 'link' ? signInMethodsRoute : routes.login
  if (now - attempt.startedAt >= attemptLifetime) return { kind: 'failed', expired: true, back } as const
  const flows = [...params.getAll('sb_flow_id'), ...params.getAll('flow_id')]
  if (flows.length > 1 || (flows.length === 1 && flows[0] !== attempt.flowId)) return { kind: 'failed', back } as const
  if (params.get('error') === 'access_denied') return { kind: 'cancelled', back } as const
  const code = params.get('code')
  if (params.has('error') || params.has('error_code') || params.getAll('code').length !== 1 || !validAuthCode(code))
    return { kind: 'failed', back } as const
  return { kind: 'exchange', attempt, code, back } as const
}

export function isConfirmedStudent(user: { email?: string; email_confirmed_at?: string; is_anonymous?: boolean } | null) {
  return Boolean(user && user.is_anonymous !== true && user.email &&
    validEmail(user.email) && user.email_confirmed_at)
}
