import { test, expect } from './fixtures'
import { emailFor, password } from './data'
import { auth } from '../../src/shared/i18n/auth'

test('recovery presents the same OTP screen after a normal or address-limited result', async ({
  qa,
  page,
}) => {
  await qa.state()
  let addressLimited = false
  await page.route('**/auth/v1/recover*', async (route) => {
    await route.fulfill({
      status: addressLimited ? 429 : 200,
      headers: { 'x-supabase-api-version': '2024-01-01' },
      json: addressLimited
        ? { code: 'over_email_send_rate_limit', message: 'Address limited' }
        : {},
    })
  })
  for (const limited of [false, true]) {
    addressLimited = limited
    await page.goto('/forgot-password')
    await page
      .getByLabel('Email', { exact: true })
      .fill('person@example.invalid')
    await page
      .getByRole('button', { name: 'Отправить код', exact: true })
      .click()
    await expect(
      page.getByText('Слишком много попыток', { exact: false }),
    ).toHaveCount(0)
    await expect(
      page.getByRole('button', { name: 'Подтвердить код' }),
    ).toBeVisible()
  }
})

test('signup validates names, maps the hook denial and keeps duplicate signup neutral', async ({
  qa,
  page,
}) => {
  await qa.state()
  let signups = 0
  let releaseSignup!: () => void
  const allowedRequest = new Promise<void>((resolve) => {
    releaseSignup = resolve
  })
  await page.route('**/auth/v1/signup*', async (route) => {
    signups += 1
    const input = route.request().postDataJSON()
    expect(input.data.display_name).toBe('da Silva José')
    if (input.email === 'person@MAILINATOR.COM') {
      await route.fulfill({
        status: 400,
        headers: { 'x-supabase-api-version': '2024-01-01' },
        json: { code: 'hook_error', message: 'poly_disposable_email' },
      })
      return
    }
    await allowedRequest
    await route.fulfill({
      status: 422,
      headers: { 'x-supabase-api-version': '2024-01-01' },
      json: { code: 'user_already_exists', message: 'User already registered' },
    })
  })

  await page.goto('/register')
  const email = page.getByLabel('Email', { exact: true })
  const surname = page.getByLabel('Фамилия', { exact: true })
  const name = page.getByLabel('Имя', { exact: true })
  const submit = page.getByRole('button', { name: 'Зарегистрироваться' })
  await email.fill('person@MAILINATOR.COM')
  await surname.fill('  da\u00a0  Silva ')
  await name.fill('Аня*')
  await page.getByLabel('Пароль', { exact: true }).fill(password)
  await page.getByLabel('Подтверди пароль').fill(password)
  await submit.click()
  await expect(name).toHaveAttribute('aria-invalid', 'true')
  await expect(name).toHaveAccessibleDescription(auth.ru.nameInvalid)
  await expect(page.getByRole('alert')).toHaveText(auth.ru.nameInvalid)
  expect(signups).toBe(0)

  await name.fill('  Jose\u0301 ')
  await submit.click()
  await expect(page.getByRole('alert')).toContainText('одноразовой почты')
  expect(signups).toBe(1)

  await email.fill(emailFor('first'))
  await submit.click()
  await expect.poll(() => signups).toBe(2)
  await page.locator('form').dispatchEvent('submit')
  releaseSignup()
  await expect(
    page.getByRole('heading', { name: 'Подтвердите email' }),
  ).toBeVisible()
  expect(signups).toBe(2)
  await expect(page.getByText('User already registered')).toHaveCount(0)
  await expect(
    page.getByRole('button', { name: /Новый код через/ }),
  ).toBeDisabled()
})

test('legacy profiles retain account access and can repair the name in place', async ({
  qa,
  page,
}) => {
  await qa.state({ legacyName: 'Администратор' })
  await qa.signIn()
  await expect(page.getByRole('main').getByText(/Администратор/)).toHaveCount(0)
  await page.goto('/tasks')
  await expect(page.getByText('Личная задача Альфы')).toBeVisible()
  await page.goto('/profile')
  const name = page.getByLabel('Отображаемое имя')
  await expect(name).toHaveValue('Администратор')
  await expect(page.getByText(/Обновите отображаемое имя/)).toBeVisible()
  await name.fill(' 李  明 ')
  await page.getByRole('button', { name: 'Сохранить профиль' }).click()
  await expect(page.getByText('Профиль сохранён.')).toBeVisible()
  await page.reload()
  await expect(name).toHaveValue('李 明')
  await expect(page.getByText(/Обновите отображаемое имя/)).toHaveCount(0)
})
