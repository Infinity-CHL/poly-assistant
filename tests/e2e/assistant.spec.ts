import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { scanAccessibility } from './axe'
import { emailFor, existingChat, firstId, friendChat, password, sessionFor } from './data'
import type {
  TaskAction,
  TaskActionKind,
  TaskActionValues,
} from '../../src/shared/lib/task-action'

const chatInput = (page: Page) =>
  page.getByRole('textbox', { name: 'Сообщение Поли' })
const send = (page: Page) =>
  page.getByRole('button', { name: 'Отправить сообщение' })
async function say(page: Page, text: string) {
  await chatInput(page).fill(text)
  await send(page).click()
}

test('assistant aliases preserve a new conversation and sync deletion to another tab', async ({ context, page, qa }) => {
  await qa.useSession()
  await page.goto('/ASSISTANT/')
  await expect(page).toHaveTitle('Ассистент · Поли')
  await say(page, 'QA восстановление истории')
  await expect(page).toHaveURL(/\/assistant\/[a-f0-9-]{36}$/)
  await expect(page.getByText('Учебный mock-ответ.', { exact: false })).toBeVisible()
  const url = page.url()
  const other = await context.newPage()
  await other.goto(url)
  await expect(other.getByText('Учебный mock-ответ.', { exact: false })).toBeVisible()
  await page.reload()
  await expect(page.getByText('Учебный mock-ответ.', { exact: false })).toBeVisible()
  const history = page.getByRole('button', { name: 'Диалоги', exact: true })
  await expect(history).toBeVisible()
  if ((await history.getAttribute('aria-expanded')) === 'false') await history.click()
  await page.getByRole('listitem').filter({ hasText: 'QA восстановление истории' })
    .getByRole('button', { name: 'Удалить диалог' }).click()
  await page.locator('dialog.chat-history-action[open]').getByRole('button', { name: 'Удалить диалог' }).click()
  await expect(other.getByText('Диалог не найден.')).toBeVisible()
  await expect(other.getByText('Учебный mock-ответ.', { exact: false })).toHaveCount(0)
})

test('assistant renders safe MathML, preserves code and fits a narrow viewport', async ({ page, qa }) => {
  await qa.useSession()
  await page.setViewportSize({ width: 320, height: 844 })
  await page.goto('/assistant')
  await say(page, 'QA формулы')
  await expect(page.locator('math msup')).toHaveCount(1)
  await expect(page.locator('math[display=block] mfrac')).toHaveCount(1)
  await expect(page.locator('math[display=block] msqrt')).toHaveCount(1)
  await expect(page.locator('pre code')).toContainText('$x^3$')
  await expect(page.getByText(/Некорректная/)).toBeVisible()
  await expect(page.locator('a[href*="example.invalid"]')).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
})

test('direct chat survives reauthentication and stays unavailable to another account', async ({ page, qa }) => {
  const path = '/ASSISTANT/' + existingChat + '/'
  await page.goto(path)
  await expect(page).toHaveURL(/\/login\?next=/)
  await page.getByLabel('Email', { exact: true }).fill(emailFor('first'))
  await page.getByLabel('Пароль', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Войти', exact: true }).click()
  await expect(page).toHaveURL(new RegExp('/assistant/' + existingChat + '$'))
  await expect(page.getByText('История первого аккаунта')).toBeVisible()

  async function signOut() {
    await page.goto('/settings#account')
    await page.getByRole('button', { name: 'Выйти из аккаунта', exact: true }).click()
    await page.getByRole('dialog', { name: 'Выйти из аккаунта?' })
      .getByRole('button', { name: 'Выйти' }).click()
    await expect(page).toHaveURL(/\/login/)
  }

  await signOut()
  await qa.signIn('second')
  await page.goto(path)
  await expect(page.getByText('Диалог не найден.')).toBeVisible()
  await expect(page.getByText('История первого аккаунта')).toHaveCount(0)
  await signOut()
  await qa.signIn()
  await page.goto(path)
  await expect(page.getByText('История первого аккаунта')).toBeVisible()
})

test('schedule card preserves its requested date after history reload', async ({ page, qa }) => {
  await qa.useSession()
  await page.clock.setFixedTime(new Date('2026-12-10T10:00:00Z'))
  await page.goto('/assistant')
  await say(page, 'QA расписание на 30 ноября')
  const link = page.getByRole('link', { name: 'Открыть раздел «Пары»' })
  await expect(link).toHaveAttribute('href', '/schedule?date=2026-11-30')
  await page.reload()
  await expect(link).toHaveAttribute('href', '/schedule?date=2026-11-30')
  await link.click()
  await expect(page).toHaveURL(/\/schedule\?date=2026-11-30$/)
  await expect(page.getByRole('main').getByText('Системное моделирование')).toBeVisible()
})

test('invalid chat is local and a valid foreign chat is unavailable', async ({
  page,
  qa,
}) => {
  await qa.useSession()
  await page.goto('/assistant/invalid-id')
  await expect(page.getByText('Некорректная ссылка на диалог')).toBeVisible()
  expect((await qa.state()).historyReads).toBe(0)
  await page.goto('/assistant/' + friendChat)
  await expect(page.getByText('Диалог не найден.')).toBeVisible()
  await expect(page.getByText('История второго аккаунта')).toHaveCount(0)
  await expect(chatInput(page)).toBeDisabled()
})

test('starts a dialog, streams an observable partial answer, persists history and switches dialogs', async ({
  page,
  qa,
}) => {
  await qa.useSession()
  await qa.state({ ai: 'hold' })
  await page.goto('/assistant')
  await expect(page.getByText('Запросов на сегодня: 7')).toBeVisible()
  await say(page, 'QA новый диалог')
  await expect(page).toHaveURL(/\/assistant\/[a-f0-9-]{36}$/)
  const created = new URL(page.url()).pathname
  await expect(page.getByText('Первая часть.', { exact: false })).toBeVisible()
  await expect(
    page.getByRole('status').filter({ hasText: 'Поли формирует ответ.' }),
  ).toHaveCount(1)
  await expect(
    page.getByRole('status').filter({ hasText: 'Первая часть.' }),
  ).toHaveCount(0)
  await expect(
    page.getByText('Учебный mock-ответ.', { exact: false }),
  ).toHaveCount(0)
  await page.getByRole('button', { name: 'Остановить генерацию' }).click()
  await expect(send(page)).toBeVisible()
  await page.reload()
  await expect(page.getByText('Первая часть.', { exact: false })).toBeVisible()
  const savedChat = page.getByRole('button', { name: 'Диалог Альфы', exact: true })
  if (!(await savedChat.isVisible())) {
    await page.getByRole('button', { name: 'Диалоги', exact: true }).click()
  }
  await savedChat.click()
  await expect(page).toHaveURL(new RegExp(existingChat + '$'))
  await expect(page.getByText('История первого аккаунта')).toBeVisible()
  await page.goto(created)
  await expect(page.getByText('Первая часть.', { exact: false })).toBeVisible()
})

test('keeps unsent drafts in their own dialogs', async ({
  page,
  qa,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await qa.useSession()
  await page.goto('/assistant')
  await chatInput(page).fill('Черновик нового диалога')

  const existing = page.getByRole('button', {
    name: 'Диалог Альфы',
    exact: true,
  })
  await existing.click()
  await expect(page.getByText('История первого аккаунта')).toBeVisible()
  await expect(chatInput(page)).toHaveValue('')
  await chatInput(page).fill('Уточнение для этого диалога')

  await page.getByRole('button', { name: 'Новый чат' }).click()
  await expect(chatInput(page)).toHaveValue('Черновик нового диалога')
  await existing.click()
  await expect(chatInput(page)).toHaveValue('Уточнение для этого диалога')
  expect((await qa.state()).assistantCalls).toBe(0)

  await page.reload()
  await expect(page.getByText('История первого аккаунта')).toBeVisible()
  await expect(chatInput(page)).toHaveValue('')
})

test('long draft has a bound and network retry does not regenerate automatically', async ({
  page,
  qa,
}) => {
  await qa.useSession()
  await qa.state({ ai: 'network' })
  await page.goto('/assistant')
  await chatInput(page).fill('Я'.repeat(4100))
  expect((await chatInput(page).inputValue()).length).toBeLessThanOrEqual(4000)
  await say(page, 'Проверка сетевой ошибки')
  const retry = page.getByRole('button', {
    name: 'Повторить запрос',
    exact: true,
  })
  await expect(retry).toBeVisible()
  expect((await qa.state()).assistantCalls).toBe(1)
  await retry.click()
  await expect(
    page.getByText('Учебный mock-ответ.', { exact: false }),
  ).toBeVisible()
  await expect(
    page.getByRole('status').filter({ hasText: 'Ответ Поли готов.' }),
  ).toHaveCount(1)
  expect((await qa.state()).assistantCalls).toBe(2)
})

test('server and generation errors remain understandable', async ({
  page,
  qa,
}) => {
  await qa.useSession()
  await qa.state({ ai: 'down' })
  await page.goto('/assistant')
  await say(page, 'Первый сбой QA')
  await expect(
    page.getByText(/Поли временно не может ответить/).first(),
  ).toBeVisible()
  await qa.state({ ai: 'generation-error' })
  await say(page, 'Второй сбой QA')
  await expect.poll(async () => (await qa.state()).assistantCalls).toBe(2)
  await expect(
    page.getByText(/Поли временно не может ответить/).first(),
  ).toBeVisible()
  await expect(send(page)).toBeVisible()
})

test('voice mock inserts recognized text without sending a chat request', async ({
  page,
  context,
  qa,
}) => {
  await qa.useSession()
  await context.addInitScript(() => {
    class MockRecognition {
      onstart: (() => void) | null = null
      onend: (() => void) | null = null
      onresult: ((event: object) => void) | null = null
      static count = 0
      start() {
        const number = ++MockRecognition.count
        this.onstart?.()
        setTimeout(() => {
          this.onresult?.({
            resultIndex: 0,
            results: [
              { isFinal: true, 0: { transcript: number === 1 ? 'QA диктовка' : 'после паузы' }, length: 1 },
            ],
          })
          if (number === 1) this.onend?.()
        }, 20)
      }
      stop() {
        this.onend?.()
      }
      abort() {
        this.onend?.()
      }
    }
    Object.defineProperty(globalThis, 'SpeechRecognition', {
      value: MockRecognition,
      configurable: true,
    })
  })
  await page.goto('/assistant')
  await page.getByRole('button', { name: 'Голосовой ввод' }).click()
  await page.getByRole('button', { name: 'Начать диктовку' }).click()
  await expect(chatInput(page)).toHaveValue('QA диктовка после паузы')
  await expect(send(page)).toBeDisabled()
  await page.getByRole('button', { name: 'Остановить диктовку' }).click()
  await expect(send(page)).toBeEnabled()
  expect((await qa.state()).assistantCalls).toBe(0)
})

const taskValue: TaskActionValues = {
  title: 'Личная задача Альфы',
  dueAt: null,
  priority: 'normal',
  status: 'pending',
}
for (const [kind, label] of [
  ['create_task', 'Создать задачу'],
  ['update_task', 'Изменить задачу'],
  ['complete_task', 'Завершить задачу'],
  ['delete_task', 'Удалить задачу'],
] as const satisfies readonly [TaskActionKind, string][]) {
  test(
    'Action Calling validates owner and confirms ' + kind + ' once',
    async ({ page, qa, context }) => {
      await qa.useSession()
      const phase: TaskAction = {
        id: 'a1111111-1111-4111-8111-111111111111',
        kind,
        state: 'awaiting_confirmation',
        expiresAt: new Date(Date.now() + 3600_000).toISOString(),
        before: kind === 'create_task' ? null : taskValue,
        after:
          kind === 'delete_task'
            ? null
            : {
                ...taskValue,
                title:
                  kind === 'create_task' || kind === 'update_task'
                    ? 'QA новая задача'
                    : taskValue.title,
                status: kind === 'complete_task' ? 'completed' : 'pending',
              },
      }
      await qa.state({ action: phase })
      await page.goto('/assistant')
      await say(page, 'Синтетическое предложение ' + kind)
      const card = page.getByRole('region', { name: label })
      const confirm = card.getByRole('button', {
        name: kind === 'delete_task' ? 'Подтвердить удаление' : 'Подтвердить',
        exact: true,
      })
      await expect(confirm).toBeVisible()
      const { tables } = await qa.state()
      const chatId = new URL(page.url()).pathname.split('/').at(-1)
      const answerId = tables.chat_messages?.find(
        (row) => row.chat_id === chatId && row.role === 'assistant',
      )?.id
      const body = {
        chatId,
        answerId,
        actionId: phase.id,
        decision: kind === 'delete_task' ? 'confirm_delete' : 'confirm',
      }
      const denied = await context.request.post(
        '/api/assistant/actions/decide',
        {
          data: body,
          headers: {
            Authorization: 'Bearer ' + sessionFor('second').access_token,
          },
        },
      )
      expect(denied.status()).toBe(404)
      const invalid = await context.request.post(
        '/api/assistant/actions/decide',
        {
          data: { ...body, actionId: 'invalid' },
          headers: {
            Authorization: 'Bearer ' + sessionFor('first').access_token,
          },
        },
      )
      expect(invalid.status()).toBe(404)
      if (kind === 'create_task' || kind === 'delete_task')
        await scanAccessibility(page)
      await confirm.press('Enter')
      await expect(card.getByRole('status')).toContainText('Действие выполнено')
      await expect(card.getByRole('heading', { name: label })).toBeFocused()
      await context.request.post('/api/assistant/actions/decide', {
        data: body,
        headers: {
          Authorization: 'Bearer ' + sessionFor('first').access_token,
        },
      })
      const result = await qa.state()
      expect(result.decisions).toBe(1)
      const rows = result.tables.tasks?.filter(
        (row) => row.owner_id === firstId,
      )
      if (kind === 'delete_task') expect(rows).toEqual([])
      else
        expect(rows).toContainEqual(
          expect.objectContaining({
            title: phase.after?.title,
            status: phase.after?.status,
          }),
        )
    },
  )
}

test('cancelling Action Calling leaves the task list unchanged', async ({
  page,
  qa,
}) => {
  await qa.useSession()
  const phase: TaskAction = {
    id: 'a1111111-1111-4111-8111-111111111112',
    kind: 'create_task',
    state: 'awaiting_confirmation',
    expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    before: null,
    after: { ...taskValue, title: 'QA отмена' },
  }
  await qa.state({ action: phase })
  await page.goto('/assistant')
  await say(page, 'Синтетическое предложение для отмены')
  const card = page.getByRole('region', { name: 'Создать задачу' })
  await card.getByRole('button', { name: 'Отменить' }).click()
  await expect(card).toContainText('Действие отменено')
  expect((await qa.state()).decisions).toBe(0)
})

test('QA-006 sends from home once and preserves the submitted question on error', async ({ page, qa }) => {
  await qa.useSession()
  await qa.state({ ai: 'down' })
  const turns: unknown[] = []
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/assistant/chat')
      turns.push(request.postDataJSON())
  })
  await page.goto('/')
  const question = 'Проверка отправки с главной'
  await page.getByRole('textbox', { name: 'Вопрос Поли' }).fill(question)
  await page.getByRole('button', { name: 'Отправить вопрос Поли' }).click()
  await expect(page).toHaveURL(/\/assistant$/)
  await expect(chatInput(page)).toHaveValue(question)
  await expect.poll(async () => (await qa.state()).assistantCalls).toBe(1)
  await page.reload()
  await expect(chatInput(page)).toHaveValue(question)
  expect((await qa.state()).assistantCalls).toBe(1)

  await send(page).click()
  await expect(page.getByText('Учебный mock-ответ.', { exact: false })).toBeVisible()
  expect(turns).toHaveLength(2)
  expect(turns[1]).toEqual(turns[0])
  await page.reload()
  await expect(page.getByText('Учебный mock-ответ.', { exact: false })).toBeVisible()
  await expect(chatInput(page)).toHaveValue('')
  expect((await qa.state()).assistantCalls).toBe(2)
})
