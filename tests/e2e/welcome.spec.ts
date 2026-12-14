import { mkdir } from 'node:fs/promises'
import { test, expect } from './fixtures'

test('direct landing anchors survive reload; International Hub stays on the public landing only', async ({ qa, page }) => {
  await qa.state()
  await page.setViewportSize({ width: 390, height: 844 })
  for (const [hash, id] of [['FAQ', 'questions'], ['Installation', 'install'], ['Features', 'features']]) {
    await page.goto('/welcome#' + hash)
    await expect(page.locator('#' + id + '-heading')).toBeInViewport()
    await page.reload()
    await expect(page.locator('#' + id + '-heading')).toBeInViewport()
  }
  await page.goto('/login')
  await expect(page.getByRole('link', { name: 'Помощь иностранным студентам' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^(RU|EN)$/ })).toHaveCount(0)
  await page.goto('/welcome')
  await page.getByRole('link', { name: 'Помощь иностранным студентам' }).click()
  await page.getByRole('link', { name: 'Страхование' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Страхование', exact: true })).toBeFocused()
  await page.getByRole('link', { name: 'Назад', exact: true }).click()
  await expect(page).toHaveURL(/\/international$/)
  await page.goBack()
  await expect(page).not.toHaveURL(/\/international\/insurance$/)
})

for (const theme of ['light', 'dark']) {
  test(
    'public landing, account routes and mobile accessibility in ' + theme,
    async ({ qa, page }, info) => {
      await qa.state()
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.addInitScript(
        (theme) => localStorage.setItem('poly-assistant:theme', theme),
        theme,
      )
      await page.setViewportSize({ width: 390, height: 900 })
      await page.goto('/welcome')
      const heading = page.getByRole('heading', { level: 1 })
      await expect(heading).toContainText(
        'помощник студента Московского Политеха',
      )
      await expect(page.locator('meta[property="og:title"]')).toHaveAttribute(
        'content',
        'Poly Assistant',
      )
      await expect(
        page.getByRole('link', { name: 'Создать аккаунт' }),
      ).toHaveAttribute('href', '/register')
      await expect(
        page.getByRole('link', { name: 'Войти', exact: true }),
      ).toHaveAttribute('href', '/login')

      if (
        process.env.WELCOME_CAPTURE === 'true' &&
        info.project.name === 'chromium'
      ) {
        const dir = 'docs/screenshots/welcome'
        await mkdir(dir, { recursive: true })
        await page.screenshot({
          path: dir + '/' + theme + '-mobile.png',
          animations: 'disabled',
        })
        await page.setViewportSize({ width: 1440, height: 900 })
        await page.screenshot({
          path: dir + '/' + theme + '-desktop.png',
          animations: 'disabled',
        })
      }

      await page
        .getByRole('button', {
          name:
            theme === 'light'
              ? 'Включить тёмную тему'
              : 'Включить светлую тему',
        })
        .click()
      await expect(page.locator('html')).toHaveAttribute(
        'data-theme',
        theme === 'light' ? 'dark' : 'light',
      )
      await page.getByRole('link', { name: 'Вопросы' }).click()
      await expect(page).toHaveURL(/#questions$/)
      await page
        .getByText('Можно пользоваться без интернета?', { exact: true })
        .click()
      await expect(page.getByText(/доступна оболочка приложения/)).toBeVisible()

      await page.evaluate(() => {
        localStorage.setItem(
          'poly-assistant:preferences',
          JSON.stringify({ textScale: 200, highContrast: true }),
        )
      })
      await page.reload()
      await expect(page.locator('html')).toHaveAttribute(
        'data-contrast',
        'high',
      )
      await expect(heading).toBeVisible()
      await page.evaluate(() => document.fonts.ready.then(() => undefined))
      for (const width of [320, 390, 768, 1440]) {
        await page.setViewportSize({ width, height: 900 })
        await expect
          .poll(
            () =>
              page.evaluate(() => {
                const root = document.documentElement
                return root.scrollWidth - root.clientWidth
              }),
            { message: 'Overflow at ' + width },
          )
          .toBeLessThanOrEqual(1)
      }
      await page.getByRole('link', { name: 'Войти', exact: true }).click()
      await expect(page).toHaveURL(/\/login$/)
      await expect(page.getByRole('link', { name: 'О приложении Поли', exact: true })).toHaveCount(0)
      await page.goBack()
      await expect(heading).toContainText('Помощник', { ignoreCase: true })
    },
  )
}
