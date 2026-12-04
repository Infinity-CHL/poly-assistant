import { test, expect } from './fixtures'
import { scanAccessibility } from './axe'
import { preferencesKey } from '../../src/shared/theme/preferences'

const tabs = ['Главная', 'Пары', 'Поли', 'Задачи', 'Ещё']

for (const theme of ['light', 'dark']) {
  test(
    'navigation reflows in ' + theme + ' from 320 to 1440 at 100–200%',
    async ({ qa, page }) => {
      test.setTimeout(75_000)
      await qa.useSession()
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.addInitScript((mode) => {
        localStorage.setItem('poly-assistant:theme', mode)
      }, theme)
      const nav = page.locator('.app-mobile-nav')
      const main = page.getByRole('main')
      await page.goto('/more')

      for (const textScale of [100, 200]) {
        await page.evaluate(
          ({ key, textScale }) => {
            localStorage.setItem(
              key,
              JSON.stringify({ textScale, highContrast: true }),
            )
          },
          { key: preferencesKey, textScale },
        )
        await page.reload()
        await expect(page.locator('html')).toHaveAttribute(
          'data-text-scale',
          String(textScale),
        )
        for (const width of [320, 375, 390, 430, 768, 1024, 1440]) {
          await page.setViewportSize({ width, height: 844 })
          await expect(
            main.getByRole('heading', { name: 'Университет' }),
          ).toBeVisible()
          if (width >= 1024) {
            await expect(nav).toBeHidden()
            await expect(
              page.getByRole('navigation', { name: 'Основная навигация' }),
            ).toBeVisible()
            continue
          }
          await expect(nav).toBeVisible()
          await expect(nav.getByRole('link')).toHaveCount(tabs.length)
          for (const name of tabs) {
            const link = nav.getByRole('link', { name, exact: true })
            await expect(link).toHaveText(name)
            const geometry = await link.evaluate((node) => {
              const rect = node.getBoundingClientRect()
              const label = node.querySelector('.bottom-nav-label')!
              return {
                width: rect.width,
                height: rect.height,
                overflow: label.scrollWidth - label.clientWidth,
              }
            })
            expect(geometry.width).toBeGreaterThanOrEqual(44)
            expect(geometry.height).toBeGreaterThanOrEqual(44)
            expect(geometry.overflow).toBeLessThanOrEqual(1)
          }
          const layout = await nav.evaluate((node) => ({
            navTop: node.getBoundingClientRect().top,
            mainBottom: document.querySelector('main')!.getBoundingClientRect()
              .bottom,
            overflow:
              document.documentElement.scrollWidth -
              document.documentElement.clientWidth,
          }))
          expect(layout.navTop).toBeGreaterThanOrEqual(layout.mainBottom - 1)
          expect(layout.overflow).toBeLessThanOrEqual(1)
        }
      }
      await page.setViewportSize({ width: 320, height: 844 })
      await scanAccessibility(page, '.app-mobile-nav')
    },
  )
}

test.describe('mobile navigation', () => {
  test.use({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 844 },
  })

  test('shows one current tab, follows nested routes and preserves keyboard focus', async ({
    qa,
    page,
    browserName,
  }) => {
    await qa.useSession()
    await page.goto('/')
    const nav = page.getByRole('navigation', { name: 'Основная навигация' })
    for (const name of tabs) {
      const link = nav.getByRole('link', { name, exact: true })
      await link.tap()
      await expect(link).toHaveAttribute('aria-current', 'page')
      await expect(nav.locator('[aria-current]')).toHaveCount(1)
    }
    await page.getByRole('main').getByRole('link', { name: 'Настройки' }).tap()
    await page.getByRole('link', { name: /Специальные возможности/ }).tap()
    const more = nav.getByRole('link', { name: 'Ещё' })
    await expect(more).toHaveAttribute('aria-current', 'location')
    await expect(nav.locator('[aria-current]')).toHaveCount(1)
    await expect(page.getByRole('main')).toHaveCSS('outline-style', 'none')
    await page.goto('/assistant/55555555-5555-4555-8555-555555555555')
    await expect(nav.getByRole('link', { name: 'Поли' })).toHaveAttribute(
      'aria-current',
      'location',
    )
    const tasks = nav.getByRole('link', { name: 'Задачи' })
    await expect(tasks).toHaveJSProperty('tabIndex', 0)
    await nav.getByRole('link', { name: 'Поли' }).press('Tab')
    // WebKit can skip links by default unless full keyboard access is enabled.
    if (browserName === 'webkit') await tasks.focus()
    await expect(tasks).toBeFocused()
    await expect(tasks).toHaveCSS('outline-style', 'solid')
    await expect(tasks).toHaveCSS('outline-offset', '-2px')

    const indicator = tasks.locator('.bottom-nav-icon')
    const animates = () =>
      indicator.evaluate((element) =>
        getComputedStyle(element, '::before')
          .transitionDuration.split(',')
          .some((duration) => Number.parseFloat(duration) > 0),
      )
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await expect.poll(animates).toBe(true)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await expect.poll(animates).toBe(false)
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.evaluate((key) => {
      localStorage.setItem(key, JSON.stringify({ motion: false }))
    }, preferencesKey)
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'off')
    await expect.poll(animates).toBe(false)
  })

  test('reserves standalone safe area and leaves the composer visible above the keyboard', async ({
    qa,
    page,
  }) => {
    await qa.useSession()
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'standalone', { value: true })
    })
    await page.goto('/assistant')
    await page
      .locator('html')
      .evaluate((node) => node.style.setProperty('--bottom-inset', '34px'))
    const nav = page.getByRole('navigation', { name: 'Основная навигация' })
    await expect(nav).toHaveCSS('padding-bottom', '34px')
    const draft = page.getByRole('textbox', { name: 'Сообщение Поли' })
    await draft.tap()
    await page.evaluate(() => {
      const viewport = window.visualViewport!
      Object.defineProperty(viewport, 'height', {
        configurable: true,
        value: viewport.height - 280,
      })
      viewport.dispatchEvent(new Event('resize'))
    })
    await expect(nav).toBeHidden()
    await expect(draft).toBeVisible()
    const bottom = await draft.evaluate((node) => ({
      draft: node.getBoundingClientRect().bottom,
      visual: window.visualViewport!.height,
    }))
    expect(bottom.draft).toBeLessThanOrEqual(bottom.visual + 1)
    await page.evaluate(() => {
      Reflect.deleteProperty(window.visualViewport!, 'height')
      window.visualViewport!.dispatchEvent(new Event('resize'))
      ;(document.activeElement as HTMLElement)?.blur()
    })
    await expect(nav).toBeVisible()
    await expect(nav).toHaveCSS('padding-bottom', '34px')
  })
})
