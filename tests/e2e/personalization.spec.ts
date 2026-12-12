import { expect, test } from './fixtures'
import { firstGroupSubgroups, firstId, lesson, secondId } from './data'

test.use({ serviceWorkers: 'block' })

test('subgroup selection survives reload and filters tagged lessons on Classes and Home', async ({ qa, page }) => {
  await qa.useSession()
  await page.setViewportSize({ width: 320, height: 820 })
  await page.clock.setFixedTime(new Date('2026-11-30T06:30:00Z'))
  await page.route('**/rest/v1/schedule_calendar?**', (route) => {
    const url = new URL(route.request().url())
    return route.fulfill({ json: url.searchParams.has('in_session') ? [] : [
      lesson('Общая пара', '2026-11-30T06:00:00Z', '2026-11-30T07:30:00Z', 1),
      { ...lesson('Практика (п/г 1)', '2026-11-30T10:00:00Z', '2026-11-30T11:00:00Z', 2), audience: 'unknown' },
      { ...lesson('Лабораторная (п/г 2)', '2026-11-30T10:00:00Z', '2026-11-30T11:00:00Z', 3), audience: 'unknown' },
    ] })
  })
  await page.goto('/profile')
  const field = page.getByRole('combobox', { name: 'Подгруппа' })
  const save = page.getByRole('button', { name: 'Сохранить профиль' })
  await expect(field).toHaveValue('')
  await field.selectOption({ label: 'Первая подгруппа' })
  await save.click()
  await expect(page.getByText('Профиль сохранён.')).toBeVisible()
  await page.reload()
  await expect(field).toHaveValue(firstGroupSubgroups[0])
  await page.goto('/schedule?date=2026-11-30')
  await expect(page.getByText('Общая пара', { exact: true })).toBeVisible()
  await expect(page.getByText('Практика (п/г 1)', { exact: true })).toBeVisible()
  await expect(page.getByText('Лабораторная (п/г 2)', { exact: true })).toHaveCount(0)
  await page.goto('/profile')
  await field.selectOption({ label: 'Вторая подгруппа' })
  await save.click()
  await expect(page.getByText('Профиль сохранён.')).toBeVisible()
  const { tables } = await qa.state()
  expect(tables.profiles?.find(({ id }) => id === firstId)?.subgroup_id).toBe(firstGroupSubgroups[1])
  expect(tables.profiles?.find(({ id }) => id === secondId)?.subgroup_id).toBeNull()
  await page.clock.setFixedTime(new Date('2026-11-30T09:00:00Z'))
  await page.goto('/')
  await expect(page.getByText('Подгруппа 2', { exact: true })).toBeVisible()
  await expect(page.getByText('Лабораторная (п/г 2)', { exact: true })).toBeVisible()
  await expect(page.getByText('Практика (п/г 1)', { exact: true })).toHaveCount(0)
})

test('registration describes the password policy before submit in both languages', async ({ page }) => {
  await page.goto('/register')
  await expect(page.getByLabel('Пароль', { exact: true })).toHaveAccessibleDescription(/не менее 15 символов/i)
  await page.evaluate(() => localStorage.setItem('poly-assistant:language', 'en'))
  await page.reload()
  await expect(page.getByLabel('Password', { exact: true })).toHaveAccessibleDescription(/at least 15 characters/i)
  await page.goto('/international/insurance')
  await expect(page.locator('a[href="https://mospolytech.ru/studencheskaya-zhizn/medical-help/medicinskaya-slujba/"]')).toBeVisible()
})

test('campus route link has a verified destination in both browser and standalone display', async ({ qa, page }) => {
  await qa.useSession()
  for (const standalone of [false, true]) {
    if (standalone) await page.addInitScript(() => {
      const original = window.matchMedia.bind(window)
      window.matchMedia = (query) => query === '(display-mode: standalone)'
        ? original('(min-width: 1px)') : original(query)
    })
    await page.goto('/navigation?campus=pk')
    const route = page.getByRole('link', { name: 'Построить маршрут' })
    const destination = new URL((await route.getAttribute('href')) ?? '')
    expect(destination.origin).toBe('https://yandex.ru')
    expect(destination.searchParams.get('rtext')).toBe('~55.819732,37.663565')
    expect(destination.searchParams.get('rtt')).toBe('mt')
  }
})
