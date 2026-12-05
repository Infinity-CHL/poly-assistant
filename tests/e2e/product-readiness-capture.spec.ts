import type { Page } from '@playwright/test'
import { mkdir } from 'node:fs/promises'
import { test, expect } from './fixtures'
import { existingChat, firstId } from './data'
import { preferencesKey } from '../../src/shared/theme/preferences'

const widths = [320, 375, 390, 430, 768, 1024, 1440]

test.use({ serviceWorkers: 'block' })

async function verifyWidths(
  page: Page,
  screen: string,
  values: readonly number[],
) {
  for (const width of values) {
    await page.setViewportSize({ width, height: 900 })
    await expect
      .poll(
        () =>
          page.evaluate(
            () =>
              document.documentElement.scrollWidth -
              document.documentElement.clientWidth,
          ),
        { message: screen + ' at ' + width },
      )
      .toBeLessThanOrEqual(1)
      .catch(async (error: unknown) => {
        const overflowing = await page.evaluate(() =>
          Array.from(document.querySelectorAll('body *'))
            .filter(
              (node) =>
                node.scrollWidth - node.clientWidth > 1 ||
                node.getBoundingClientRect().right >
                  document.documentElement.clientWidth + 1,
            )
            .slice(0, 14)
            .map((node) => [
              node.tagName,
              node.className,
              node.textContent?.trim().slice(0, 52),
              node.scrollWidth,
              node.clientWidth,
            ]),
        )
        throw new Error(JSON.stringify(overflowing), { cause: error })
      })
  }
}

for (const theme of ['light', 'dark']) {
  test('product readiness visual matrix in ' + theme, async ({ qa, page }) => {
    test.skip(
      process.env.PRODUCT_CAPTURE !== 'true',
      'Explicit documentation capture',
    )
    test.setTimeout(150_000)
    await qa.useSession()
    await qa.state({ lessonPeriods: true })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.clock.setFixedTime(new Date('2026-11-30T06:20:00Z'))
    await page.addInitScript(
      (mode) => localStorage.setItem('poly-assistant:theme', mode),
      theme,
    )
    const group = '33333333-3333-4333-8333-333333333333'
    await page.route('**/rest/v1/rpc/get_admin_dashboard', (route) =>
      route.fulfill({
        json: {
          users: 2,
          groups: 1,
          campuses: 8,
          documents: 33,
          hasMore: false,
          accounts: [
            {
              id: firstId,
              display_name: 'Тестовый студент',
              group_code: '261-322',
              role: 'student',
            },
          ],
        },
      }),
    )
    await page.route('**/rest/v1/rpc/get_admin_assignment_log', (route) =>
      route.fulfill({ json: [] }),
    )
    await page.route('**/rest/v1/rpc/get_curator_groups', (route) =>
      route.fulfill({ json: [{ id: group, code: '261-322' }] }),
    )
    await page.route('**/rest/v1/rpc/get_curator_group_day', (route) =>
      route.fulfill({
        json: {
          covered: true,
          rosterSize: 1,
          students: ['Тестовый студент'],
          lessons: [
            {
              id: firstId,
              subject_name: 'Учебное занятие',
              status: 'scheduled',
              lesson_type: 'Лекция',
              starts_at: '2026-11-30T06:00:00Z',
              ends_at: '2026-11-30T07:30:00Z',
            },
          ],
        },
      }),
    )
    const dir = 'docs/screenshots/product-readiness/' + theme
    await mkdir(dir, { recursive: true })
    const screens = [
      ['home', '/', 'Быстрый доступ'],
      ['schedule', '/schedule?date=2026-11-30', 'Системное моделирование'],
      ['chat', '/assistant/' + existingChat, 'История первого аккаунта'],
      ['admin', '/admin', 'Тестовый студент'],
      ['curator', '/curator', 'Учебное занятие'],
      ['landing', '/welcome', 'Поли — помощник студента Московского Политеха'],
      ['notifications', '/settings#notifications', 'Счётчик в шапке'],
      [
        'accessibility',
        '/settings#accessibility',
        'Сбросить настройки доступности',
      ],
      ['profile', '/profile', 'Личные данные'],
    ] as const
    for (const [file, url, label] of screens) {
      await page.setViewportSize({ width: 390, height: 900 })
      await page.goto(url)
      await expect(page.getByText(label, { exact: true }).first()).toBeVisible()
      await page.evaluate(() => document.fonts.ready.then(() => undefined))
      await page.screenshot({
        path: dir + '/' + file + '.png',
        animations: 'disabled',
      })
      if (file === 'home') {
        await page
          .locator('.app-mobile-nav')
          .screenshot({ path: dir + '/navigation.png', animations: 'disabled' })
      }
      if (file === 'chat') {
        await page.getByRole('button', { name: 'Диалоги', exact: true }).click()
        await expect(
          page.getByRole('button', { name: 'Диалог Альфы', exact: true }),
        ).toBeVisible()
        await page.screenshot({
          path: dir + '/history.png',
          animations: 'disabled',
        })
        await page.getByRole('button', { name: 'Закрыть историю' }).click()
      }
      await verifyWidths(page, file, widths)
      await page.evaluate(() => {
        document.documentElement.dataset.textScale = '200'
        document.documentElement.dataset.contrast = 'high'
      })
      await verifyWidths(page, file + ' at 200%', [320, 1440])
    }
    await page.evaluate((key) => {
      localStorage.removeItem('sb-127-auth-token')
      localStorage.setItem(
        key,
        JSON.stringify({ textScale: 200, highContrast: true }),
      )
    }, preferencesKey)
    await page.setViewportSize({ width: 390, height: 900 })
    await page.goto('/login')
    await expect(page.getByLabel('Email', { exact: true })).toBeVisible()
    await page.screenshot({ path: dir + '/login.png', animations: 'disabled' })
    await verifyWidths(page, 'login at 200%', widths)
  })
}
