import type { Page } from '@playwright/test'
import { scanAccessibility } from './axe'
import { test, expect } from './fixtures'
import { currentVersion, emailFor, nextVersion, password } from './data'

async function waitForControl(page: Page) {
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined))
  if (!(await page.evaluate(() => Boolean(navigator.serviceWorker.controller))))
    await page.reload()
  await expect
    .poll(() =>
      page.evaluate(() => Boolean(navigator.serviceWorker.controller)),
    )
    .toBe(true)
}

async function waitForUpdate(page: Page) {
  await page.evaluate(async () =>
    (await navigator.serviceWorker.getRegistration())?.update(),
  )
  await expect
    .poll(() =>
      page.evaluate(async () =>
        Boolean((await navigator.serviceWorker.getRegistration())?.waiting),
      ),
    )
    .toBe(true)
}

test('manifest, security headers, real Service Worker, offline shell and private API excluded', async ({
  page,
  qa,
  context,
}) => {
  await qa.useSession()
  const response = await page.goto('/tasks')
  expect(response?.headers()['x-content-type-options']).toBe('nosniff')
  expect(response?.headers()['x-frame-options']).toBe('DENY')
  expect(response?.headers()['content-security-policy-report-only']).toContain(
    "worker-src 'self'",
  )
  const manifest = await context.request
    .get('/manifest.webmanifest')
    .then((result) => result.json())
  expect(manifest).toMatchObject({
    name: 'Poly Assistant',
    short_name: 'Поли',
    display: 'standalone',
    scope: '/',
    start_url: '/',
  })
  await expect(
    page.locator('meta[name=mobile-web-app-capable]'),
  ).toHaveAttribute('content', 'yes')
  await expect(
    page.locator('meta[name=apple-mobile-web-app-capable]'),
  ).toHaveAttribute('content', 'yes')
  expect(manifest.icons.map((icon: { sizes: string }) => icon.sizes)).toEqual(
    expect.arrayContaining(['192x192', '512x512']),
  )
  await expect(page.getByText('Личная задача Альфы')).toBeVisible()
  await waitForControl(page)
  const cachePaths = await page.evaluate(async () => {
    const entries = await Promise.all(
      (await caches.keys()).map(async (key) =>
        (await (await caches.open(key)).keys()).map(
          (q) => new URL(q.url).pathname,
        ),
      ),
    )
    return entries.flat()
  })
  expect(cachePaths).toContain('/index.html')
  expect(
    cachePaths.every((path) =>
      /^\/(?:index\.html$|manifest\.webmanifest$|assets\/|icons\/)/.test(path),
    ),
  ).toBe(true)
  await page.evaluate(() =>
    localStorage.setItem(
      'poly-assistant:preferences',
      JSON.stringify({ textScale: 125, highContrast: true }),
    ),
  )
  await context.setOffline(true)
  const offline = await page.goto('/schedule')
  expect(offline?.status()).toBe(200)
  await expect(page.locator('html')).toHaveCSS('font-size', '20px')
  await expect(page.locator('html')).toHaveAttribute('data-contrast', 'high')
  await expect(page.locator('#root')).not.toBeEmpty()
  expect(
    await page.evaluate(() =>
      fetch('/rest/v1/tasks').then(
        () => true,
        () => false,
      ),
    ),
  ).toBe(false)
  await context.setOffline(false)
  await page.goto('/tasks')
  await expect(page.getByText('Личная задача Альфы')).toBeVisible()
})

test('real worker update waits for the draft and active generation before reloading', async ({
  page,
  qa,
}) => {
  await qa.useSession()
  await page.goto('/assistant')
  await waitForControl(page)
  await qa.state({ release: true, ai: 'hold' })
  await page.reload()
  await waitForUpdate(page)
  const update = page.getByRole('button', { name: 'Обновить приложение' })
  const draft = page.getByRole('textbox', { name: 'Сообщение Поли' })
  await expect(update).toBeEnabled()
  await expect(
    page
      .locator('[aria-live=polite]')
      .filter({ hasText: 'Доступно обновление приложения' }),
  ).toHaveCount(1)
  await expect(
    page.locator('[aria-labelledby="pioneer-congratulations-title"]'),
  ).not.toBeVisible()
  await scanAccessibility(page)
  await draft.fill('Сохранить текущий черновик')
  await expect(draft).toHaveValue('Сохранить текущий черновик')
  await expect(update).toBeDisabled()
  await page.getByRole('button', { name: 'Отправить сообщение' }).click()
  await expect(page.getByText('Первая часть.', { exact: false })).toBeVisible()
  await expect(update).toBeDisabled()
  await page.getByRole('button', { name: 'Остановить генерацию' }).click()
  await expect(update).toBeEnabled()
  const nextLoad = page.waitForEvent('framenavigated', {
    predicate: (frame) => frame === page.mainFrame(),
  })
  await update.click()
  await nextLoad
  await expect(
    page.getByRole('textbox', { name: 'Сообщение Поли' }),
  ).toBeVisible()
  await expect
    .poll(() =>
      page.evaluate(
        async () =>
          (await navigator.serviceWorker.getRegistration())?.waiting === null,
      ),
    )
    .toBe(true)
})

test('waiting worker never reloads a partially typed OTP challenge', async ({
  page,
  qa,
}) => {
  await page.goto('/login')
  await waitForControl(page)
  await qa.state({ release: true })
  await page.goto('/register')
  await page.getByLabel('Фамилия', { exact: true }).fill('Соколов')
  await page.getByLabel('Имя', { exact: true }).fill('Александр')
  await page.getByLabel('Email', { exact: true }).fill(emailFor('new'))
  await page.getByLabel('Пароль', { exact: true }).fill(password)
  await page.getByLabel('Подтверди пароль').fill(password)
  await page.getByRole('button', { name: 'Зарегистрироваться' }).click()
  const code = page.getByLabel('Код из письма')
  await code.fill('12')
  await waitForUpdate(page)
  await expect(
    page.getByRole('button', { name: 'Обновить приложение' }),
  ).toBeDisabled()
  await expect(code).toHaveValue('12')
  await scanAccessibility(page)
})

test('one click upgrades a controlled page from build A to build B', async ({ page, qa }) => {
  test.skip(process.env.QA_TWO_BUILDS !== 'true', 'The fixture needs two real builds')
  await qa.useSession()
  await page.goto('/settings#about')
  await waitForControl(page)
  const before = page.getByText(/Запущенная сборка · /)
  await expect(before).toContainText('Запущенная сборка · ' + currentVersion)
  await qa.state({ release: true, holdWorker: true })
  await page.reload()
  const update = page.getByRole('button', { name: 'Обновить приложение' })
  await expect(update).toBeEnabled()
  await expect(before).toContainText('Запущенная сборка · ' + currentVersion)
  expect(await page.evaluate(async () => Boolean((await navigator.serviceWorker.getRegistration())?.waiting))).toBe(false)
  let reloads = 0
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) reloads++
  })
  await update.click()
  await expect(before).toContainText(nextVersion, { timeout: 28_000 })
  expect(reloads).toBe(1)
})
