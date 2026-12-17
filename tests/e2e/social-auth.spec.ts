import type { Page } from '@playwright/test'
import { test, expect, type Qa } from './fixtures'
import { sessionFor, type Account } from './data'
import { origin } from './config'
import { scanAccessibility } from './axe'

const enabled = process.env.QA_SOCIAL_AUTH === 'true'
const manualLinking = process.env.QA_SOCIAL_LINKING !== 'false'
const oauthButton = /Продолжить с Google|Continue with Google/
const callbackPath = '/auth/social-callback'

async function mockRedirect(qa: Qa, page: Page, outcome: string, account: Account = 'first') {
  await qa.state({ oauthResult: outcome, oauthAccount: account })
  let starts = 0
  let callback = ''
  page.on('request', (request) => {
    const target = new URL(request.url())
    if (target.pathname !== '/auth/v1/authorize' && target.pathname !== '/auth/v1/user/identities/authorize') return
    const redirectTo = new URL(target.searchParams.get('redirect_to')!)
    expect(target.searchParams.get('code_challenge_method')).toBe('s256')
    expect(target.searchParams.get('code_challenge')).toBeTruthy()
    expect(redirectTo.origin).toBe(origin)
    expect(redirectTo.pathname).toBe(callbackPath)
    if (target.pathname.endsWith('/identities/authorize'))
      expect(request.headers().authorization).toMatch(/^Bearer /)
    starts++
    callback = redirectTo.href + '&' + outcome
  })
  return { callback: () => callback, starts: () => starts }
}

test('standard builds leave Google unavailable and still open password sign-in', async ({ qa, page }) => {
  test.skip(enabled, 'This scenario verifies the standard build without OAuth')
  await qa.state()
  await page.goto('/login')
  await expect(page.getByRole('button', { name: oauthButton })).toHaveCount(0)
  await qa.signIn()
  await page.goto('/settings#sign-in-methods')
  await expect(page.getByRole('heading', { name: 'Способы входа' })).toBeVisible()
  await expect(page.getByText('Недоступен', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: /Подключить Google|Отключить Google/ })).toHaveCount(0)
})

test.describe('isolated OAuth preview', () => {
  test.skip(!enabled, 'Mock OAuth requires the isolated QA build')

  test('existing account returns to tasks, callback replay is rejected and the PWA session survives reload', async ({ qa, page }) => {
    await qa.state()
    const flow = await mockRedirect(qa, page, 'code=fixture-code')
    await page.goto('/tasks?view=overdue')
    const google = page.getByRole('button', { name: oauthButton })
    await google.focus()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(origin + '/tasks?view=overdue')
    await page.reload()
    await expect(page).toHaveURL(origin + '/tasks?view=overdue')
    const tokens = await page.evaluate(() => JSON.parse(localStorage.getItem('sb-127-auth-token') ?? '{}'))
    expect(tokens.provider_token).toBeUndefined()
    await page.goto(flow.callback())
    await expect(page.getByRole('alert')).toContainText('Не удалось завершить')
    await expect(page).toHaveURL(origin + callbackPath)
    expect((await qa.state()).oauthExchanges).toBe(1)
    expect(flow.starts()).toBe(1)
  })

  test('new registration enters onboarding with an editable name and no duplicate profile', async ({ qa, page }) => {
    const before = await qa.state()
    await mockRedirect(qa, page, 'code=new-student', 'new')
    await page.goto('/register?next=%2Fschedule')
    await page.getByRole('button', { name: oauthButton }).click()
    await expect(page).toHaveURL(origin + '/onboarding?next=%2Fschedule')
    await expect(page.getByLabel('Отображаемое имя', { exact: true })).toHaveValue('Демо Студент')
    expect((await qa.state()).profiles).toBe(before.profiles)
  })

  test('mobile English registration shows cancellation and remains accessible in dark theme', async ({ qa, page, context }) => {
    await qa.state()
    await context.addInitScript(() => localStorage.setItem('poly-assistant:language', 'en'))
    await page.setViewportSize({ width: 320, height: 740 })
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' })
    await mockRedirect(qa, page, 'error=access_denied')
    await page.goto('/register')
    await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
    await scanAccessibility(page)
    await page.getByRole('button', { name: 'Continue with Google' }).click()
    await expect(page.getByRole('alert')).toHaveText('Sign-in or connection was cancelled.')
  })

  if (!manualLinking) test('Google sign-in does not expose disabled manual linking', async ({ qa, page }) => {
    await page.goto('/login')
    await expect(page.getByRole('button', { name: oauthButton })).toBeVisible()
    await qa.signIn()
    await page.goto('/settings#sign-in-methods')
    await expect(page.getByText('Не подключён', { exact: true })).toBeVisible()
    await expect(page.getByText('Подключение Google вручную временно недоступно.')).toBeVisible()
    await expect(page.getByRole('button', { name: /Подключить Google|Отключить Google/ })).toHaveCount(0)
  })

  if (manualLinking) test('a rejected link keeps the current account and hides the provider error', async ({ qa, page }) => {
    await qa.signIn()
    await page.route('**/auth/v1/user/identities/authorize*', (route) =>
      route.fulfill({ status: 422, json: { code: 'identity_already_exists', message: 'Sensitive provider error' } }))
    await page.goto('/settings#sign-in-methods')
    await page.getByRole('button', { name: 'Подключить Google' }).click()
    await expect(page.getByRole('alert')).toContainText('Не удалось подключить Google')
    await expect(page.getByText(/Sensitive provider error/)).toHaveCount(0)
    await expect(page.getByText('Не подключён', { exact: true })).toBeVisible()
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('sb-127-auth-token') ?? '{}').user?.id)).toBe(sessionFor('first').user.id)
    expect((await qa.state()).oauthExchanges).toBe(0)
  })

  if (manualLinking) test('links the authenticated account and preserves saved data and access after refresh', async ({ qa, page }) => {
    const before = await qa.state()
    await qa.signIn()
    const flow = await mockRedirect(qa, page, 'code=link-code')
    await page.goto('/settings#sign-in-methods')
    await page.getByRole('button', { name: 'Подключить Google' }).click()
    await expect(page).toHaveURL(origin + '/settings#sign-in-methods')
    await expect(page.getByText('Подключён', { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Подключить Google' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: /Отключить Google/ })).toHaveCount(0)
    await page.reload()
    await expect(page.getByText('Подключён', { exact: true })).toBeVisible()
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('sb-127-auth-token') ?? '{}').user?.id)).toBe(sessionFor('first').user.id)
    const after = await qa.state()
    expect(after.tables).toEqual(before.tables)
    expect(flow.starts()).toBe(1)
  })
})
