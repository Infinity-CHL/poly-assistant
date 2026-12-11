import { test, expect } from './fixtures'
import { existingChat } from './data'
import { scanAccessibility } from './axe'

test('student pages switch to English and preserve original university and user content', async ({ qa, page }) => {
  await qa.useSession()
  await page.setViewportSize({ width: 390, height: 900 })
  await page.goto('/profile')
  const header = page.locator('header.app-header')
  await page.getByRole('button', { name: 'Редактировать аватар' }).click()
  await expect(page.getByRole('dialog', { name: 'Аватар' })).toBeVisible()
  await page.getByRole('dialog').getByRole('button', { name: 'Закрыть', exact: true }).click()
  await header.getByRole('button', { name: 'RU', exact: true }).click()
  await header.getByRole('button', { name: 'English', exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await page.getByRole('button', { name: 'Edit avatar' }).click()
  const avatar = page.getByRole('dialog', { name: 'Avatar' })
  await expect(avatar.getByLabel('Choose a photo')).toBeAttached()
  await avatar.getByLabel('Choose a photo').setInputFiles({
    name: 'invalid.png', mimeType: 'image/png', buffer: Buffer.from('not an image'),
  })
  await expect(avatar.getByText('Only JPEG, PNG and WebP are supported.')).toBeVisible()
  await avatar.getByRole('button', { name: 'Close', exact: true }).click()

  await page.goto('/settings#privacy')
  await expect(page.getByText(/Supabase stores your account/)).toBeVisible()
  await page.goto('/settings#feedback')
  await expect(page.getByRole('link', { name: 'Report a bug' })).toHaveAttribute('href', /^mailto:/)

  await page.goto('/schedule?date=2026-11-30')
  await expect(page.getByText('Системное моделирование', { exact: true })).toBeVisible()
  await expect(page.getByText('Lecture', { exact: true }).first()).toBeVisible()
  await page.goto('/tasks')
  await expect(page.getByText('Личная задача Альфы', { exact: true })).toBeVisible()
  await page.goto('/notifications')
  await expect(page.getByText('Проверка уведомлений', { exact: true })).toBeVisible()
  await page.goto('/navigation')
  await expect(page.getByRole('searchbox', { name: 'Building, address or room' })).toBeVisible()
  await page.goto('/documents')
  await expect(page.getByText(/University materials may be in Russian/)).toBeVisible()
  await page.goto('/more/international/documents')
  await expect(page.getByRole('heading', { name: 'Visa and documents' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'What to prepare' })).toBeVisible()
})

test('English chat labels code, tables and Russian source dates', async ({ qa, page }) => {
  await qa.useSession()
  await page.addInitScript(() => localStorage.setItem('poly-assistant:language', 'en'))
  await page.route('**/api/assistant/chat', async (route) => {
    const input = route.request().postDataJSON()
    expect(input.language).toBe('en')
    const events = [
      { type: 'start', chatId: existingChat, answerId: '12345678-1234-4234-8234-123456789abc' },
      { type: 'delta', text: '\x60\x60\x60js\nconsole.log(1)\n\x60\x60\x60\n\n| A | B |\n| - | - |\n| 1 | 2 |' },
      { type: 'end', status: 'completed', metadata: {
        blocks: [{ type: 'document', title: 'Справка об обучении' }],
        sources: [{ title: 'Официальный источник', url: 'https://mospolytech.ru/', verifiedOn: '2026-12-11' }],
        context: {},
      } },
    ]
    await route.fulfill({ contentType: 'text/event-stream', body: events.map((e) => 'data: ' + JSON.stringify(e) + '\n\n').join('') })
  })
  await page.goto('/assistant/' + existingChat)
  await page.getByRole('textbox').last().fill('Show a sample')
  await page.getByRole('button', { name: 'Send message', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Copy code' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Table' })).toBeVisible()
  await expect(page.getByText('Справка об обучении', { exact: true })).toBeVisible()
  await expect(page.getByText('Source materials may be in Russian.')).toBeVisible()
  await expect(page.locator('time[datetime="2026-12-11"]')).toHaveText('11 Dec 2026')
  await scanAccessibility(page)
})
