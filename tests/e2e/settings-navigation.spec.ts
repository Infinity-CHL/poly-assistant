import { test, expect } from './fixtures'
import { scanAccessibility } from './axe'

test('settings preserve legacy links, values and keyboard back navigation', async ({
  qa,
  page,
}) => {
  await qa.useSession()
  await page.goto('/more')
  const main = page.getByRole('main')
  await expect(main.getByRole('link')).toHaveCount(8)
  await expect(
    main.getByRole('link', { name: 'Помощь иностранным студентам' }),
  ).toHaveAttribute('href', '/more/international')
  await main.getByRole('link', { name: 'Настройки' }).press('Enter')
  await main
    .getByRole('link', { name: /Специальные возможности/ })
    .press('Enter')
  await expect(
    main.getByRole('heading', { name: 'Специальные возможности' }),
  ).toBeFocused()
  await main.getByRole('radio', { name: '175%' }).press('Space')
  await page.getByRole('button', { name: 'Назад', exact: true }).press('Enter')
  await expect(main.getByRole('link', { name: /Текст 175%/ })).toBeVisible()
  await page.getByRole('button', { name: 'Назад', exact: true }).press('Enter')
  await expect(page).toHaveURL(/\/more$/)

  for (const [hash, heading] of [
    ['installation', 'Установка приложения'],
    ['privacy', 'Конфиденциальность'],
    ['feedback', 'Помощь и обратная связь'],
    ['about', 'О Поли'],
  ]) {
    await page.goto('/settings?direct=' + hash + '#' + hash)
    await expect(
      main.getByRole('heading', { name: heading, exact: true }),
    ).toBeFocused()
  }
  await expect(
    main.getByRole('link', { name: 'Репозиторий на GitHub' }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Назад', exact: true }).press('Enter')
  await expect(page).toHaveURL(/\/settings$/)
})

for (const theme of ['light', 'dark']) {
  test(
    'settings reflow from 320 to 1440 at 200% in ' + theme,
    async ({ qa, page }) => {
      test.setTimeout(75_000)
      await qa.useSession()
      await page.addInitScript((value) => {
        localStorage.setItem('poly-assistant:theme', value)
        localStorage.setItem(
          'poly-assistant:preferences',
          JSON.stringify({ textScale: 200, highContrast: true }),
        )
      }, theme)
      for (const width of [320, 375, 390, 430, 768, 1024, 1440]) {
        await page.setViewportSize({ width, height: 900 })
        for (const [url, title] of [
          ['/more', 'Университет'],
          ['/settings', 'Интерфейс'],
          ['/settings#accessibility', 'Специальные возможности'],
          ['/settings#speech', 'Голос и озвучивание'],
          ['/settings#account', 'Управление аккаунтом'],
        ]) {
          await page.goto(url!)
          const main = page.getByRole('main')
          await expect(
            main.getByRole('heading', { name: title, exact: true }),
          ).toBeVisible()
          const overflow = await main.evaluate((element) =>
            Math.max(
              element.scrollWidth - element.clientWidth,
              document.documentElement.scrollWidth -
                document.documentElement.clientWidth,
            ),
          )
          expect(overflow, url + ' at ' + width + ' px').toBeLessThanOrEqual(1)
        }
      }
      await scanAccessibility(page)
    },
  )
}
