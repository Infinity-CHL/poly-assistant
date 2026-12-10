import AxeBuilder from '@axe-core/playwright'
import { expect, type Page } from '@playwright/test'

export async function scanAccessibility(page: Page, scope?: string) {
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  for (const route of await page.locator('[data-route-motion]').all()) {
    await expect(route).toHaveCSS('opacity', '1')
  }
  // Check the final visible dialog, not the intermediate opacity of its entrance.
  if (scope === 'dialog[open]')
    await expect(page.locator(scope)).toHaveCSS('opacity', '1')

  // Notices can start fading in independently of the route or dialog.
  for (const notice of await page.locator('.motion-notice:visible').all()) {
    await expect(notice).toHaveCSS('opacity', '1')
  }
  const axe = new AxeBuilder({ page }).withTags([
    'wcag2a',
    'wcag2aa',
    'wcag21a',
    'wcag21aa',
    'wcag22a',
    'wcag22aa',
  ])
  if (scope) axe.include(scope)
  const { violations } = await axe.analyze()
  expect(
    violations.map(({ id, nodes }) => ({
      id,
      nodes: nodes.map(({ target, failureSummary }) => ({
        target,
        failureSummary,
      })),
    })),
  ).toEqual([])
}
