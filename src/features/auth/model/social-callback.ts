import { routes } from '@/shared/config/routes'
import { consumeSocialCallback, socialCallbackDestination, type SocialAttempt } from './social-auth.ts'

type CallbackResult =
  | { kind: 'success'; destination: string }
  | { kind: 'failed' | 'cancelled'; back: string; expired?: boolean }

export async function finishSocialCallback(
  params: URLSearchParams,
  exchange: (code: string, attempt: SocialAttempt) => Promise<void>,
  storage?: Pick<Storage, 'getItem' | 'removeItem'>,
): Promise<CallbackResult> {
  let back: string = routes.login
  try {
    const callback = consumeSocialCallback(storage ?? window.sessionStorage, params, Date.now())
    if (callback.kind === 'invalid') return { kind: 'failed', back }
    back = callback.back
    if (callback.kind !== 'exchange') return callback
    await exchange(callback.code, callback.attempt)
    return { kind: 'success', destination: socialCallbackDestination(callback.attempt.intent) }
  } catch {
    return { kind: 'failed', back }
  }
}
