import { mkdir } from 'node:fs/promises'
import { test, expect } from './fixtures'
import { scanAccessibility } from './axe'

test('language follows the device, survives reload and switching keeps the sign-up form intact', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'languages', { value: ['en-AU', 'ru-RU'] })
  })
  await page.setViewportSize({ width: 320, height: 900 })
  await page.goto('/register')
  await expect(
    page.getByRole('heading', { name: 'Registration' }),
  ).toBeVisible()
  await page.getByLabel('Name', { exact: true }).fill('Amélie O’Neill')
  await page.getByRole('button', { name: 'Русский' }).click()
  await expect(page.getByRole('heading', { name: 'Регистрация' })).toBeVisible()
  await expect(page.getByLabel('Имя', { exact: true })).toHaveValue(
    'Amélie O’Neill',
  )
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru')
  await page.getByRole('button', { name: 'English' }).click()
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

test('Pioneer collection renders in both themes and reduced motion disables animation', async ({
  qa,
  page,
}) => {
  test.skip(
    process.env.QA_PIONEER !== 'true',
    'The test build must enable the Pioneer preview',
  )
  await qa.useSession()
  await page.route('**/rest/v1/achievement_awards?*', (route) =>
    route.fulfill({
      json: [
        {
          edition_id: 'poly-pioneer-2026',
          serial: 1,
          awarded_at: new Date().toISOString(),
        },
      ],
    }),
  )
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
