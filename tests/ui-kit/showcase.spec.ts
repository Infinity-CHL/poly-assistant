import { mkdir } from 'node:fs/promises'
import { test, expect } from '@playwright/test'

for (const theme of ['light', 'dark']) {
  test(
    'showcase reflows, keeps controls usable and supports ' + theme,
    async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.addInitScript(
        (value) => localStorage.setItem('poly-assistant:theme', value),
        theme,
      )
      await page.goto('/')
      await expect(
        page.getByRole('heading', { name: 'Компоненты Поли' }),
      ).toBeVisible()
      await expect(page.locator('html')).toHaveAttribute('data-motion', 'off')
      await expect(page.getByRole('button', { name: 'Недоступно' })).toHaveCSS(
        'background-image',
        'none',
      )
      await expect(
        page.getByRole('button', { name: 'Сохраняем' }),
      ).toHaveAttribute('aria-busy', 'true')
      if (process.env.UPDATE_UI_KIT_SCREENSHOTS === '1') {
        await page.setViewportSize({ width: 1100, height: 980 })
        await page.evaluate(() => document.fonts.ready.then(() => undefined))
        const directory = 'docs/screenshots/ui-kit'
        await mkdir(directory, { recursive: true })
        await page.screenshot({
          path: directory + '/' + theme + '.png',
          fullPage: true,
          animations: 'disabled',
        })
      }
      const wave = page.locator('[data-voice-wave]').first()
      await expect(wave).toBeVisible()
      await expect(wave).toHaveAttribute('aria-hidden', 'true')
      await expect(wave.locator('span').first()).toHaveCSS('animation-name', 'none')
      const navigation = page.getByRole('navigation', { name: 'Основная навигация' })
      for (const name of ['Поли', 'Главная', 'Пары', 'Задачи', 'Ещё']) {
        const tab = navigation.getByRole('link', { name, exact: true })
        await tab.press('Enter')
        await expect(tab).toHaveAttribute('aria-current', 'page')
        await expect(navigation.locator('[aria-current]')).toHaveCount(1)
      }
      const primary = page.getByRole('button', { name: 'Основное', exact: true })
    await expect(primary).toHaveCSS('background-image', /linear-gradient/)
    await primary.hover()
    await expect(primary).toHaveCSS('background-image', 'none')
    await page.mouse.down()
    await expect(primary).toHaveCSS('background-color', 'rgb(73, 54, 165)')
    await page.mouse.up()
    await page.getByRole('switch', { name: 'Повышенный контраст' }).click()
      await expect(page.locator('html')).toHaveAttribute(
        'data-contrast',
        'high',
      )
      for (const width of [320, 390, 768, 1024, 1440]) {
        await page.setViewportSize({ width, height: 900 })
        for (const scale of [100, 125, 150, 175, 200]) {
          await page
            .getByRole('radio', { name: scale + '%', exact: true })
            .press('Space')
          expect(
            await page.evaluate(() => document.documentElement.scrollWidth),
            theme + ' ' + width + ' px, ' + scale + '%',
          ).toBeLessThanOrEqual(width)
        }
      }
      const group = page.getByRole('button', { name: /Учебная группа/ })
      await group.press('Enter')
      const search = page.getByRole('combobox', {
        name: 'Поиск учебной группы',
      })
      await expect(search).toBeFocused()
      await search.fill('243')
      await search.press('ArrowDown')
      await search.press('Enter')
      await expect(group).toContainText('243-322')
      await expect(group).toBeFocused()
      const calendar = page.getByRole('button', { name: /^Выбрать дату/ })
      await calendar.press('Enter')
      const activeDay = page.getByRole('grid').locator('button[tabindex="0"]')
      await expect(activeDay).toBeFocused()
      await activeDay.press('ArrowRight')
      await expect(activeDay).toHaveAttribute('aria-label', /5 декабря/)
      await page.keyboard.press('Escape')
      await expect(calendar).toBeFocused()
      const open = page.getByRole('button', { name: 'Открыть панель' })
      await open.press('Space')
      await expect(
        page.getByRole('dialog', { name: 'Адаптивная панель' }),
      ).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(open).toBeFocused()
    },
  )
}
