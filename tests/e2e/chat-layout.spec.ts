import { mkdir } from 'node:fs/promises'
import { test, expect } from './fixtures'
import { existingChat, initialTables } from './data'
import type { Page } from '@playwright/test'

const answer = [
  '## Как спланировать учебную неделю',
  'Сверь расписание и начни с **ближайших дедлайнов**.',
  '1. Выдели время на лабораторную.\n2. Оставь место для повторения.',
  '> Проверяй время занятий в расписании группы.',
  '| День | Задача |\n| --- | --- |\n| Понедельник | Подготовка к лабораторной |',
  '```text\n' + '0123456789'.repeat(12) + '\n```',
  '[Официальный сайт](https://mospolytech.ru/)',
].join('\n\n')

async function fillTranscript(page: Page) {
  const messages = initialTables().chat_messages!.filter(
    (row) => row.chat_id === existingChat,
  )
  await page.route('**/rest/v1/chat_messages?**', (route) =>
    route.fulfill({
      json: messages.map((row) => ({ ...row, content: answer })),
    }),
  )
}

for (const theme of ['light', 'dark']) {
  test(
    'chat typography and scroll containers in ' + theme,
    async ({ qa, page }) => {
      await qa.useSession()
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.addInitScript(
        ({ mode, capture }) => {
          localStorage.setItem('poly-assistant:theme', mode)
          if (!capture)
            localStorage.setItem(
              'poly-assistant:preferences',
              JSON.stringify({ textScale: 200, highContrast: true }),
            )
        },
        { mode: theme, capture: Boolean(process.env.CHAT_CAPTURE) },
      )
      await fillTranscript(page)
      const capture = process.env.CHAT_CAPTURE
      await page.setViewportSize({ width: capture ? 390 : 320, height: 900 })
      await page.goto('/assistant/' + existingChat)
      await expect(
        page.getByRole('heading', { name: 'Как спланировать учебную неделю' }),
      ).toBeVisible()
      await expect(
        page.getByRole('link', { name: 'Официальный сайт' }),
      ).toHaveAttribute('href', 'https://mospolytech.ru/')
      const composer = page.getByRole('textbox', { name: 'Сообщение Поли' })
      await expect(composer).toBeVisible()
      const transcript = page.getByRole('region', { name: 'Сообщения' })

      if (capture === 'before' || capture === 'after') {
        const dir = 'docs/screenshots/chat-2.0/' + capture
        await mkdir(dir, { recursive: true })
        await transcript.evaluate((area) => {
          area.scrollTop = 0
        })
        await page.screenshot({
          path: dir + '/' + theme + '.png',
          animations: 'disabled',
        })
        return
      }

      await expect(page.locator('html')).toHaveAttribute(
        'data-contrast',
        'high',
      )
      for (const width of [320, 390, 768, 1440]) {
        await page.setViewportSize({ width, height: 820 })
        await expect
          .poll(() =>
            page.evaluate(
              () => document.documentElement.scrollWidth - innerWidth,
            ),
          )
          .toBeLessThanOrEqual(1)
        await expect(composer).toBeInViewport()
        await expect
          .poll(() =>
            transcript.evaluate((area) => area.scrollWidth - area.clientWidth),
          )
          .toBeLessThanOrEqual(1)
      }
    },
  )
}

test('stream preserves the reader position until they jump to the latest message', async ({
  qa,
  page,
}) => {
  await qa.useSession()
  await qa.state({ ai: 'hold' })
  await fillTranscript(page)
  await page.setViewportSize({ width: 390, height: 560 })
  await page.goto('/assistant/' + existingChat)
  await expect(
    page.getByRole('heading', { name: 'Как спланировать учебную неделю' }),
  ).toBeVisible()
  const transcript = page.getByRole('region', { name: 'Сообщения' })
  const latest = page.getByRole('button', { name: 'К последнему сообщению' })
  await transcript.evaluate((area) => {
    area.scrollTop = 0
  })
  await expect(latest).toBeVisible()
  await page
    .getByRole('textbox', { name: 'Сообщение Поли' })
    .fill('QA новый вопрос')
  await page.getByRole('button', { name: 'Отправить сообщение' }).click()
  await expect(
    transcript.getByText('Первая часть.', { exact: false }),
  ).toBeAttached()
  await expect
    .poll(() => transcript.evaluate((area) => area.scrollTop))
    .toBeLessThan(8)
  await latest.click()
  await expect(
    transcript.getByText('Первая часть.', { exact: false }),
  ).toBeInViewport()
  await expect(latest).toBeHidden()
  await page.getByRole('button', { name: 'Остановить генерацию' }).click()
  await expect(
    page.getByRole('button', { name: 'Отправить сообщение' }),
  ).toBeVisible()
})
