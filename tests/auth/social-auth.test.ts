import assert from 'node:assert/strict'
import { test } from 'node:test'
import { registerHooks } from 'node:module'
import { createClient } from '@supabase/supabase-js'
import type { Database } from '../../src/shared/api/database.types.ts'
import type { SocialAttempt } from '../../src/features/auth/model/social-auth.ts'
import { authTransport, withAuthLinkCheck } from '../../src/shared/api/auth-exchange.ts'

registerHooks({
  resolve(specifier, context, next) {
    const url = specifier.startsWith('@/')
      ? new URL('../../src/' + specifier.slice(2) + '.ts', import.meta.url).href
      : specifier
    return next(url, context)
  },
})

const { createSocialAuth } = await import('../../src/features/auth/api/social-auth.ts')
const { socialAttemptKey } = await import('../../src/features/auth/model/social-auth.ts')
const { finishSocialCallback } = await import('../../src/features/auth/model/social-callback.ts')

const origin = 'https://auth.example.test'
const owner = '11111111-1111-4111-8111-111111111111'
const other = '22222222-2222-4222-8222-222222222222'
const state = '33333333-3333-4333-8333-333333333333'
const flowId = 'c0dedeadbeef0000abcd1234abcd1234'

function storage() {
  const values = new Map<string, string>()
  return { getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
    removeItem: (key: string) => { values.delete(key) }, values }
}

const attempt = (intent: SocialAttempt['intent'] = { kind: 'sign-in', next: '/tasks' }): SocialAttempt =>
  ({ provider: 'google', state, flowId, startedAt: Date.now(), intent })
const params = (value: string) => new URLSearchParams('attempt=' + state + '&' + value)

function account(id: string, verified = true, linked = true) {
  return {
    id, aud: 'authenticated', created_at: '2026-01-01', email: 'account@example.test',
    email_confirmed_at: '2026-01-01', is_anonymous: false, app_metadata: {}, user_metadata: {},
    identities: linked ? [{ user_id: id, identity_id: 'google-identity', id: '12345', provider: 'google',
      identity_data: { sub: '12345', email: 'account@example.test', email_verified: verified } }] : [],
  }
}

function session(user: ReturnType<typeof account>) {
  const expires = Math.floor(Date.now() / 1000) + 3600
  const accessToken = Buffer.from('{"alg":"HS256","typ":"JWT"}').toString('base64url') + '.' +
    Buffer.from(JSON.stringify({ exp: expires, sub: user.id })).toString('base64url') + '.fixture'
  return { user, access_token: accessToken, refresh_token: 'fixture-refresh', expires_at: expires, expires_in: 3600, token_type: 'bearer' }
}

function stub(options: { current?: ReturnType<typeof account>; returned?: ReturnType<typeof account>; linkDenied?: boolean; enabled?: boolean; manual?: boolean; switchDuringExchange?: boolean }) {
  const authStorage = storage()
  const tabStorage = storage()
  const requests: string[] = []
  const redirects: string[] = []
  const key = 'sb-auth-auth-token'
  if (options.current) authStorage.setItem(key, JSON.stringify(session(options.current)))
  const storageSuffix = key + '-flow-' + flowId + '-code-verifier'
  const client = createClient<Database>(origin, 'fixture-key', {
    auth: { autoRefreshToken: false, flowType: 'pkce', detectSessionInUrl: false, storage: authStorage, storageKey: key },
    global: { fetch: authTransport(origin, async (input, init) => {
      const url = new URL(String(input))
      requests.push(url.pathname)
      if (url.pathname === '/auth/v1/user') return Response.json(options.current)
      if (url.pathname === '/auth/v1/user/identities/authorize')
        return options.linkDenied
          ? Response.json({ code: 'identity_already_exists', message: 'Fixture denial' }, { status: 422 })
          : Response.json({ url: 'https://accounts.google.com/o/oauth2/v2/auth' })
      if (url.pathname === '/auth/v1/token') {
        if (options.switchDuringExchange) authStorage.setItem(key, JSON.stringify(session(account(other))))
        assert.equal(JSON.parse(String(init?.body)).code_verifier, 'fixture-verifier')
        return Response.json({ ...session(options.returned ?? account(owner)),
          provider_token: 'fixture-provider', provider_refresh_token: 'fixture-provider-refresh' })
      }
      throw new Error('Unexpected mocked route')
    }) },
  })
  const social = createSocialAuth(client.auth, origin, options.enabled ?? true, {
    localStorage: authStorage,
    sessionStorage: tabStorage,
    location: { origin: 'https://app.example.test', assign: (url) => { redirects.push(String(url)) } },
    crypto: globalThis.crypto,
  }, options.manual ?? true)
  authStorage.setItem(storageSuffix, JSON.stringify('fixture-verifier'))
  return { social, authStorage, tabStorage, requests, redirects, key }
}

test('callback consumes one attempt, ignores wrong state, sanitizes next, and rejects duplicate or malformed codes', async () => {
  const tab = storage()
  const save = (record = attempt()) => tab.setItem(socialAttemptKey, JSON.stringify(record))
  let calls = 0
  const exchange = async () => { calls++ }
  save(attempt({ kind: 'sign-in', next: '//bad.test/tasks' }))
  assert.equal((await finishSocialCallback(new URLSearchParams('attempt=elsewhere&code=ok'), exchange, tab)).kind, 'failed')
  assert.deepEqual(await finishSocialCallback(params('code=ok'), exchange, tab), { kind: 'success', destination: '/' })
  assert.equal((await finishSocialCallback(params('code=ok'), exchange, tab)).kind, 'failed')
  assert.equal(calls, 1)
  for (const input of ['code=x&code=y', 'code=invalid+code', '', 'code=ok&error_code=server_error']) {
    save()
    assert.equal((await finishSocialCallback(params(input), exchange, tab)).kind, 'failed')
  }
  save()
  assert.equal((await finishSocialCallback(params('error=access_denied'), exchange, tab)).kind, 'cancelled')
  save({ ...attempt(), startedAt: Date.now() - 600_000 })
  const expired = await finishSocialCallback(params('code=ok'), exchange, tab)
  assert.equal(expired.kind, 'failed')
  assert.ok('expired' in expired && expired.expired)
  assert.equal(tab.getItem(socialAttemptKey), null)
  for (const extra of ['sb_flow_id=foreign', 'flow_id=foreign', 'sb_flow_id=' + flowId + '&sb_flow_id=' + flowId]) {
    save()
    assert.equal((await finishSocialCallback(params('code=ok&' + extra), exchange, tab)).kind, 'failed')
  }
  assert.equal(calls, 1)
  save(attempt({ kind: 'sign-in', next: '/schedule?date=2026-12-15&unknown=drop' }))
  assert.deepEqual(await finishSocialCallback(params('code=ok'), exchange, tab),
    { kind: 'success', destination: '/schedule?date=2026-12-15' })
  save(attempt({ kind: 'sign-in', next: '/tasks?view=overdue&template=medical#ignored' }))
  assert.deepEqual(await finishSocialCallback(params('code=ok'), exchange, tab),
    { kind: 'success', destination: '/tasks?view=overdue&template=medical' })
})

test('starts Google only when enabled and binds Supabase PKCE to the same tab and allow-listed origin', async () => {
  const off = stub({ enabled: false })
  await assert.rejects(off.social.startSocial('google', { kind: 'sign-in', next: '/tasks' }))
  assert.deepEqual(off.redirects, [])

  const on = stub({})
  await on.social.startSocial('google', { kind: 'sign-in', next: '/tasks' })
  const authorize = new URL(on.redirects[0]!)
  assert.equal(authorize.origin, origin)
  assert.equal(authorize.searchParams.get('code_challenge_method'), 's256')
  const callback = new URL(authorize.searchParams.get('redirect_to')!)
  assert.equal(callback.pathname, '/auth/social-callback')
  assert.equal(callback.searchParams.get('attempt'), JSON.parse(on.tabStorage.getItem(socialAttemptKey)!).state)
  assert.deepEqual(on.requests, [])
})

test('exchanges with the recorded verifier and strips provider tokens before persisting the Supabase session', async () => {
  const active = stub({})
  await active.social.exchangeSocial('first-code', attempt())
  assert.deepEqual(active.requests, ['/auth/v1/token'])
  const stored = JSON.parse(active.authStorage.getItem(active.key)!)
  assert.equal(stored.user.id, owner)
  assert.equal(stored.provider_token, undefined)
  assert.equal(stored.provider_refresh_token, undefined)
})

test('rejects mismatched Google claims before the SDK stores a session', async () => {
  for (const returned of [
    { ...account(owner), email_confirmed_at: '' }, { ...account(owner), is_anonymous: true },
    { ...account(owner), identities: account(other).identities }, account(owner, false),
    { ...account(owner), email: 'different@example.test' },
    { ...account(owner), identities: account(owner).identities.map(i => ({ ...i, id: 'wrong' })) },
  ]) {
    const active = stub({ returned })
    await assert.rejects(active.social.exchangeSocial('invalid', attempt()))
    assert.equal(active.authStorage.getItem(active.key), null)
  }
})

test('manual linking disabled blocks start and callback; a concurrent sign-in wins over a pending exchange', async () => {
  const link = { kind: 'link', owner } as const
  const disabled = stub({ current: account(owner, true, false), manual: false })
  await assert.rejects(disabled.social.startSocial('google', link))
  await assert.rejects(disabled.social.exchangeSocial('link-code', attempt(link)))
  assert.deepEqual(disabled.requests, [])
  const active = stub({ switchDuringExchange: true })
  await assert.rejects(active.social.exchangeSocial('code', attempt()))
  assert.equal(JSON.parse(active.authStorage.getItem(active.key)!).user.id, other)
})

test('legacy PKCE exchanges accept ordinary sessions but reject unexpected social credentials', async () => {
  for (const social of [true, false]) {
    const fetcher = authTransport(origin, async () => Response.json({
      ...session(account(owner)), ...(social ? { provider_token: 'fixture' } : {}),
    }))
    const response = await fetcher(origin + '/auth/v1/token?grant_type=pkce', { body: '{"auth_code":"legacy"}' })
    assert.equal(response.status, social ? 400 : 200)
  }
})

test('linking binds both ends to the same confirmed owner and rejects occupied identities generically', async () => {
  const current = account(owner, true, false)
  const link = { kind: 'link', owner } as const
  const denied = stub({ current, linkDenied: true })
  await assert.rejects(denied.social.startSocial('google', link), /unavailable/)
  assert.deepEqual(denied.redirects, [])

  const success = stub({ current })
  await success.social.startSocial('google', link)
  assert.equal(new URL(success.redirects[0]!).origin, 'https://accounts.google.com')
  await success.social.exchangeSocial('link-code', attempt(link))
  assert.equal(JSON.parse(success.authStorage.getItem(success.key)!).user.id, owner)

  const switched = stub({ current: account(other, true, false) })
  await assert.rejects(switched.social.exchangeSocial('link-code', attempt(link)))
  assert.deepEqual(switched.requests, [])
  const duplicate = stub({ current: account(owner) })
  await assert.rejects(duplicate.social.startSocial('google', link))
  assert.deepEqual(duplicate.requests, ['/auth/v1/user'])

  // GoTrue may have committed the identity before the browser reaches the callback.
  await duplicate.social.exchangeSocial('already-linked-code', attempt(link))
  assert.equal(duplicate.requests.at(-1), '/auth/v1/token')

  for (const returned of [account(other), account(owner, false)]) {
    const bad = stub({ current, returned })
    await assert.rejects(bad.social.exchangeSocial('link-code', attempt(link)))
    assert.equal(JSON.parse(bad.authStorage.getItem(bad.key)!).user.id, owner)
  }
  const expired = stub({})
  await assert.rejects(expired.social.exchangeSocial('link-code', attempt(link)))
  assert.deepEqual(expired.requests, [])
})

test('linking rejects a changed bearer before sending the SDK request', async () => {
  let sent = 0
  const fetcher = authTransport(origin, async () => { sent++; return Response.json({}) })
  const url = new URL('/auth/v1/user/identities/authorize', origin)
  url.searchParams.set('redirect_to', 'https://app.example.test/auth/social-callback?attempt=' + state)
  await withAuthLinkCheck(state, 'original-token', async () => {
    const rejected = await fetcher(url, { headers: { authorization: 'Bearer another-token' } })
    assert.equal(rejected.status, 400)
    assert.equal(sent, 0)
    assert.equal((await fetcher(url, { headers: { authorization: 'Bearer original-token' } })).status, 200)
  })
  assert.equal((await fetcher(url, { headers: { authorization: 'Bearer original-token' } })).status, 400)
  assert.equal(sent, 1)
})
