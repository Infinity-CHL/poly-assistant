import { test, expect } from './fixtures'
import { emailFor, existingChat, otp, password } from './data'
import { scanAccessibility as scan } from './axe'

const pages = [
  ['/', /Спроси Поли|Студент Альфа/],
  ['/schedule?date=2026-11-30', 'Системное моделирование'],
  ['/tasks', 'Личная задача Альфы'],
  ['/assistant', 'О чём поговорим?'],
  ['/assistant/' + existingChat, 'История первого аккаунта'],
  ['/documents', /Найти|Поиск/],
  ['/navigation', 'Учебные корпуса'],
  ['/notifications', 'Проверка уведомлений'],
  ['/profile', 'Личные данные'],
  ['/settings', 'История обновлений'],
  ['/more', 'Университет'],
  ['/no-such-screen', /Страница не найдена/i],
] as const

for (const theme of ['light', 'dark'] as const) {
  test.describe(theme, () => {
    test.beforeEach(async ({ context, page }) => {
      await page.setViewportSize(
        theme === 'light'
          ? { width: 390, height: 840 }
          : { width: 1440, height: 900 },
      )
      await context.addInitScript(
        (value) => localStorage.setItem('poly-assistant:theme', value),
        theme,
      )
    })
    for (const [path, content] of pages) {
      test('axe ' + path, async ({ page, qa }) => {
        await qa.useSession()
        await page.goto(path)
        await expect(
          page.getByRole('main').getByText(content).first(),
        ).toBeVisible()
        await scan(page)
      })
    }

    for (const [path, focus] of [
      ['/login', 'Email'],
      ['/register', 'Имя'],
      ['/forgot-password', 'Email'],
      ['/auth/callback', 'К странице входа'],
    ] as const) {
      test('axe ' + path, async ({ page, qa }) => {
        await qa.state()
        await page.goto(path)
        if (path === '/auth/callback')
          await expect(page.getByRole('link', { name: focus })).toBeVisible()
        else await expect(page.getByLabel(focus, { exact: true })).toBeVisible()
        await scan(page)
      })
    }

    test('axe recovery OTP, invalid code and new password', async ({
      page,
      qa,
    }) => {
      await qa.state()
      await page.goto('/forgot-password')
      await page.getByLabel('Email', { exact: true }).fill(emailFor('second'))
      await page.getByRole('button', { name: 'Отправить код' }).click()
      const code = page.getByLabel('Код из письма')
      await code.fill('000000')
      await page.getByRole('button', { name: 'Подтвердить' }).click()
      await expect(code).toHaveAttribute('aria-invalid', 'true')
      await scan(page)
      await code.fill(otp)
      await page.getByRole('button', { name: 'Подтвердить' }).click()
      await expect(
        page.getByRole('heading', { name: /новый пароль/i }),
      ).toBeVisible()
      await scan(page)
    })

    test('axe onboarding, group picker and keyboard selection', async ({
      page,
      qa,
    }) => {
      await qa.state()
      await page.goto('/register')
      await page.getByLabel('Email', { exact: true }).fill(emailFor('new'))
      await page.getByLabel('Фамилия', { exact: true }).fill('Соколова')
      await page.getByLabel('Имя', { exact: true }).fill('Анна')
      await page.getByLabel('Пароль', { exact: true }).fill(password)
      await page.getByLabel('Подтверди пароль').fill(password)
      await page.getByRole('button', { name: 'Зарегистрироваться' }).click()
      await page.getByLabel('Код из письма').fill(otp)
      await page.getByRole('button', { name: 'Подтвердить' }).click()
      await expect(page.getByLabel('Отображаемое имя')).toBeVisible()
      await scan(page)
      const trigger = page.getByRole('button', { name: /Учебная группа/ })
      await trigger.press('Enter')
      const search = page.getByRole('combobox', {
        name: 'Поиск учебной группы',
      })
      await expect(search).toBeFocused()
      await search.fill('243')
      await expect(page.getByRole('option', { name: '243-322' })).toBeVisible()
      await scan(page, 'dialog[open]')
      await search.press('ArrowDown')
      await search.press('Enter')
      await expect(trigger).toContainText('243-322')
      await expect(trigger).toBeFocused()
    })

    test('axe lesson details and restored focus', async ({ page, qa }) => {
      await qa.useSession()
      await page.goto('/schedule?date=2026-11-30')
      const lesson = page.getByRole('button', {
        name: /Системное моделирование/,
      })
      await lesson.press('Enter')
      const dialog = page.getByRole('dialog')
      await expect(dialog).toBeVisible()
      await scan(page, 'dialog[open]')
      await page.keyboard.press('Escape')
      await expect(dialog).toBeHidden()
      await expect(lesson).toBeFocused()
    })

    test('axe avatar error and installation panels', async ({ page, qa }) => {
      await qa.useSession()
      await page.goto('/profile')
      const avatar = page.getByRole('button', { name: 'Редактировать аватар' })
      await avatar.press('Enter')
      const dialog = page.getByRole('dialog', { name: 'Аватар' })
      const upload = dialog.getByLabel('Фото с устройства')
      await upload.setInputFiles({
        name: 'sample.txt',
        mimeType: 'text/plain',
        buffer: Buffer.from('test'),
      })
      await expect(upload).toHaveAttribute('aria-invalid', 'true')
      await expect(dialog.getByRole('alert')).toBeVisible()
      await scan(page, 'dialog[open]')
      await page.keyboard.press('Escape')
      await expect(avatar).toBeFocused()
      await page.goto('/settings#installation')
      const install = page.getByRole('button', {
        name: 'Установить приложение',
        exact: true,
      })
      await install.press('Enter')
      await expect(
        page.getByRole('dialog', { name: 'Установить приложение' }),
      ).toBeVisible()
      await scan(page, 'dialog[open]')
      await page.keyboard.press('Escape')
      await expect(install).toBeFocused()
    })

    test('axe task form and calendar', async ({ page, qa }) => {
      await qa.useSession()
      await page.goto('/tasks')
      await page.getByRole('button', { name: 'Новая задача' }).press('Space')
      await expect(page.getByLabel('Название', { exact: true })).toBeVisible()
      await scan(page)
      await page.getByRole('button', { name: 'Выбрать дедлайн' }).press('Enter')
      await expect(page.getByRole('grid', { name: 'Дни месяца' })).toBeVisible()
      await scan(page)
    })
  })
}

test.describe('touch and keyboard', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } })

  test('mobile history traps focus, closes with Escape and keeps pointer focus discreet', async ({
    page,
    qa,
  }) => {
    await qa.useSession()
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/assistant')
    const trigger = page.getByRole('button', { name: 'Диалоги' })
    await trigger.tap()
    const history = page.getByRole('dialog', { name: 'История диалогов' })
    await expect(history).toBeVisible()
    const close = history.getByRole('button', { name: 'Закрыть историю' })
    await expect(close).toBeFocused()
    await trigger.evaluate((node) => node.focus())
    await expect(close).toBeFocused()
    expect(await close.evaluate((node) => node.matches(':focus-visible'))).toBe(
      false,
    )
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'off')
    await scan(page, '.app-chat-history')
    await page.keyboard.press('Tab')
    await expect(history.getByRole('searchbox')).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await expect(close).toBeFocused()
    expect(await close.evaluate((node) => node.matches(':focus-visible'))).toBe(
      true,
    )
    const rename = history.getByRole('button', { name: 'Переименовать диалог' })
    await rename.press('Enter')
    const nested = page.getByRole('dialog', { name: 'Переименовать диалог' })
    await expect(nested.getByRole('textbox')).toBeFocused()
    await scan(page, '.chat-history-action')
    await page.keyboard.press('Escape')
    await expect(rename).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(history).toBeHidden()
    await expect(trigger).toBeFocused()
  })
})

test('skip link and route changes put keyboard focus in content', async ({
  page,
  qa,
}) => {
  await qa.useSession()
  await page.goto('/')
  const skip = page.getByRole('link', { name: 'К содержимому' })
  await expect(skip).toBeAttached()
  await page.keyboard.press('Tab')
  await expect(skip).toBeFocused()
  await page.keyboard.press('Enter')
  const main = page.getByRole('main')
  await expect(main).toBeFocused()
  const schedule = page
    .getByRole('navigation', { name: 'Основная навигация' })
    .getByRole('link', { name: 'Пары' })
  await schedule.press('Enter')
  await expect(page).toHaveURL(/\/schedule/)
  await expect(main).toBeFocused()
})

test('200 percent text scaling preserves long input and task controls', async ({
  page,
  qa,
}) => {
  await qa.useSession()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/tasks')
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%'
  })
  const create = page.getByRole('button', { name: 'Новая задача' })
  await expect(create).toBeInViewport()
  await create.press('Enter')
  const input = page.getByLabel('Название', { exact: true })
  await input.fill(
    'Подготовить пояснительную записку по проектированию информационной системы',
  )
  await expect(input).toBeFocused()
  const deadline = page.getByRole('button', { name: 'Выбрать дедлайн' })
  await deadline.press('Enter')
  const grid = page.getByRole('grid', { name: 'Дни месяца' })
  const day = grid.locator('button[tabindex="0"]')
  await expect(day).toBeFocused()
  const initialDate = await day.getAttribute('aria-label')
  await day.press('ArrowRight')
  await expect(day).not.toHaveAttribute('aria-label', initialDate!)
  await expect(day).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(deadline).toBeFocused()
  const rootOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > innerWidth,
  )
  expect(rootOverflow).toBe(false)
})
