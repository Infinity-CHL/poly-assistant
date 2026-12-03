import AxeBuilder from '@axe-core/playwright'
import { expect, type Page } from '@playwright/test'

export async function scanAccessibility(page: Page, scope?: string) {
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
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
