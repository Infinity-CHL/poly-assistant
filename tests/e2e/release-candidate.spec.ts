import { test, expect } from './fixtures'

test('manual PWA install remains available after browser dismissal and reload', async ({ page, qa }) => {
  await qa.state()
  await page.goto('/login')
  const offer = page.getByRole('region', { name: 'Поли на главном экране' })
  await offer.getByRole('button', { name: 'Продолжить в браузере' }).click()
  await expect(offer.getByRole('button', { name: 'Продолжить в браузере' })).toHaveCount(0)
  await page.reload()
  await expect(offer.getByRole('button', { name: 'Установить', exact: true })).toBeVisible()
  await expect(offer.getByRole('button', { name: 'Продолжить в браузере' })).toHaveCount(0)
})

test('public titles follow route and language after leaving sign in', async ({ page, qa }) => {
  await qa.state()
  await page.goto('/login')
  await expect(page).toHaveTitle('Вход · Поли')
  await page.getByRole('button', { name: /Язык:/ }).click()
  await page.getByRole('button', { name: 'English', exact: true }).click()
  await expect(page).toHaveTitle('Sign in · Поли')
  await page.goto('/welcome')
  await expect(page).toHaveTitle('About Poly · Поли')
  await page.goto('/international')
  await expect(page).toHaveTitle('International student support · Поли')
})

test('knowledge base keeps its URL and localizes the controls', async ({ page, qa }) => {
  await qa.useSession()
  await page.goto('/documents')
  await expect(page).toHaveTitle('База знаний · Поли')
  await page.getByRole('button', { name: 'RU', exact: true }).click()
  await page.getByRole('button', { name: 'English', exact: true }).click()
  await expect(page).toHaveTitle('Knowledge base · Поли')
  await expect(page.getByRole('searchbox', { name: 'Search', exact: true })).toBeVisible()
  await expect(page.getByRole('combobox', { name: 'Category' })).toBeVisible()
  await expect(page).toHaveURL(/\/documents$/)
})
