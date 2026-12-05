import { mkdir } from 'node:fs/promises'
import { test, expect } from './fixtures'

for (const theme of ['light', 'dark']) {
  test(
    'edited task proposal persists after confirmation in ' + theme,
    async ({ qa, page }, info) => {
      await page.addInitScript(
        (mode) => localStorage.setItem('poly-assistant:theme', mode),
        theme,
      )
      await page.setViewportSize({ width: 390, height: 900 })
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await qa.useSession()
      await qa.state({
        action: {
          id: 'a1111111-1111-4111-8111-111111111111',
          kind: 'create_task',
          editable: true,
          state: 'awaiting_confirmation',
          expiresAt: new Date(Date.now() + 3600000).toISOString(),
          before: null,
          after: {
            title: 'Черновой отчёт',
            dueAt: null,
            status: 'pending',
            priority: 'normal',
          },
        },
      })
      await page.goto('/assistant')
      await page
        .getByRole('textbox', { name: 'Сообщение Поли' })
        .fill('Сделай задачу Отчёт')
      await page.getByRole('button', { name: 'Отправить сообщение' }).click()
      const card = page.getByRole('region', { name: 'Создать задачу' })
      await card.getByRole('button', { name: 'Изменить параметры' }).click()
      await card
        .getByRole('textbox', { name: 'Название' })
        .fill('Отчёт по сетям')
      await expect(card).not.toContainText('Действие выполнено')
      if (
        process.env.TASK_CAPTURE === 'true' &&
        info.project.name === 'chromium'
      ) {
        await mkdir('docs/screenshots/task-assistant-2', { recursive: true })
        await page.screenshot({
          path: 'docs/screenshots/task-assistant-2/' + theme + '.png',
          animations: 'disabled',
        })
      }
      await card.getByRole('button', { name: 'Подтвердить изменения' }).click()
      await expect(card).toContainText('Действие выполнено')
      await expect(card).toContainText('Отчёт по сетям')
      await page.reload()
      await expect(card).toContainText('Отчёт по сетям')
      expect((await qa.state()).decisions).toBe(1)
    },
  )
}
