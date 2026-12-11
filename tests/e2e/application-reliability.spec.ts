import { test, expect } from './fixtures'
import { groupId, secondGroupId } from './data'

test('QA-007 combines unread app releases and the exact personal inbox count', async ({
  page,
  qa,
}) => {
  await qa.useSession()
  await qa.state({ release: true, manyUnread: true })
  await page.goto('/')
  const summary = page.locator('header.app-header').getByRole('link', { name: /Уведомления/ })
  await expect(page.getByRole('link', { name: /Непрочитанные/ })).toHaveCount(0)
  await expect(summary).toHaveAccessibleName(/Уведомления \(106\)/)
  await page.getByRole('complementary', { name: 'Обновление приложения' })
    .getByRole('button', { name: 'Позже' }).click()
  await summary.click()
  await page
    .getByRole('list', { name: 'Обновления Поли' })
    .getByRole('button', { name: 'Прочитано' })
    .click()
  await page.goBack()
  await expect(summary).toHaveAccessibleName(/Уведомления \(105\)/)
  await summary.click()
  await page.getByRole('button', { name: 'Прочитать все' }).click()
  await page.goBack()
  await expect(summary).toHaveAccessibleName('Уведомления')
})

test('QA-008 uses the authorized schedule and lists both locations for an ambiguous room', async ({
  page,
  qa,
}) => {
  await qa.useSession()
  await page.route('**/rest/v1/schedule_calendar?**', async (route) => {
    const params = new URL(route.request().url()).searchParams
    expect(params.get('group_id')).toBe('eq.' + groupId)
    expect(params.get('group_id')).not.toBe('eq.' + secondGroupId)
    expect(params.get('status')).toBe('eq.scheduled')
    const rows =
      params.get('location_label') === 'ilike.%1317%'
        ? [
            { locations: [{ label: 'ПР1317', roomId: null }] },
            { locations: [{ label: 'А1317', roomId: null }] },
          ]
        : [{ location_label: 'А1717' }]
    await route.fulfill({ json: rows })
  })
  await page.goto('/navigation')
  const search = page.getByRole('searchbox', {
    name: 'Корпус, адрес или аудитория',
  })
  await search.fill('ПР1317')
  await expect(
    page.getByRole('heading', { name: 'Прянишникова' }),
  ).toBeVisible()
  await expect(page.getByText('ПР1317', { exact: true })).toBeVisible()
  await expect(
    page.getByRole('heading', { name: 'Большая Семёновская' }),
  ).toHaveCount(0)
  await search.fill('1317')
  await expect(
    page.getByRole('heading', { name: 'Прянишникова' }),
  ).toBeVisible()
  await expect(
    page.getByRole('heading', { name: 'Большая Семёновская' }),
  ).toBeVisible()
  await search.fill('ПР1717')
  await expect(page.getByRole('heading', { name: 'Прянишникова' })).toHaveCount(
    0,
  )
})

test('QA-009 finds one group with spaces, hyphens or compact notation', async ({
  page,
  qa,
}) => {
  await qa.useSession()
  await page.goto('/profile')
  await page.getByRole('button', { name: /Учебная группа.*261-322/ }).click()
  const dialog = page.getByRole('dialog')
  const search = dialog.getByRole('combobox', { name: 'Поиск учебной группы' })
  for (const value of ['261 322', '261-322', '261322', '261 – 322']) {
    await search.fill(value)
    await expect(dialog.getByRole('option')).toHaveCount(1)
    await expect(dialog.getByRole('option')).toHaveText('261-322')
  }
})

test('QA-010 restores Moscow date after reload and browser history navigation', async ({
  page,
  qa,
}) => {
  await qa.useSession()
  await page.clock.setFixedTime(new Date('2026-11-29T22:30:00Z'))
  await page.goto('/schedule?date=2026-11-30&from=qa')
  await page.getByRole('button', { name: 'Следующий день' }).click()
  await expect(page).toHaveURL(/date=2026-12-01&from=qa$/)
  await page.reload()
  await expect(
    page.getByRole('button', { name: /Вт 1 дек/, pressed: true }),
  ).toBeVisible()
  await page.goBack()
  await expect(page).toHaveURL(/date=2026-11-30&from=qa$/)
  await expect(page.getByText('Системное моделирование')).toBeVisible()
  await page.goForward()
  await expect(
    page.getByRole('button', { name: /Вт 1 дек/, pressed: true }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Сегодня', exact: true }).click()
  await expect(page).toHaveURL(/date=2026-11-30&from=qa$/)
})
