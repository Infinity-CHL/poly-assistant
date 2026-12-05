import { test, expect } from './fixtures'
import { preferencesKey } from '../../src/shared/theme/preferences'

test.use({
  hasTouch: true,
  isMobile: true,
  viewport: { width: 390, height: 844 },
})

test('tap keeps destination focus without painting the whole content; keyboard restores the cue', async ({
  page,
  qa,
}) => {
  await qa.useSession()
  await page.goto('/assistant')
  const navigation = page.getByRole('navigation', {
    name: 'Основная навигация',
  })
  const schedule = navigation.getByRole('link', { name: 'Пары' })
  const tasks = navigation.getByRole('link', { name: 'Задачи' })
  const main = page.getByRole('main')
  await expect(
    page.getByRole('textbox', { name: 'Сообщение Поли' }),
  ).toBeVisible()

  await schedule.press('Enter')
  await expect(page).toHaveURL(/\/schedule/)
  await expect(main).toBeFocused()
  await expect(main).toHaveCSS('outline-style', 'none')
  expect(
    await main.evaluate((node) => getComputedStyle(node, '::before').content),
  ).not.toBe('none')

  await tasks.tap()
  await expect(page).toHaveURL(/\/tasks/)
  await expect(main).toBeFocused()
  await expect(main).toHaveCSS('outline-style', 'none')
  expect(
    await main.evaluate((node) => getComputedStyle(node, '::before').content),
  ).toBe('none')

  await schedule.press('Enter')
  await expect(page).toHaveURL(/\/schedule/)
  await expect(main).toBeFocused()
  await expect(main).toHaveCSS('outline-style', 'none')
  expect(
    await main.evaluate((node) => getComputedStyle(node, '::before').content),
  ).not.toBe('none')
})

test.describe('desktop pointer', () => {
  test.use({
    hasTouch: false,
    isMobile: false,
    viewport: { width: 1440, height: 900 },
  })
  test('the route surface never gets a full outline on desktop', async ({
    qa,
    page,
  }) => {
    await qa.useSession()
    await page.goto('/assistant')
    const schedule = page
      .getByRole('link', { name: 'Пары', exact: true })
      .filter({ visible: true })
    await schedule.click()
    await expect(page.getByRole('main')).toBeFocused()
    await expect(page.getByRole('main')).toHaveCSS('outline-style', 'none')
    await page.keyboard.press('Tab')
    await expect(page.locator(':focus-visible')).toBeVisible()
  })
})

test('composer touch keeps editing feedback and keyboard outlines stay inside the control', async ({
  page,
  qa,
}) => {
  await qa.useSession()
  await page.addInitScript((key) => {
    localStorage.setItem(key, JSON.stringify({ strongFocus: true }))
  }, preferencesKey)
  await page.goto('/assistant')
  const draft = page.getByRole('textbox', { name: 'Сообщение Поли' })
  const box = page.locator('.a11y-field')
  const normalBorder = await box.evaluate(
    (node) => getComputedStyle(node).borderTopColor,
  )

  await draft.tap()
  await expect(draft).toBeFocused()
  await expect(box).toHaveCSS('outline-style', 'none')
  await expect(box).not.toHaveCSS('border-top-color', normalBorder)
  await draft.press('A')
  await expect(box).toHaveCSS('outline-style', 'none')

  await page.keyboard.press('Tab')
  await page.keyboard.press('Shift+Tab')
  await expect(draft).toBeFocused()
  await expect(box).toHaveCSS('outline-width', '4px')
  await expect(box).toHaveCSS('outline-offset', '-4px')
  await expect(draft).toHaveCSS('outline-style', 'none')
})

test('keyboard focus fits the clipped scrollport of the history panel', async ({
  page,
  qa,
}) => {
  await qa.useSession()
  await page.goto('/assistant')
  await page.getByRole('button', { name: 'Диалоги' }).press('Enter')
  const history = page.getByRole('dialog', { name: 'История диалогов' })
  const list = history.getByRole('region', { name: 'Список диалогов' })
  await history.getByRole('searchbox').press('Tab')
  await expect(list).toBeFocused()
  await expect(list).toHaveCSS('outline-width', '2px')
  await expect(list).toHaveCSS('outline-offset', '-2px')
  const remove = list.getByRole('button', { name: 'Удалить диалог' })
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await expect(remove).toBeFocused()
  await expect(remove).toHaveCSS('outline-offset', '-2px')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Диалоги' })).toBeFocused()
})

test('theme radio draws the keyboard indicator on the visible proxy', async ({
  page,
  qa,
}) => {
  await qa.useSession()
  await page.setViewportSize({ width: 320, height: 760 })
  await page.goto('/settings#appearance')
  const radio = page.getByRole('radio', { name: 'Тёмная', exact: true })
  const tile = radio.locator('+ span')
  await tile.tap()
  await expect(radio).toBeChecked()
  await expect(tile).toHaveCSS('outline-style', 'none')
  await page.keyboard.press('Tab')
  await radio.focus()
  await expect(tile).toHaveCSS('outline-style', 'solid')
  await expect(tile).toHaveCSS('outline-offset', '-2px')
  await expect(radio).toHaveCSS('outline-style', 'none')
})
