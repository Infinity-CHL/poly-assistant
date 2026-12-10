import { test, expect } from './fixtures'

for (const width of [320, 360, 390, 430, 768, 1024, 1440]) {
  for (const theme of ['light', 'dark'] as const) {
    test(
      'layouts at ' + width + ' px in ' + theme,
      async ({ page, context, qa }) => {
        await page.setViewportSize({ width, height: 830 })
        await context.addInitScript(
          (value) => localStorage.setItem('poly-assistant:theme', value),
          theme,
        )
        await qa.useSession()
        for (const [path, content] of [
          ['/', /Спроси Поли|Студент Альфа/],
          ['/schedule', /Режим расписания|Официальное расписание/],
          ['/tasks', 'Мои задачи'],
          ['/profile', 'Личные данные'],
          ['/assistant', 'О чём поговорим?'],
          ['/documents', /Документы и справки|Поиск/],
          ['/navigation', 'Учебные корпуса'],
          ['/notifications', 'Проверка уведомлений'],
          ['/settings', /История обновлений/],
        ] as const) {
          await page.goto(path)
          await expect(
            page.getByText(content).filter({ visible: true }).first(),
          ).toBeVisible()
          await expect(page.locator('html')).toHaveAttribute(
            'data-theme',
            theme,
          )
          const dimensions = await page.evaluate(() => ({
            actual: document.documentElement.scrollWidth,
            viewport: document.documentElement.clientWidth,
          }))
          expect(dimensions.actual, path).toBeLessThanOrEqual(
            dimensions.viewport,
          )
          if (path === '/assistant') {
            const field = page.getByRole('textbox', { name: 'Сообщение Поли' })
            await field.fill('Проверка доступности поля')
            const button = page.getByRole('button', {
              name: 'Отправить сообщение',
            })
            await expect(button).toBeEnabled()
            await expect(button).toBeInViewport()
            const blocked = await button.evaluate((element) => {
              const rect = element.getBoundingClientRect()
              const hit = document.elementFromPoint(
                rect.x + rect.width / 2,
                rect.y + rect.height / 2,
              )
              return !element.contains(hit)
            })
            expect(blocked).toBe(false)
          }
        }
      },
    )
  }
}

test('keyboard, focus return, accessible labels and reduced motion baseline', async ({
  page,
  qa,
}) => {
  await qa.useSession()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/profile')
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'off')
  const triggers = page.getByRole('button', { name: /Учебная группа/ })
  await triggers.focus()
  await expect(triggers).toBeFocused()
  await page.keyboard.press('Enter')
  const search = page.getByRole('combobox', { name: 'Поиск учебной группы' })
  await expect(search).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(search).toBeHidden()
  await expect(triggers).toBeFocused()
  const unlabeled = await page
    .locator('main button')
    .evaluateAll(
      (nodes) =>
        nodes.filter(
          (button) =>
            (button as HTMLElement).offsetWidth &&
            !button.textContent?.trim() &&
            !button.getAttribute('aria-label') &&
            !button.getAttribute('aria-labelledby'),
        ).length,
    )
  expect(unlabeled).toBe(0)
})
