import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { emailFor, otp, password, sessionFor } from './data'
import { scanAccessibility } from './axe'
import { widget } from './turnstile-fixture'

const provider = /^https:\/\/challenges\.cloudflare\.com\/turnstile\/v0\/api\.js\?render=explicit&onload=polyTurnstileOnLoad\d+$/

async function fixture(page: Page, failFirst = false) {
  let loads = 0
  await page.route(provider, (route) => {
    loads++
    if (failFirst && loads === 1) return route.abort()
    return route.fulfill({ contentType: 'application/javascript', body: widget })
  })
}

async function challenge(page: Page, event: 'callback' | 'expired-callback' | 'error-callback' | 'before-interactive-callback' | 'timeout-callback', token = '') {
  await expect(page.locator('[data-captcha-widget]')).toHaveCount(1)
  await page.evaluate(({ event, token }) => {
    const browser = window as Window & { fixtureCaptcha?: Record<string, (token: string) => void> }
    browser.fixtureCaptcha?.[event]?.(token)
  }, { event, token })
}

function wireToken(postData: unknown) {
  return (postData as { gotrue_meta_security?: { captcha_token?: string } }).gotrue_meta_security?.captcha_token
}

test('a same-version legacy worker upgrades without clearing storage or reloading the open tab', async ({ qa, page }) => {
  test.skip(process.env.QA_CAPTCHA_UPGRADE !== 'true', 'Requires the legacy and repaired fixture builds')
  await page.goto('/login')
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined))
  // The initial worker does not claim an already open uncontrolled tab.
  await page.reload()
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true)
  await page.getByLabel('Email', { exact: true }).fill(emailFor('first'))
  await page.getByLabel('Пароль', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Войти', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Проверка отклонена')
  expect((await qa.state()).captchaPasswordChecks).toEqual([false])
  let navigations = 0
  page.on('framenavigated', (frame) => { if (frame === page.mainFrame()) navigations++ })
  await qa.state({ captchaUpgrade: true })
  expect(await page.evaluate(async () => {
    const registration = (await navigator.serviceWorker.getRegistration())!
    const previous = registration.active
    await registration.update()
    if (registration.active !== previous) return true
    const next = registration.installing || registration.waiting
    if (!next) return false
    return new Promise<boolean>((resolve) => {
      const check = () => {
        if (next.state === 'activated') resolve(true)
        if (next.state === 'redundant') resolve(false)
      }
      next.addEventListener('statechange', check)
      check()
    })
  })).toBe(true)
  expect(navigations).toBe(0)
  await page.reload()
  expect(navigations).toBe(1)
  const submit = page.getByRole('button', { name: 'Войти', exact: true })
  await expect(submit).toBeDisabled()
  await page.getByLabel('Email', { exact: true }).fill(emailFor('first'))
  await page.getByLabel('Пароль', { exact: true }).fill(password)
  await submit.evaluate((button) => (button as HTMLButtonElement).form!.requestSubmit())
  expect((await qa.state()).captchaPasswordChecks).toEqual([false])
  await challenge(page, 'callback', 'fresh-repaired-token')
  await submit.click()
  await expect(page.getByRole('navigation').filter({ hasText: 'Главная' }).first()).toBeVisible()
  expect((await qa.state()).captchaPasswordChecks).toEqual([false, true])
  await page.reload()
  await expect(page.getByRole('navigation').filter({ hasText: 'Главная' }).first()).toBeVisible()
  expect((await qa.state()).captchaPasswordChecks).toEqual([false, true])
})

const protectedBuild = process.env.QA_TURNSTILE === 'true' && process.env.QA_CAPTCHA_UPGRADE !== 'true'

test('generic challenge failures retry twice, preserve credentials and require a fresh token', async ({ qa, page }) => {
  test.skip(!protectedBuild, 'Requires the regular Turnstile fixture build')
  await qa.state()
  await fixture(page)
  await page.clock.install()
  await page.goto('/login')
  const submit = page.getByRole('button', { name: 'Войти', exact: true })
  const current = page.locator('[data-captcha-widget]')
  await page.getByLabel('Email', { exact: true }).fill(emailFor('first'))
  await page.getByLabel('Пароль', { exact: true }).fill(password)
  const requests: (string | undefined)[] = []
  await page.route('**/auth/v1/token?grant_type=password', (route) => {
    requests.push(wireToken(route.request().postDataJSON()))
    return route.continue()
  })
  for (const [attempt, delay] of [[1, 750], [2, 1500]] as const) {
    await expect(current).toHaveAttribute('data-captcha-attempt', String(attempt))
    await challenge(page, 'error-callback', '600010')
    await challenge(page, 'callback', 'late-old-token')
    await expect(submit).toBeDisabled()
    await expect(page.getByText('Повторяем проверку безопасности…')).toBeVisible()
    await page.clock.fastForward(delay + 10)
  }
  await expect(current).toHaveAttribute('data-captcha-attempt', '3')
  await challenge(page, 'error-callback', '600010')
  await page.clock.fastForward(10_000)
  await expect(current).toHaveAttribute('data-captcha-attempt', '3')
  await expect(page.getByText(/VPN, прокси или настройки браузера/)).toBeVisible()
  await expect(page.getByLabel('Email', { exact: true })).toHaveValue(emailFor('first'))
  await expect(page.getByLabel('Пароль', { exact: true })).toHaveValue(password)
  expect(requests).toEqual([])

  await page.getByRole('button', { name: 'Повторить проверку' }).click()
  await expect(current).toHaveAttribute('data-captcha-attempt', '4')
  await challenge(page, 'callback', 'expired-before-submit')
  await expect(submit).toBeEnabled()
  await page.clock.fastForward(300_001)
  await expect(submit).toBeDisabled()
  await expect(page.getByRole('alert')).toContainText('Срок проверки истёк')
  expect(requests).toEqual([])
  await page.getByRole('button', { name: 'Повторить проверку' }).click()
  await challenge(page, 'callback', 'new-valid-token')
  await submit.evaluate((button) => {
    const form = (button as HTMLButtonElement).form!
    form.requestSubmit()
    form.requestSubmit()
  })
  await expect.poll(() => requests).toEqual(['new-valid-token'])
})

test('permanent configuration failure is localized and does not retry', async ({ qa, page }) => {
  test.skip(!protectedBuild, 'Requires the regular Turnstile fixture build')
  await qa.state()
  await page.addInitScript(() => localStorage.setItem('poly-assistant:language', 'en'))
  await fixture(page)
  await page.clock.install()
  await page.goto('/login')
  await challenge(page, 'error-callback', '110200')
  await page.clock.fastForward(10_000)
  await expect(page.locator('[data-captcha-widget]')).toHaveAttribute('data-captcha-attempt', '1')
  await expect(page.getByRole('alert')).toContainText('The security check is currently unavailable for this site')
  await expect(page.getByRole('button', { name: 'Retry the security check' })).toHaveCount(0)
})

test('guest entry waits for CAPTCHA and uses each submitted token once', async ({ qa, page }) => {
  test.skip(!protectedBuild, 'Requires the regular Turnstile fixture build')
  await qa.state()
  await fixture(page)
  const requests: (string | undefined)[] = []
  await page.route('**/auth/v1/signup', (route) => {
    requests.push(wireToken(route.request().postDataJSON()))
    return route.fulfill({
      status: 400,
      headers: { 'x-supabase-api-version': '2024-01-01' },
      json: { code: 'captcha_failed', message: 'Fixture rejection' },
    })
  })
  await page.setViewportSize({ width: 320, height: 720 })
  await page.goto('/demo')
  await expect(page.getByRole('heading', { name: 'Попробуй Поли', exact: true })).toBeVisible()
  await expect(page.getByText('Без регистрации. Доступ на 24 часа.', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'RU', exact: true })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'На страницу Поли', exact: true })).toHaveCount(0)
  await expect(page.locator('[data-captcha-widget]')).toHaveAttribute('data-captcha-size', 'compact')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  const proceed = page.getByRole('button', { name: 'Войти как гость', exact: true })
  await expect(proceed).toBeDisabled()
  expect(requests).toEqual([])
  await challenge(page, 'callback', 'guest-first-token')
  await proceed.click()
  await expect.poll(() => requests).toEqual(['guest-first-token'])
  await expect(proceed).toBeDisabled()
  await expect(page.locator('[data-captcha-widget]')).toHaveAttribute('data-captcha-attempt', '2')
  await challenge(page, 'callback', 'guest-fresh-token')
  await proceed.click()
  await expect.poll(() => requests).toEqual(['guest-first-token', 'guest-fresh-token'])
})

if (protectedBuild) for (const language of ['ru', 'en'] as const) {
  test(`guest entry in ${language} resumes once and expires at 24 hours`, async ({ qa, page }, info) => {
    const start = Date.now()
    await qa.state({ guestStart: start })
    await fixture(page)
    await page.setViewportSize({ width: 390, height: 844 })
    const theme = language === 'ru' ? 'light' : 'dark'
    await page.addInitScript(({ language, theme }) => {
      localStorage.setItem('poly-assistant:language', language)
      localStorage.setItem('poly-assistant:theme', theme)
    }, { language, theme })
    const session = sessionFor('first')
    const tokens: (string | undefined)[] = []
    await page.route('**/auth/v1/signup', (route) => {
      tokens.push(wireToken(route.request().postDataJSON()))
      return route.fulfill({ json: {
        ...session,
        user: { ...session.user, is_anonymous: true, email: '', identities: [], created_at: new Date(start).toISOString() },
      } })
    })
    await page.goto('/demo')
    const button = page.getByRole('button', { name: language === 'ru' ? 'Войти как гость' : 'Continue as guest' })
    await expect(button).toBeDisabled()
    await challenge(page, 'callback', 'guest-ok')
    await expect(button).toBeEnabled()
    await scanAccessibility(page)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    await page.screenshot({ path: info.outputPath('guest-' + theme + '.png'), animations: 'disabled' })
    await page.keyboard.press('Tab')
    await expect(button).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/$/)
    const heading = page.getByRole('heading', { name: language === 'ru' ? 'Гость' : 'Guest', exact: true })
    await page.goto('/profile')
    await expect(heading).toBeVisible()
    await page.reload()
    await expect(heading).toBeVisible()
    await page.evaluate(() => sessionStorage.removeItem('poly-assistant:guest-mode'))
    await page.goto('/demo')
    await expect(page).toHaveURL(/\/$/)
    await page.goto('/profile')
    await expect(heading).toBeVisible()
    expect(tokens).toEqual(['guest-ok'])
    await page.clock.setFixedTime(new Date(start + 86_400_000))
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await expect(page).toHaveURL(/\/demo\?ended=1$/)
    await expect(page.getByRole('alert')).toHaveText(language === 'ru' ? 'Гостевой доступ завершён.' : 'Your guest access has ended.')
    expect(await page.evaluate(() => localStorage.getItem('poly-assistant:guest:' + location.origin))).toBeNull()
  })
}

test('guest entry is localized and compact on a desktop dark theme', async ({ qa, page }) => {
  test.skip(!protectedBuild, 'Requires the regular Turnstile fixture build')
  await qa.state()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.addInitScript(() => {
    localStorage.setItem('poly-assistant:language', 'en')
    localStorage.setItem('poly-assistant:theme', 'dark')
  })
  await fixture(page)
  await page.goto('/demo')
  await expect(page.getByRole('heading', { name: 'Try Poly', exact: true })).toBeVisible()
  await expect(page.getByText('No sign-up. Access for 24 hours.', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'EN', exact: true })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Back to Poly', exact: true })).toHaveCount(0)
  await expect(page.locator('[data-captcha-widget]')).toHaveAttribute('data-captcha-widget', 'dark:en')
  await expect(page.locator('[data-captcha-widget]')).toHaveAttribute('data-captcha-size', 'flexible')
  const proceed = page.getByRole('button', { name: 'Continue as guest', exact: true })
  await expect(proceed).toBeDisabled()
  await challenge(page, 'callback', 'guest-desktop-token')
  await expect(proceed).toBeEnabled()
})

test('Turnstile blocks login on script failure and expiry, rotates tokens and prevents duplicate submit', async ({ qa, page }) => {
  test.skip(!protectedBuild, 'Requires the regular Turnstile fixture build')
  await qa.state()
  await page.setViewportSize({ width: 320, height: 800 })
  await page.addInitScript(() => localStorage.setItem('poly-assistant:theme', 'dark'))
  await fixture(page, true)
  const requests: (string | undefined)[] = []
  await page.route('**/auth/v1/token?grant_type=password', async (route) => {
    requests.push(wireToken(route.request().postDataJSON()))
    if (requests.length === 1) {
      await route.fulfill({ status: 400, headers: { 'x-supabase-api-version': '2024-01-01' }, json: { code: 'invalid_credentials', message: 'Invalid credentials' } })
    } else await route.continue()
  })
  await page.goto('/login')
  const submit = page.getByRole('button', { name: 'Войти', exact: true })
  await expect(page.getByRole('alert')).toContainText('Проверка безопасности недоступна')
  await expect(submit).toBeDisabled()
  await page.getByRole('button', { name: 'Повторить проверку' }).click()
  const active = page.locator('[data-captcha-widget]')
  await expect(active).toHaveAttribute('data-captcha-widget', 'dark:ru')
  await expect(active).toHaveAttribute('data-test-sitekey', '1x00000000000000000000AA')
  await expect(active).toHaveAttribute('data-captcha-appearance', 'interaction-only')
  await expect(active).toHaveAttribute('data-captcha-size', 'compact')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  await page.getByLabel('Email', { exact: true }).fill(emailFor('first'))
  await page.getByLabel('Пароль', { exact: true }).fill(password)

  await challenge(page, 'callback', 'expired-fixture')
  await expect(submit).toBeEnabled()
  await challenge(page, 'expired-callback')
  await expect(submit).toBeDisabled()
  await expect(page.getByRole('alert')).toContainText('Срок проверки истёк')
  expect(requests).toEqual([])
  await page.getByRole('button', { name: 'Повторить проверку' }).click()
  await challenge(page, 'callback', 'single-use-one')
  await submit.evaluate((button) => {
    const form = (button as HTMLButtonElement).form!
    form.requestSubmit()
    form.requestSubmit()
  })
  await expect.poll(() => requests).toEqual(['single-use-one'])
  await expect(page.getByRole('alert')).toContainText('Неверный email или пароль')
  await expect(submit).toBeDisabled()

  await challenge(page, 'error-callback')
  await expect(submit).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Повторить проверку' })).toBeVisible()
  expect(requests).toEqual(['single-use-one'])
  await page.getByRole('button', { name: 'Повторить проверку' }).click()
  await challenge(page, 'callback', 'single-use-two')
  await submit.click()
  await expect(page.getByRole('navigation').filter({ hasText: 'Главная' }).first()).toBeVisible()
  expect(requests).toEqual(['single-use-one', 'single-use-two'])
})

test('Turnstile sends a fresh token for signup and resend but preserves OTP verification', async ({ qa, page }) => {
  test.skip(!protectedBuild, 'Requires the regular Turnstile fixture build')
  await qa.state()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.addInitScript(() => localStorage.setItem('poly-assistant:theme', 'light'))
  await fixture(page)
  const requests: Record<string, string | undefined> = {}
  await page.route('**/auth/v1/{signup,resend,verify}*', (route) => {
    requests[new URL(route.request().url()).pathname.split('/').at(-1)!] = wireToken(route.request().postDataJSON())
    return route.continue()
  })
  await page.clock.install()
  await page.goto('/register')
  await expect(page.locator('[data-captcha-widget]')).toHaveAttribute('data-captcha-widget', 'light:ru')
  await page.getByLabel('Email', { exact: true }).fill(emailFor('new'))
  await page.getByLabel('Фамилия', { exact: true }).fill('QA')
  await page.getByLabel('Имя', { exact: true }).fill('Анна')
  await page.getByLabel('Пароль', { exact: true }).fill('P8!z4K')
  await page.getByLabel('Подтверди пароль').fill('P8!z4K')
  await challenge(page, 'callback', 'signup-token')
  await page.getByRole('button', { name: 'Зарегистрироваться' }).click()
  await expect(page.getByLabel('Код из письма')).toBeVisible()
  expect(requests.signup).toBe('signup-token')

  await page.clock.fastForward(61_000)
  const resend = page.getByRole('button', { name: 'Отправить код ещё раз' })
  await expect(resend).toBeDisabled()
  await challenge(page, 'callback', 'resend-token')
  await resend.click()
  await expect.poll(() => requests.resend).toBe('resend-token')
  await page.getByLabel('Код из письма').fill(otp)
  await page.getByRole('button', { name: 'Подтвердить email', exact: true }).click()
  await expect(page).toHaveURL(/\/onboarding/)
  expect(requests).toHaveProperty('verify', undefined)
})

test('Turnstile rejection in password recovery stays on the form and requires another token', async ({ qa, page }) => {
  test.skip(!protectedBuild, 'Requires the regular Turnstile fixture build')
  await qa.state()
  await page.setViewportSize({ width: 1440, height: 900 })
  await fixture(page)
  const requests: (string | undefined)[] = []
  await page.route('**/auth/v1/recover*', async (route) => {
    requests.push(wireToken(route.request().postDataJSON()))
    if (requests.length === 1) {
      await route.fulfill({ status: 400, headers: { 'x-supabase-api-version': '2024-01-01' }, json: { code: 'captcha_failed', message: 'Rejected' } })
    } else await route.continue()
  })
  await page.goto('/forgot-password')
  await page.getByLabel('Email', { exact: true }).fill(emailFor('first'))
  const send = page.getByRole('button', { name: 'Отправить код', exact: true })
  const active = page.locator('[data-captcha-widget]')
  await expect(active).toHaveAttribute('data-captcha-size', 'flexible')
  const emailBox = (await page.getByLabel('Email', { exact: true }).boundingBox())!
  const captchaBox = (await active.boundingBox())!
  expect(captchaBox.x).toBe(emailBox.x)
  expect(captchaBox.width).toBe(emailBox.width)
  const initialSubmitY = (await send.boundingBox())!.y
  await challenge(page, 'callback', 'rejected-token')
  expect((await send.boundingBox())!.y).toBe(initialSubmitY)
  await send.click()
  await expect(page.getByRole('alert')).toContainText('Проверка отклонена')
  await expect(send).toBeDisabled()
  await challenge(page, 'callback', 'new-token')
  await send.click()
  await expect(page.getByLabel('Код из письма')).toBeVisible()
  expect(requests).toEqual(['rejected-token', 'new-token'])
})

test('Turnstile distinguishes slow loading, an unavailable challenge and interactive timeout', async ({ qa, page }) => {
  test.skip(!protectedBuild, 'Requires the regular Turnstile fixture build')
  await qa.state()
  await page.clock.install()
  const diagnostics: string[] = []
  page.on('console', (message) => {
    if (message.text().startsWith('[Poly Turnstile]')) diagnostics.push(message.text())
  })
  let scripts = 0
  await page.route(provider, (route) => {
    scripts++
    if (scripts === 1) return route.fulfill({ contentType: 'application/javascript', body: '/* no ready callback */' })
    return route.fulfill({ contentType: 'application/javascript', body: widget })
  })
  await page.goto('/login')
  const submit = page.getByRole('button', { name: 'Войти', exact: true })
  await expect(submit).toBeDisabled()
  await expect(page.getByText('Загружаем проверку безопасности…')).toBeVisible()
  await page.clock.fastForward(12_100)
  await expect(page.getByRole('alert')).toContainText('Проверка безопасности недоступна')
  await page.getByRole('button', { name: 'Повторить проверку' }).click()
  await expect(page.locator('[data-captcha-widget]')).toHaveCount(1)
  await page.clock.fastForward(45_100)
  await expect(page.getByRole('alert')).toContainText('Проверка заняла слишком много времени')
  await challenge(page, 'callback', 'late-fixture')
  await expect(submit).toBeDisabled()

  await page.getByRole('button', { name: 'Повторить проверку' }).click()
  await challenge(page, 'before-interactive-callback')
  await page.clock.fastForward(45_100)
  await expect(page.getByText('Загружаем проверку безопасности…')).toBeHidden()
  await challenge(page, 'timeout-callback')
  await expect(page.getByRole('alert')).toContainText('Проверка заняла слишком много времени')

  await page.getByRole('button', { name: 'Повторить проверку' }).click()
  await challenge(page, 'error-callback', '200500')
  await expect.poll(() => diagnostics.join(' ')).toContain('widget-error 200500')
  await page.getByRole('button', { name: 'Повторить проверку' }).click()
  await challenge(page, 'error-callback', 'private-fixture-string')
  await expect.poll(() => diagnostics.join(' ')).toContain('widget-error unknown')
  expect(diagnostics.join(' ')).not.toContain('private-fixture-string')
  await page.getByRole('button', { name: 'Повторить проверку' }).click()
  await challenge(page, 'callback', 'fresh-fixture')
  await expect(submit).toBeEnabled()
})

test('A restored student session leaves login without loading Turnstile', async ({ qa, page }) => {
  test.skip(!protectedBuild, 'Requires the regular Turnstile fixture build')
  await qa.useSession()
  let requests = 0
  await page.route(provider, (route) => { requests++; return route.abort() })
  await page.goto('/login')
  await expect(page.getByRole('navigation').filter({ hasText: 'Главная' }).first()).toBeVisible()
  expect(requests).toBe(0)
})
