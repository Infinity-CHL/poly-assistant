import { mkdir } from 'node:fs/promises'
import { test, expect } from './fixtures'

for (const theme of ['light', 'dark']) {
  test('captures settings screens in ' + theme, async ({ qa, page }) => {
    const stage = process.env.SETTINGS_CAPTURE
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
    await page.setViewportSize({ width: 430, height: 1900 })
    const dir = 'docs/screenshots/settings/' + stage
    await mkdir(dir, { recursive: true })
    const screens = [
      ['more', '/more', 'Документы и справки'],
      [
        'settings',
        '/settings',
        stage === 'before' ? 'Персонализация' : 'Интерфейс',
      ],
      [
        'accessibility',
        '/settings#accessibility',
        'Сбросить настройки доступности',
      ],
      ...(stage === 'after'
        ? [
            ['appearance', '/settings#appearance', 'Тема оформления'],
            [
              'assistant',
              '/settings#speech',
              'Автоматически озвучивать ответы',
            ],
            ['notifications', '/settings#notifications', 'Счётчик в шапке'],
            ['account', '/settings#account', 'Выйти из аккаунта'],
          ]
        : [
            ['appearance', '/settings', 'Тема оформления'],
            [
              'assistant',
              '/settings#accessibility',
              'Автоматически озвучивать ответы',
            ],
            ['notifications', '/settings', 'Счётчик в шапке'],
            ['account', '/profile', 'Личные данные'],
          ]),
    ]
    for (const [file, url, label] of screens) {
      await page.goto(url!)
      const main = page.getByRole('main')
      await expect(
        main.getByText(label!, { exact: true }).first(),
      ).toBeVisible()
      await main.evaluate((node) => {
        if (document.activeElement instanceof HTMLElement)
          document.activeElement.blur()
        node.scrollTop = 0
      })
      const content = main.locator(':scope > div').first()
      await content.screenshot({
        path: dir + '/' + file + '-' + theme + '.png',
        animations: 'disabled',
      })
    }
  })
}
