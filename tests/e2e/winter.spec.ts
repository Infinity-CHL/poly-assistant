import { test, expect } from './fixtures'

test('winter appearance respects opt-out, reload and reduced motion', async ({
  qa,
  page,
}) => {
  await qa.useSession()
  await page.clock.setFixedTime(new Date('2026-12-01T12:00:00Z'))
  await page.goto('/')
  await expect(page.locator('[data-winter-hat]')).toBeVisible()
  await expect(page.locator('[data-winter-greeting]')).toBeVisible()
  await expect(page.locator('[data-winter-snow] span')).toHaveCount(8)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(page.locator('[data-winter-snow]')).toHaveCount(0)
  await expect(page.locator('[data-winter-hat]')).toBeVisible()
  await page.goto('/settings#appearance')
  const toggle = page.getByRole('switch', { name: 'Poly Winter' })
  await expect(toggle).toHaveAttribute('aria-checked', 'true')
  await toggle.click()
  await page.reload()
  await expect(toggle).toHaveAttribute('aria-checked', 'false')
  await page.goto('/')
  await expect(page.locator('[data-winter-hat]')).toHaveCount(0)
  await page.goto('/settings#appearance')
  await toggle.click()
  await page.clock.setFixedTime(new Date('2026-11-30T12:00:00Z'))
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.locator('[data-winter-hat]')).toHaveCount(0)
})
