import { expect, test } from './fixtures'
import { existingChat } from './data'

test.use({ serviceWorkers: 'block' })

test('loads chat, Markdown and rare route code only when needed', async ({ page, qa }) => {
  const scripts = new Set<string>()
  page.on('request', (request) => {
    const file = new URL(request.url()).pathname
    const chunk = /^\/assets\/(assistant-view|markdown|admin|curator|international|auth-layout)-[\w-]{8}\.js$/.exec(file)?.[1]
    if (chunk) scripts.add(chunk)
  })

  await qa.useSession()
  await page.goto('/')
  await expect(page.getByRole('navigation', { name: 'Основная навигация' })).toBeVisible()
  expect([...scripts]).toEqual([])

  await page.goto('/assistant')
  await expect(page.getByText('Запросов на сегодня: 7')).toBeVisible()
  expect([...scripts]).toEqual(['assistant-view'])

  await page.goto('/assistant/' + existingChat)
  await expect(page.getByText('История первого аккаунта')).toBeVisible()
  await expect.poll(() => scripts.has('markdown')).toBe(true)

  await page.goto('/international')
  await expect.poll(() => scripts.has('international')).toBe(true)
  expect(scripts.has('auth-layout')).toBe(false)
  expect(scripts.has('admin')).toBe(false)
  expect(scripts.has('curator')).toBe(false)
})

test('a direct login link loads the auth layout and signs in', async ({ qa, page }) => {
  const layout = page.waitForResponse(/\/assets\/auth-layout-[\w-]{8}\.js$/)
  await qa.signIn()
  expect((await layout).ok()).toBe(true)
})
