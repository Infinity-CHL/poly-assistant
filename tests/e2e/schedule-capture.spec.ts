import { mkdir } from 'node:fs/promises'
import { test, expect } from './fixtures'

for (const theme of ['light', 'dark']) {
  test('captures schedule modes in ' + theme, async ({ qa, page }) => {
    const stage = process.env.SCHEDULE_CAPTURE
    test.skip(
      stage !== 'before' && stage !== 'after',
      'Explicit documentation capture',
    )
    await qa.useSession()
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.addInitScript(
      (mode) => localStorage.setItem('poly-assistant:theme', mode),
      theme,
    )
    await page.clock.setFixedTime(new Date('2026-11-30T06:20:00Z'))
    await page.setViewportSize({ width: 390, height: 980 })
    await page.goto('/schedule?date=2026-11-30')
    const main = page.getByRole('main')
    const dir = 'docs/screenshots/schedule-2.0/' + stage + '/' + theme
    await mkdir(dir, { recursive: true })
    for (const [mode, file] of [
      ['День', 'day'],
      ['Неделя', 'week'],
      ['Экзамены', 'exams'],
    ]) {
      await main.getByRole('button', { name: mode!, exact: true }).click()
      await expect(
        main
          .getByRole('button', {
            name:
              file === 'exams' ? /Физика экзамен/ : /Системное моделирование/,
          })
          .first(),
      ).toBeVisible()
      await main.evaluate((node) => {
        if (document.activeElement instanceof HTMLElement)
          document.activeElement.blur()
        node.scrollTop = 0
      })
      await main
        .locator(':scope > div')
        .first()
        .screenshot({
          path: dir + '/' + file + '.png',
          animations: 'disabled',
        })
    }
  })
}
