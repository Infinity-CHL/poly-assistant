import { readUuid } from '../../src/shared/lib/data-validation.ts'
import { ChatError } from './types.ts'

function hasGuestClaim(token: string) {
  const claims = token.split('.')[1]
  if (!claims) return false
  try {
    return JSON.parse(Buffer.from(claims, 'base64url').toString('utf8'))?.is_anonymous === true
  } catch {
    return false
  }
}

export function createSupabaseVerifier(config: {
  supabaseUrl: URL
  publishableKey: string
}) {
  return async (token: string, signal: AbortSignal): Promise<string | null> => {
    // An unverified claim may only deny access. GoTrue still verifies all
    // candidate student tokens and rejects live anonymous users independently.
    if (hasGuestClaim(token)) return null
    const response = await fetch(new URL('/auth/v1/user', config.supabaseUrl), {
      headers: {
        apikey: config.publishableKey,
        Authorization: 'Bearer ' + token,
      },
      redirect: 'error',
      signal,
    })
    if ([400, 401, 403].includes(response.status)) return null
    if (!response.ok) throw new ChatError('provider_unavailable')
    const user: unknown = await response.json()
    if (!user || typeof user !== 'object' || !('id' in user))
      throw new ChatError('provider_unavailable')
    if ('is_anonymous' in user && user.is_anonymous === true) return null
    const id = readUuid(user.id)
    if (!id) throw new ChatError('provider_unavailable')
    return id
  }
}
