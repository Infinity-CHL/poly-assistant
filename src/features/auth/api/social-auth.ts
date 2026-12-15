import type { SupabaseClient, User } from '@supabase/supabase-js'
import type { Database } from '@/shared/api/database.types'
import { withAuthExchangeCheck, withAuthLinkCheck } from '@/shared/api/auth-exchange'
import { routes } from '@/shared/config/routes'
import {
  isConfirmedStudent,
  readSocialAttempt,
  socialAttemptKey,
  socialProviders,
  type SocialAttempt,
  type SocialIntent,
  type SocialProvider,
} from '../model/social-auth.ts'

type AuthApi = SupabaseClient<Database>['auth']

function invalidFlow(): never {
  throw new Error('Social authentication unavailable')
}

function hasIdentity(user: User, provider: SocialProvider) {
  return user.identities?.some((identity) => identity.provider === provider && identity.user_id === user.id) === true
}

function validSocialUser(user: unknown, attempt: SocialAttempt) {
  if (!user || typeof user !== 'object' || !('id' in user) || typeof user.id !== 'string' ||
    !('email' in user) || typeof user.email !== 'string' ||
    !('email_confirmed_at' in user) || typeof user.email_confirmed_at !== 'string' ||
    ('is_anonymous' in user && user.is_anonymous !== false) ||
    !('identities' in user) || !Array.isArray(user.identities)) return false
  return isConfirmedStudent({ email: user.email, email_confirmed_at: user.email_confirmed_at }) &&
    (attempt.intent.kind !== 'link' || user.id === attempt.intent.owner) &&
    user.identities.some((identity: unknown) => Boolean(identity && typeof identity === 'object' &&
      'provider' in identity && identity.provider === attempt.provider &&
      'user_id' in identity && identity.user_id === user.id &&
      'identity_data' in identity && identity.identity_data && typeof identity.identity_data === 'object' &&
      'email_verified' in identity.identity_data && identity.identity_data.email_verified === true))
}

export function createSocialAuth(
  auth: AuthApi,
  backendOrigin: string,
  enabled: boolean,
  browser: {
    location: Pick<Location, 'origin' | 'assign'>
    sessionStorage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
    crypto: Pick<Crypto, 'randomUUID'>
  },
) {
  async function currentAccount(intent: SocialIntent) {
    const { data: { session }, error } = await auth.getSession()
    if (error) invalidFlow()
    if (intent.kind === 'sign-in') {
      if (session) invalidFlow()
      return null
    }
    if (session?.user.id !== intent.owner) invalidFlow()
    const { data: { user }, error: verifyError } = await auth.getUser(session.access_token)
    if (verifyError || !user || user.id !== intent.owner || user.is_anonymous === true) invalidFlow()
    return { user, accessToken: session.access_token }
  }

  return {
    async readSignInMethods(owner: string) {
      const user = (await currentAccount({ kind: 'link', owner }))?.user
      if (!user || !user.identities) invalidFlow()
      return { emailConfirmed: Boolean(user.email_confirmed_at), google: hasIdentity(user, 'google') }
    },
    async startSocial(provider: SocialProvider, intent: SocialIntent) {
      if (!enabled) invalidFlow()
      const account = await currentAccount(intent)
      const user = account?.user
      if (user && (!isConfirmedStudent(user) || !user.identities || hasIdentity(user, provider))) invalidFlow()

      const storage = browser.sessionStorage
      const state = browser.crypto.randomUUID()
      const now = Date.now()
      const redirect = new URL(routes.socialCallback, browser.location.origin)
      redirect.searchParams.set('attempt', state)
      const options = { redirectTo: redirect.href, skipBrowserRedirect: true, queryParams: socialProviders[provider].queryParams }
      const result = await (account
        ? withAuthLinkCheck(state, account.accessToken, () => auth.linkIdentity({ provider, options }))
        : auth.signInWithOAuth({ provider, options }))
      if (result.error || !result.data.url || !result.data.flowId) invalidFlow()
      const target = new URL(result.data.url)
      if (target.username || target.password || (target.origin !== backendOrigin &&
        target.origin !== socialProviders[provider].origin)) invalidFlow()
      await currentAccount(intent)
      storage.setItem(socialAttemptKey, JSON.stringify({
        provider, intent, state, flowId: result.data.flowId, startedAt: now,
      } satisfies SocialAttempt))
      try {
        if (!readSocialAttempt(storage, Date.now())) invalidFlow()
        browser.location.assign(target.href)
      } catch (error) {
        storage.removeItem(socialAttemptKey)
        throw error
      }
    },
    async exchangeSocial(code: string, attempt: SocialAttempt) {
      if (!enabled) invalidFlow()
      const before = (await currentAccount(attempt.intent))?.user
      if (before && (!isConfirmedStudent(before) || !before.identities || hasIdentity(before, attempt.provider))) invalidFlow()
      const check = (user: unknown) => validSocialUser(user, attempt)
      const { data, error } = await withAuthExchangeCheck(code, check, () =>
        auth.exchangeCodeForSession(code, { flowId: attempt.flowId }))
      if (error || !data.session || !data.user) invalidFlow()
      if (!check(data.user)) invalidFlow()
    },
  }
}
