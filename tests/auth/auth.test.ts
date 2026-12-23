import assert from 'node:assert/strict'
import { safeDestination } from '../../src/shared/lib/auth-return.ts'
import { test } from 'node:test'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../../src/shared/api/database.types.ts'
import {
  accountChanged,
  authMessage,
  guardDecision,
  isComplete,
  newPasswordIssue,
  sessionEvent,
  validEmail,
  validName,
  validPassword,
} from '../../src/features/auth/model/auth-rules.ts'
import { createAuthService } from '../../src/features/auth/api/service.ts'

test('CAPTCHA-protected Auth rejects missing tokens before calling the SDK', async () => {
  const unexpected = () => assert.fail('The Auth SDK must not be called without CAPTCHA')
  const client = {
    auth: { signInWithPassword: unexpected, signUp: unexpected, resetPasswordForEmail: unexpected, resend: unexpected },
  } as unknown as SupabaseClient<Database>
  const auth = createAuthService(client, true)
  const email = 'student@example.invalid'
  const error = { code: 'captcha_failed' }
  await assert.rejects(auth.signIn(email, 'password'), error)
  await assert.rejects(auth.signUp('Александр Соколов', email, 'password', ' '), error)
  await assert.rejects(auth.requestReset(email), error)
  await assert.rejects(auth.resendSignup(email), error)
})

test('credentials and return routes are validated', () => {
  assert.equal(validEmail('student@example.invalid'), true)
  assert.equal(validEmail('missing@'), false)
  assert.equal(validEmail('anna@example..com'), false)
  assert.equal(validName('   '), false)
  assert.equal(safeDestination('/assistant/abc-123?x=1'), '/')
  assert.equal(safeDestination('/ASSISTANT/'), '/assistant')
  assert.equal(safeDestination('/ASSISTANT/11111111-1111-4111-8111-111111111111/'), '/assistant/11111111-1111-4111-8111-111111111111')
  assert.equal(
    safeDestination('/assistant/11111111-1111-4111-8111-111111111111?x=1'),
    '/assistant/11111111-1111-4111-8111-111111111111',
  )
  for (const route of [
    '//example.invalid',
    'https://example.invalid',
    '/\\evil',
    '/%2fevil',
    '/login',
    '/auth/callback',
  ])
    assert.equal(safeDestination(route), '/')
})

test('new passwords enforce six Unicode code points, the blocklist and the bcrypt byte limit', () => {
  assert.equal(newPasswordIssue('A7!ёж'), 'passwordLength')
  assert.equal(validPassword('A7!ёж🌿'), true)
  assert.equal(newPasswordIssue('123456'), 'passwordCommon')
  assert.equal(newPasswordIssue('QWERTY'), 'passwordCommon')
  assert.equal(newPasswordIssue('password-1'), 'passwordCommon')
  assert.equal(newPasswordIssue('123456789012345'), 'passwordCommon')
  assert.equal(newPasswordIssue('🌿'.repeat(18)), 'passwordCommon')
  const maximum = 'a' + '🌿'.repeat(17) + 'bcd'
  assert.equal(validPassword(maximum), true)
  assert.equal(newPasswordIssue(maximum + 'e'), 'passwordTooLong')
})

test('guards handle startup, errors, onboarding, recovery and completed profiles', () => {
  const state = {
    loading: false,
    signedIn: false,
    recovery: false,
    pending: false,
    failed: false,
    complete: false,
  }
  assert.equal(guardDecision({ ...state, loading: true }, 'private'), 'loading')
  assert.equal(guardDecision(state, 'private'), 'login')
  assert.equal(guardDecision(state, 'public'), 'allow')
  const signedIn = { ...state, signedIn: true }
  assert.equal(guardDecision({ ...signedIn, failed: true }, 'private'), 'error')
  assert.equal(
    guardDecision({ ...signedIn, pending: true }, 'private'),
    'loading',
  )
  assert.equal(guardDecision(signedIn, 'private'), 'onboarding')
  assert.equal(guardDecision(signedIn, 'onboarding'), 'allow')
  assert.equal(
    guardDecision({ ...signedIn, complete: true }, 'onboarding'),
    'home',
  )
  assert.equal(
    guardDecision({ ...signedIn, recovery: true }, 'private'),
    'reset',
  )
  assert.equal(isComplete(null), false)
  assert.equal(
    isComplete({
      display_name: 'Тест',
      group_id: '11111111-1111-4111-8111-111111111111',
    }),
    true,
  )
})

test('initial SDK session, refresh, recovery and logout preserve account boundaries', () => {
  const first = { user: { id: 'a' } } as Session
  const second = { user: { id: 'b' } } as Session
  const initial = sessionEvent(
    { loaded: false, session: null, recovery: false },
    'INITIAL_SESSION',
    first,
  )
  assert.deepEqual(initial, { loaded: true, session: first, recovery: false })
  const recovery = sessionEvent(initial, 'PASSWORD_RECOVERY', first)
  assert.equal(sessionEvent(recovery, 'TOKEN_REFRESHED', first).recovery, true)
  assert.equal(sessionEvent(recovery, 'SIGNED_IN', second).recovery, false)
  assert.equal(sessionEvent(recovery, 'SIGNED_OUT', null).session, null)
  assert.equal(accountChanged(undefined, 'a'), false)
  assert.equal(accountChanged('a', 'a'), false)
  assert.equal(accountChanged('a', 'b'), true)
  assert.equal(accountChanged('b', null), true)
})

test('auth service uses SDK operations and keeps recovery responses neutral', async () => {
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { location: new URL('http://localhost:5173/') },
  })
  const calls: unknown[] = []
  const denied = { code: 'invalid_credentials' }
  let signUpError: { code: string } | null = null
  let resendGate: Promise<void> | undefined
  let resendError: { code: string; status: number } | null = null
  let resetError: { code: string; status?: number } = { code: 'user_not_found' }
  const client = {
    auth: {
      signUp: async (input: unknown) => {
        calls.push(input)
        return { data: { session: null }, error: signUpError }
      },
      signInWithPassword: async (input: { email: string }) => {
        calls.push(input)
        return { error: input.email === 'bad@example.invalid' ? denied : null }
      },
      signOut: async (input: unknown) => {
        calls.push(input)
        return { error: null }
      },
      resetPasswordForEmail: async () => ({
        error: resetError,
      }),
      resend: async (input: unknown) => {
        calls.push(input)
        await resendGate
        return { error: resendError }
      },
      verifyOtp: async (input: { type: string; token: string }) => {
        calls.push(input)
        return input.token === '000001'
          ? { data: { session: null }, error: { code: 'otp_expired' } }
          : { data: { session: { user: { id: 'student' } } }, error: null }
      },
      updateUser: async (input: unknown) => {
        calls.push(input)
        return { error: null }
      },
      exchangeCodeForSession: async () => ({
        error: null,
        data: { redirectType: 'recovery' },
      }),
    },
  } as unknown as SupabaseClient<Database>
  try {
    const service = createAuthService(client)
    assert.equal(
      await service.signUp(' Имя ', 'good@example.invalid', 'long-password-1'),
      false,
    )
    assert.deepEqual(calls[0], {
      email: 'good@example.invalid',
      password: 'long-password-1',
      options: {
        emailRedirectTo: 'http://localhost:5173/auth/callback',
        data: { display_name: 'Имя' },
      },
    })
    signUpError = { code: 'over_email_send_rate_limit' }
    assert.equal(
      await service.signUp('Имя', 'good@example.invalid', 'long-password-1'),
      false,
    )
    await service.signIn('good@example.invalid', 'password-1')
    await assert.rejects(
      service.signIn('bad@example.invalid', 'password-1'),
      denied,
    )
    assert.match(authMessage(denied), /Неверный/)
    assert.match(authMessage({ code: 'email_not_confirmed' }), /подтвердите/i)
    await service.resendSignup(' good@example.invalid ')
    assert.deepEqual(calls.at(-1), {
      type: 'signup',
      email: 'good@example.invalid',
      options: { emailRedirectTo: 'http://localhost:5173/auth/callback' },
    })
    resendError = { code: 'user_not_found', status: 404 }
    await service.resendSignup('other@example.invalid')
    resendError = { code: 'over_email_send_rate_limit', status: 429 }
    const burst = Promise.withResolvers<void>()
    resendGate = burst.promise
    const beforeResend = calls.length
    const first = service.resendSignup('other@example.invalid')
    const duplicate = service.resendSignup('OTHER@example.invalid')
    assert.equal(calls.length, beforeResend + 1)
    burst.resolve()
    await Promise.all([first, duplicate])
    resendError = { code: 'over_request_rate_limit', status: 429 }
    await assert.rejects(
      service.resendSignup('other@example.invalid'),
      resendError,
    )
    assert.match(authMessage(resendError), /Слишком много попыток/)
    assert.match(authMessage({ status: 429 }), /Слишком много попыток/)
    const beforeVerification = calls.length
    await assert.rejects(
      service.verifyEmailOtp('signup', 'good@example.invalid', '23'),
    )
    assert.equal(calls.length, beforeVerification)
    await service.verifyEmailOtp('signup', ' good@example.invalid ', '012345')
    assert.deepEqual(calls.at(-1), {
      type: 'email',
      email: 'good@example.invalid',
      token: '012345',
    })
    await assert.rejects(
      service.verifyEmailOtp('recovery', 'student@example.invalid', '000001'),
      { code: 'otp_expired' },
    )
    assert.match(authMessage({ code: 'otp_expired' }), /просрочен/)
    await service.requestReset('unknown@example.invalid')
    resetError = { code: 'over_email_send_rate_limit', status: 429 }
    await service.requestReset('good@example.invalid')
    resetError = { code: 'over_request_rate_limit', status: 429 }
    await assert.rejects(
      service.requestReset('good@example.invalid'),
      resetError,
    )
    await service.verifyEmailOtp(
      'recovery',
      'student@example.invalid',
      '123456',
    )
    assert.deepEqual(calls.at(-1), {
      type: 'recovery',
      email: 'student@example.invalid',
      token: '123456',
    })
    await assert.rejects(service.exchange('bad/code'))
    resetError = { code: 'unexpected_failure', status: 503 }
    await assert.rejects(
      service.requestReset('good@example.invalid'),
      resetError,
    )
    await service.exchange('test-code')
    await service.updatePassword('updated-password')
    await service.signOut()
    assert.deepEqual(calls.at(-1), { scope: 'local' })
  } finally {
    Reflect.deleteProperty(globalThis, 'window')
  }
})
