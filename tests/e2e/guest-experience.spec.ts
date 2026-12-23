import { expect, test } from '@playwright/test'
import { addCalendarDays, isoWeekday } from '../../src/shared/lib/moscow-date'
import { moscowDay } from '../../src/shared/lib/student-date'

// Run against a Vite instance pointed at an isolated, guest-enabled Supabase.
// The normal E2E mock does not expose anonymous sign-in.
const guestOrigin = process.env.QA_GUEST_ORIGIN
test.skip(!guestOrigin, 'Requires the isolated guest stack')
test('guest enters the shared workspace, resumes after reload and can leave for registration', async ({ page }) => {
  const origin = new URL(guestOrigin!)
  expect(['localhost', '127.0.0.1']).toContain(origin.hostname)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addInitScript(() => localStorage.setItem('poly-assistant:language', 'ru'))
  await page.goto(new URL('/demo', origin).href)
  await expect(page).toHaveURL(origin.href)
  await expect(page.getByRole('navigation').filter({ hasText: 'Главная' }).first()).toBeVisible()

  await page.goto(new URL('/tasks', origin).href)
  await expect(page.getByText('Подготовить отчёт по лабораторной', { exact: true })).toBeVisible()
  await page.reload()
  await expect(page.getByText('Подготовить отчёт по лабораторной', { exact: true })).toHaveCount(1)

  const today = moscowDay(new Date())
  const teachingDay = isoWeekday(today) === 7 ? addCalendarDays(today, 1) : today
  await page.goto(new URL('/schedule?date=' + teachingDay, origin).href)
  await expect(page.getByRole('main')).toBeVisible()
  await expect(page.getByText('Основы программирования', { exact: true }).first()).toBeVisible()
  await page.goto(new URL('/schedule/semester', origin).href)
  await expect(page.getByRole('heading', { name: 'Семестр', exact: true }).first()).toBeVisible()

  await page.goto(new URL('/admin', origin).href)
  await expect(page).toHaveURL(new URL('/more', origin).href)
  await page.goto(new URL('/settings#notifications', origin).href)
  await expect(page.getByText(/push-уведомления/i)).toHaveCount(0)

  await page.goto(new URL('/profile', origin).href)
  await expect(page.getByText('Гостевой режим', { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Гость', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Редактировать аватар' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Зарегистрироваться' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Зарегистрироваться' }).click()
  await expect(page).toHaveURL(new URL('/register', origin).href)
})

test('guest expiry clears local auth, keeps the end screen on reload and starts a distinct demo', async ({ page }) => {
  const origin = new URL(guestOrigin!)
  expect(['localhost', '127.0.0.1']).toContain(origin.hostname)
  await page.addInitScript(() => localStorage.setItem('poly-assistant:language', 'ru'))
  function guestId() {
    return page.evaluate(() => {
      const key = Object.keys(localStorage).find((item) => item.startsWith('poly-assistant:guest:http'))
      return key ? JSON.parse(localStorage.getItem(key)!).user?.id : null
    })
  }
  await page.goto(new URL('/demo', origin).href)
  await expect(page).toHaveURL(origin.href)
  await expect(page.getByRole('navigation').filter({ hasText: 'Главная' }).first()).toBeVisible()
  const expiredOwner = await guestId()
  expect(expiredOwner).toBeTruthy()

  await page.clock.setFixedTime(new Date(Date.now() + 25 * 60 * 60_000))
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect(page).toHaveURL(new URL('/demo?ended=1', origin).href)
  await expect(page.getByRole('alert')).toHaveText('Гостевой доступ завершён.')
  expect(await guestId()).toBeNull()

  await page.clock.setFixedTime(new Date())
  await page.reload()
  await expect(page.getByRole('link', { name: 'Зарегистрироваться' })).toHaveAttribute('href', '/register')
  expect(await guestId()).toBeNull()
  await page.getByRole('link', { name: 'Начать новую демосессию' }).click()
  await expect(page).toHaveURL(origin.href)
  const newOwner = await guestId()
  expect(newOwner).toBeTruthy()
  expect(newOwner).not.toBe(expiredOwner)
})

test('guest resumes through /demo in a mobile English dark workspace', async ({ page }) => {
  const origin = new URL(guestOrigin!)
  expect(['localhost', '127.0.0.1']).toContain(origin.hostname)
  await page.setViewportSize({ width: 320, height: 720 })
  await page.addInitScript(() => {
    localStorage.setItem('poly-assistant:language', 'en')
    localStorage.setItem('poly-assistant:theme', 'dark')
  })
  let signups = 0
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/auth/v1/signup') signups++
  })

  await page.goto(new URL('/demo', origin).href)
  await expect(page).toHaveURL(origin.href)
  await page.goto(new URL('/profile', origin).href)
  await expect(page.getByText('Guest mode', { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Guest', exact: true })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  await page.evaluate(() => sessionStorage.removeItem('poly-assistant:guest-mode'))

  await page.goto(new URL('/demo', origin).href)
  await expect(page).toHaveURL(origin.href)
  await page.goto(new URL('/profile', origin).href)
  await expect(page.getByText('Guest mode', { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Guest', exact: true })).toBeVisible()
  expect(signups).toBe(1)
})
