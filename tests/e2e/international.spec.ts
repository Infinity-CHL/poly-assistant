import { mkdir } from 'node:fs/promises'
import { test, expect } from './fixtures'
import { scanAccessibility } from './axe'

test.describe('first visit language choice', () => {
  test.use({ firstLanguageVisit: true })

  test('language follows the device, survives reload and switching keeps the sign-up form intact', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'languages', { value: ['en-AU', 'ru-RU'] })
  })
  await page.setViewportSize({ width: 320, height: 900 })
  await page.goto('/register')
  await expect(page.getByRole('heading', { name: 'Choose your app language' })).toBeVisible()
  await expect(page.getByLabel('Name', { exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'English', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Registration' }),
  ).toBeVisible()
  await page.getByLabel('Name', { exact: true }).fill('Amélie O’Neill')
  const picker = page.getByRole('button', { name: /^(RU|EN)$/ })
  await picker.click()
  await expect(page.getByText('More languages')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(picker).toHaveAttribute('aria-expanded', 'false')
  await picker.click()
  await page.getByRole('button', { name: 'Русский', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Регистрация' })).toBeVisible()
  await expect(page.getByLabel('Имя', { exact: true })).toHaveValue(
    'Amélie O’Neill',
  )
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru')
  await picker.click()
  await page.getByRole('button', { name: 'English', exact: true }).click()
  await page.goto('/international')
  await expect(
    page.getByRole('heading', { name: 'International student support' }),
  ).toBeVisible()
  await expect(
    page.getByRole('link', { name: 'Official source · International Office' }),
  ).toHaveAttribute(
    'href',
    'https://mospolytech.ru/postupayushchim/inostrannim-abiturientam/',
  )
  await scanAccessibility(page)
  if (
    process.env.QA_V04_CAPTURE === 'true' &&
    test.info().project.name !== 'ios-webkit'
  ) {
    const dir = 'docs/screenshots/v0.4.0'
    await mkdir(dir, { recursive: true })
    await page.screenshot({
      path: dir + '/international-en-light.png',
      animations: 'disabled',
    })
  }
})
})

test('Pioneer collection renders in both themes and reduced motion disables animation', async ({
  qa,
  page,
}) => {
  test.skip(
    process.env.QA_PIONEER !== 'true',
    'The test build must enable the Pioneer preview',
  )
  await qa.useSession()
  await qa.state({ pioneer: true })
  const dir = 'docs/screenshots/v0.4.0'
  await page.setViewportSize({ width: 390, height: 960 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const [theme, language] of [
    ['light', 'ru'],
    ['dark', 'en'],
  ] as const) {
    await page.addInitScript(
      ([mode, locale]) => {
        localStorage.setItem('poly-assistant:theme', mode)
        localStorage.setItem('poly-assistant:language', locale)
      },
      [theme, language] as const,
    )
    await page.goto('/profile')
    await expect(
      page.getByRole('heading', { name: 'Poly Pioneer' }),
    ).toBeVisible()
    await expect(
      page.getByText(language === 'ru' ? '№ 001 из 100' : 'No. 001 of 100'),
    ).toBeVisible()
    await expect(page.locator('.pioneer-badge')).toHaveCSS(
      'animation-name',
      'none',
    )
    if (
      process.env.QA_V04_CAPTURE === 'true' &&
      test.info().project.name !== 'ios-webkit'
    ) {
      await mkdir(dir, { recursive: true })
      await page.screenshot({
        path: dir + '/pioneer-' + theme + '.png',
        animations: 'disabled',
      })
    }
  }
})

test('Pioneer congratulations acknowledges once and survives reload', async ({
  qa,
  page,
}) => {
  test.skip(process.env.QA_PIONEER !== 'true', 'Pioneer preview required')
  await qa.useSession()
  let acknowledged = false
  await page.route('**/rest/v1/achievement_awards?*', (route) =>
    route.fulfill({ json: acknowledged ? null : { serial: 11 } }),
  )
  await page.route('**/rest/v1/rpc/acknowledge_poly_pioneer', (route) => {
    acknowledged = true
    return route.fulfill({ json: true })
  })
  await page.goto('/')
  const dialog = page.getByRole('dialog', { name: 'Поздравляем!' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByText('Poly Pioneer · № 011 из 100')).toBeVisible()
  await dialog.getByRole('button', { name: 'Здорово!' }).click()
  await expect(dialog).not.toBeVisible()
  expect(acknowledged).toBe(true)
  await page.reload()
  await expect(dialog).not.toBeVisible()
})

test('owned profile badge can be displayed and hidden after reload', async ({
  qa,
  page,
}) => {
  test.skip(process.env.QA_PIONEER !== 'true', 'Pioneer preview required')
  await qa.useSession()
  await qa.state({ pioneer: true })
  await page.setViewportSize({ width: 320, height: 900 })
  await page.goto('/profile')
  const trigger = page.getByRole('button', { name: 'Выбрать значок профиля' })
  const dialog = page.getByRole('dialog', { name: 'Выбрать значок профиля' })
  await expect(page.getByRole('button', { name: 'Показывать рядом с именем' })).toHaveCount(0)
  await trigger.click()
  await dialog.getByRole('button', { name: 'Poly Pioneer', exact: true }).click()
  expect((await qa.state()).pioneerDisplayed).toBe(false)
  await dialog.getByRole('button', { name: 'Применить' }).click()
  await expect(dialog).toBeHidden()
  await expect(trigger.locator('.pioneer-badge')).toBeVisible()
  await page.goto('/')
  await expect(page.getByRole('img', { name: 'Poly Pioneer № 001' })).toBeVisible()
  await page.goto('/more')
  await expect(page.getByRole('img', { name: 'Poly Pioneer № 001' })).toBeVisible()
  await page.goto('/profile')
  await page.reload()
  await expect(trigger.locator('.pioneer-badge')).toBeVisible()
  await trigger.click()
  await dialog.getByRole('button', { name: 'Скрыть значок' }).click()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  expect((await qa.state()).pioneerDisplayed).toBe(true)
  await expect(trigger).toBeFocused()
  await trigger.click()
  await dialog.getByRole('button', { name: 'Скрыть значок' }).click()
  await dialog.getByRole('button', { name: 'Применить' }).click()
  await expect(dialog).toBeHidden()
  await expect(trigger.locator('.pioneer-badge')).toHaveCount(0)
  await page.goto('/')
  await expect(page.getByRole('img', { name: 'Poly Pioneer № 001' })).toHaveCount(0)
  await page.goto('/profile')
  await expect(trigger).toBeVisible()
})

test('invalid Pioneer award never blocks the app', async ({ qa, page }) => {
  test.skip(process.env.QA_PIONEER !== 'true', 'Pioneer preview required')
  await qa.useSession()
  await page.route('**/rest/v1/achievement_awards?*', (route) =>
    route.fulfill({
      json: route.request().url().includes('celebrated_at')
        ? { serial: 101 }
        : [],
    }),
  )
  const response = page.waitForResponse(
    (response) =>
      response.url().includes('achievement_awards') &&
      response.url().includes('celebrated_at'),
  )
  await page.goto('/assistant')
  await response
  await expect(
    page.locator('[aria-labelledby="pioneer-congratulations-title"]'),
  ).not.toBeVisible()
  const draft = page.locator('#assistant-message')
  await draft.click()
  await draft.fill('QA draft')
  await expect(draft).toHaveValue('QA draft')
})


test('header language picker preserves route and persists language at 320px', async ({
  qa,
  page,
}) => {
  await qa.useSession()
  await page.addInitScript(() => {
    if (!localStorage.getItem('poly-assistant:language'))
      localStorage.setItem('poly-assistant:language', 'ru')
  })
  await page.setViewportSize({ width: 320, height: 900 })
  await page.goto('/assistant')
  const header = page.locator('header.app-header')
  await expect(
    header.getByRole('button', { name: 'RU', exact: true }),
  ).toBeVisible()
  await expect(
    header.getByRole('button', { name: 'RU', exact: true }),
  ).toHaveAccessibleDescription('Язык: Русский')
  await scanAccessibility(page)
  await header.getByRole('button', { name: 'RU', exact: true }).click()
  await header.getByRole('button', { name: 'English' }).click()
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect(page).toHaveURL(/\/assistant$/)
  await expect(
    header.getByRole('button', { name: 'EN', exact: true }),
  ).toBeVisible()
  await expect(
    header.getByRole('button', { name: 'EN', exact: true }),
  ).toHaveAccessibleDescription('Language: English')
  await scanAccessibility(page)
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320)
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await header.getByRole('button', { name: 'EN', exact: true }).click()
  await header.getByRole('button', { name: 'Русский' }).click()
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru')
})


test('international hub uses only the header language picker and creates tasks only after save', async ({ qa, page }) => {
  await qa.useSession()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 320, height: 900 })
  await page.goto('/more/international')
  const main = page.getByRole('main')
  await expect(main.getByRole('heading', { name: 'Помощь иностранным студентам' })).toBeVisible()
  await expect(main.getByRole('button', { name: 'Русский', exact: true })).toHaveCount(0)
  await expect(main.getByRole('button', { name: 'English', exact: true })).toHaveCount(0)
  await expect(main.getByRole('link', { name: 'Назад', exact: true })).toHaveCount(0)
  await expect(page.locator('header.app-header').getByRole('button', { name: 'Назад', exact: true })).toHaveCount(1)
  const create = main.getByRole('link', { name: 'Создать задачу · Миграционный учёт' })
  await expect(create).toBeVisible()
  const writes = (await qa.state()).taskWrites
  await create.click()
  await expect(page).toHaveURL(/\/tasks\?template=registration$/)
  const title = page.getByLabel('Название', { exact: true })
  await expect(title).toHaveValue('Уточнить миграционный учёт в университете')
  expect((await qa.state()).taskWrites).toBe(writes)
  await page.getByRole('button', { name: 'Отмена', exact: true }).click()
  await expect(page).toHaveURL(/\/tasks$/)
  await page.reload()
  await expect(title).toHaveCount(0)
  expect((await qa.state()).taskWrites).toBe(writes)
  await page.goto('/more/international')
  const header = page.locator('header.app-header')
  await header.getByRole('button', { name: 'RU', exact: true }).click()
  await header.getByRole('button', { name: 'English', exact: true }).click()
  await expect(main.getByRole('heading', { name: 'International student support' })).toBeVisible()
  await scanAccessibility(page)
  await main.getByRole('link', { name: 'Create a task · Medical examination and insurance' }).click()
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('Check medical examination and insurance requirements')
  await page.getByRole('button', { name: 'Save task' }).click()
  await expect(page).toHaveURL(/\/tasks$/)
  await expect(page.getByText('Check medical examination and insurance requirements', { exact: true })).toBeVisible()
  const saved = await qa.state()
  expect(saved.taskWrites).toBe(writes + 1)
  expect(saved.tables.tasks?.find(row => row.title === 'Check medical examination and insurance requirements')).toMatchObject({ due_at: null })
  await page.goto('/settings#appearance')
  await expect(page.getByRole('main').getByRole('button', { name: 'English', exact: true })).toHaveCount(0)
  await expect(page.locator('header.app-header').getByRole('button', { name: 'EN', exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
})
