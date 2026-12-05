import { readUuid } from '../../src/shared/lib/data-validation.ts'
import { ChatError } from './types.ts'

export function createSupabaseVerifier(config: {
  supabaseUrl: URL
  publishableKey: string
}) {
  return async (token: string, signal: AbortSignal): Promise<string | null> => {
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
