// Only social exchanges register a check. Email confirmation and recovery keep the SDK's default contract.
const exchanges = new Map<string, (user: unknown) => boolean>()
const linking = new Map<string, string>()

export async function withAuthLinkCheck<T>(
  attempt: string,
  accessToken: string,
  authorize: () => Promise<T>,
): Promise<T> {
  linking.set(attempt, accessToken)
  try {
    return await authorize()
  } finally {
    linking.delete(attempt)
  }
}

export async function withAuthExchangeCheck<T>(
  code: string,
  check: (user: unknown) => boolean,
  exchange: () => Promise<T>,
): Promise<T> {
  if (exchanges.has(code)) throw new Error('Auth exchange already started')
  exchanges.set(code, check)
  try {
    return await exchange()
  } finally {
    exchanges.delete(code)
  }
}

export function authTransport(origin: string, fetcher: typeof fetch = globalThis.fetch.bind(globalThis)): typeof fetch {
  return async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input)
    if (url.origin !== origin) return fetcher(input, init)
    const redirect = url.searchParams.get('redirect_to')
    if (url.pathname.endsWith('/auth/v1/user/identities/authorize') && redirect) {
      const attempt = new URL(redirect).searchParams.get('attempt')
      const expected = attempt && linking.get(attempt)
      if (!expected || new Headers(init?.headers).get('authorization') !== 'Bearer ' + expected)
        return rejectedSession()
    }
    if (!url.pathname.endsWith('/auth/v1/token') ||
      url.searchParams.get('grant_type') !== 'pkce' ||
      typeof init?.body !== 'string')
      return fetcher(input, init)

    const body: unknown = JSON.parse(init.body)
    const code = body && typeof body === 'object' && 'auth_code' in body ? body.auth_code : null
    const check = typeof code === 'string' ? exchanges.get(code) : undefined
    const response = await fetcher(input, init)
    if (!response.ok) return response

    const data: unknown = await response.json()
    if (!data || typeof data !== 'object') return rejectedSession()
    // Never let the legacy email callback persist provider credentials.
    if (!check) return 'provider_token' in data || 'provider_refresh_token' in data
      ? rejectedSession() : Response.json(data)
    if (!('user' in data) || !check(data.user))
      return rejectedSession()

    // Poly never calls provider APIs. Remove their credentials before the SDK persists or broadcasts the session.
    const session = { ...data }
    if ('provider_token' in session) delete session.provider_token
    if ('provider_refresh_token' in session) delete session.provider_refresh_token
    return Response.json(session)
  }
}

function rejectedSession() {
  return Response.json({ code: 'oauth_session_mismatch', message: 'OAuth session rejected' }, { status: 400 })
}
