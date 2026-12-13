import { test, expect } from './fixtures'
import {
  emailFor,
  otp,
  secondGroupId,
  subgroupId,
  secondId,
} from './data'

test('protected route, invalid input, registration, OTP and onboarding', async ({
  page,
  qa,
}) => {
  await page.goto('/tasks')
  await expect(page).toHaveURL(/\/login/)
  await page.getByRole('link', { name: 'Регистрация' }).click()
  await page.getByRole('button', { name: 'Зарегистрироваться' }).click()
  const email = page.getByLabel('Email', { exact: true })
  await expect(email).toHaveAttribute('aria-invalid', 'true')
  const description = await email.getAttribute('aria-describedby')
  await expect(page.locator('[id="' + description + '"]')).toContainText(
    'корректный email',
  )
  await email.fill('anna@example..com')
  await page.getByRole('button', { name: 'Зарегистрироваться' }).click()
  await expect(email).toHaveAttribute('aria-invalid', 'true')
  await email.fill(emailFor('new'))
  await page.getByLabel('Фамилия', { exact: true }).fill('QA')
  await page.getByLabel('Имя', { exact: true }).fill('Анна-Мария')
  await page.getByLabel('Пароль', { exact: true }).fill('P8!z4K')
  await page.getByLabel('Подтверди пароль').fill('P8!z4K')
  await page.getByRole('button', { name: 'Зарегистрироваться' }).click()
  const code = page.getByLabel('Код из письма')
  await code.fill('000000')
  await page.getByRole('button', { name: 'Подтвердить' }).click()
  await expect(code).toHaveAttribute('aria-invalid', 'true')
  await code.fill(otp)
  await page.getByRole('button', { name: 'Подтвердить' }).click()
  await expect(page).toHaveURL(/\/onboarding/)
  await page.getByLabel('Отображаемое имя').fill('Анна-Мария QA')
  await page.getByRole('button', { name: /Учебная группа/ }).click()
  await page.getByRole('combobox', { name: 'Поиск учебной группы' }).fill('243')
  await page.getByRole('option', { name: '243-322' }).click()
  await page
    .getByRole('combobox', { name: 'Подгруппа', exact: true })
    .selectOption(subgroupId)
  await page.getByRole('button', { name: 'Сохранить профиль' }).click()
  await expect(page).not.toHaveURL(/\/onboarding/)
  expect((await qa.state()).tables.profiles).toContainEqual(
    expect.objectContaining({
      display_name: 'Анна-Мария QA',
      group_id: secondGroupId,
      subgroup_id: subgroupId,
    }),
  )
  await page.goto('/profile')
  const name = page.getByLabel('Отображаемое имя')
  await name.fill('Анна QA')
  await page.getByRole('button', { name: 'Сохранить профиль' }).click()
  await expect
    .poll(async () =>
      (await qa.state()).tables.profiles?.some(
        (row) => row.display_name === 'Анна QA',
      ),
    )
    .toBe(true)
  await page.reload()
  await expect(name).toHaveValue('Анна QA')
})

test('login, logout, switch accounts and keep private tasks separate', async ({
  page,
  qa,
}) => {
  await qa.signIn()
  await page.goto('/tasks')
  await expect(page.getByText('Личная задача Альфы')).toBeVisible()
  await expect(page.getByText('Личная задача Беты')).toHaveCount(0)
  await page.goto('/settings#account')
  await page.getByRole('button', { name: 'Выйти из аккаунта', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Выйти из аккаунта?' })
  await expect(dialog.getByRole('button', { name: 'Остаться' })).toBeFocused()
  await dialog.getByRole('button', { name: 'Выйти' }).click()
  await expect(page).toHaveURL(/\/login/)
  await qa.signIn('second')
  await page.goto('/tasks')
  await expect(page.getByText('Личная задача Беты')).toBeVisible()
  await expect(page.getByText('Личная задача Альфы')).toHaveCount(0)
})

test('expired SDK session redirects to login without displaying private data', async ({
  page,
  qa,
}) => {
  await qa.useSession('first', true)
  await page.goto('/tasks')
  await expect(page).toHaveURL(/\/login/)
  await expect(page.getByText('Личная задача Альфы')).toHaveCount(0)
})

test('password recovery through a separate OTP challenge', async ({
  page,
  qa,
}) => {
  await qa.state()
  await page.goto('/forgot-password')
  await page.getByLabel('Email', { exact: true }).fill(emailFor('second'))
  await page.getByRole('button', { name: 'Отправить код' }).click()
  await page.getByLabel('Код из письма').fill(otp)
  await page.getByRole('button', { name: 'Подтвердить' }).click()
  await expect(page).toHaveURL(/\/reset-password/)
  const password = page.getByLabel('Пароль', { exact: true })
  const confirmation = page.getByLabel('Подтверди пароль')
  const save = page.getByRole('button', { name: 'Сохранить пароль' })
  await password.fill('T2!ka')
  await confirmation.fill('T2!ka')
  await save.click()
  await expect(password).toHaveAttribute('aria-invalid', 'true')
  await expect(page.getByRole('alert')).toContainText('не менее 6 символов')
  await password.fill('T2!ka8')
  await confirmation.fill('T2!ka8')
  await save.click()
  await expect(page.getByRole('status')).toContainText('Пароль обновлён')
  await page.getByRole('link', { name: 'К входу' }).click()
  await expect(page).toHaveURL(/\/login/)
  expect(
    (await qa.state()).tables.profiles?.some((row) => row.id === secondId),
  ).toBeTruthy()
})
