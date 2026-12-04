import { mkdir, copyFile } from 'node:fs/promises'
import { test, expect } from './fixtures'

const capture = process.env.BOTTOM_NAV_CAPTURE
const tabs = [
  ['01-home', 'Главная'],
  ['02-schedule', 'Пары'],
  ['03-assistant', 'Поли'],
  ['04-tasks', 'Задачи'],
  ['05-more', 'Ещё'],
] as const

for (const theme of ['light', 'dark']) {
  test(
    'captures bottom navigation in ' + theme,
    async ({ qa, page, browser }) => {
      test.skip(
        capture !== 'before' && capture !== 'after',
        'Explicit documentation capture',
      )
      await qa.useSession()
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.addInitScript(
        (mode) => localStorage.setItem('poly-assistant:theme', mode),
        theme,
      )
      await page.setViewportSize({ width: 390, height: 844 })
      const dir = 'docs/screenshots/bottom-navigation/' + capture + '/' + theme
      await mkdir(dir, { recursive: true })
      await page.goto('/')
      const nav = page.getByRole('navigation', { name: 'Основная навигация' })
      for (const [file, label] of tabs) {
        const link = nav.getByRole('link', { name: label, exact: true })
        await link.click()
        await expect(link).toHaveAttribute('aria-current', 'page')
        await nav.screenshot({
          path: dir + '/' + file + '.png',
          animations: 'disabled',
        })
      }

      if (capture !== 'after' || theme !== 'light') return
      const context = await browser.newContext({
        storageState: await page.context().storageState(),
        baseURL: new URL(page.url()).origin,
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
        reducedMotion: 'no-preference',
        recordVideo: {
          dir: 'test-results/bottom-navigation-video',
          size: { width: 390, height: 844 },
        },
      })
      const scenario = await context.request.post('/__qa/scenario')
      expect(scenario.status()).toBe(201)
      const { id } = await scenario.json()
      await context.setExtraHTTPHeaders({ 'x-poly-qa': id })
      await context.route('**/*', (route) =>
        new URL(route.request().url()).origin === new URL(page.url()).origin
          ? route.continue()
          : route.abort(),
      )
      const recording = await context.newPage()
      try {
        await recording.goto('/')
        const navigation = recording.getByRole('navigation', {
          name: 'Основная навигация',
        })
        for (const [, label] of [...tabs.slice(1), tabs[0]]) {
          const link = navigation.getByRole('link', {
            name: label,
            exact: true,
          })
          await link.tap()
          await expect(link).toHaveAttribute('aria-current', 'page')
          // Leave time in the recording to see the transition and the resulting tab.
          await new Promise((resolve) => setTimeout(resolve, 650))
        }
      } finally {
        await context.close()
      }
      const video = await recording.video()?.path()
      if (!video) throw new Error('Navigation recording is missing')
      await copyFile(video, 'docs/screenshots/bottom-navigation/switching.webm')
    },
  )
}
