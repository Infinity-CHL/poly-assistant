import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { firstId, secondId } from './data'

async function png(page: Page, color: string) {
  const base64 = await page.evaluate((fill) => {
    const c = document.createElement('canvas')
    c.width = 160
    c.height = 96
    const ctx = c.getContext('2d')!
    ctx.fillStyle = fill
    ctx.fillRect(0, 0, c.width, c.height)
    return c.toDataURL('image/png').split(',')[1]!
  }, color)
  return {
    name: 'qa-photo.png',
    mimeType: 'image/png',
    buffer: Buffer.from(base64, 'base64'),
  }
}

test('avatar upload, crop, failed replacement, isolation, replacement and deletion', async ({
  page,
  qa,
  context,
}) => {
  await qa.useSession()
  await page.goto('/profile')
  const edit = page.getByRole('button', { name: 'Редактировать аватар' })
  await edit.click()
  const modal = page.getByRole('dialog', { name: 'Аватар' })
  const input = modal.getByLabel('Фото с устройства')
  const save = modal.getByRole('button', { name: /Сохранить/ })
  await input.setInputFiles(await png(page, '#6140c6'))
  const crop = modal.getByRole('group', { name: /Обрезка фото/ })
  await crop.focus()
  await page.keyboard.press('ArrowRight')
  const range = modal.getByRole('slider', { name: 'Масштаб' })
  await range.focus()
  await page.keyboard.press('ArrowRight')
  await expect(range).not.toHaveValue('1')
  await save.click()
  await expect(modal).toBeHidden()
  const [original] = (await qa.state()).photos
  expect(original).toMatch(new RegExp('^' + firstId + '/'))
  await qa.state({ failedPhoto: true })
  await edit.click()
  await input.setInputFiles(await png(page, '#2460a3'))
  await save.click()
  await expect(modal.getByRole('alert')).toBeVisible()
  expect((await qa.state()).photos).toEqual([original])
  await save.click()
  await expect(modal).toBeHidden()
  const [replacement] = (await qa.state()).photos
  expect(replacement).not.toBe(original)
  const { sessionFor } = await import('./data')
  const denied = await context.request.get(
    '/storage/v1/object/authenticated/profile-avatars/' + replacement,
    {
      headers: { Authorization: 'Bearer ' + sessionFor('second').access_token },
    },
  )
  expect(denied.status()).toBe(403)
  await edit.click()
  await modal.getByRole('button', { name: 'Удалить аватар' }).click()
  await modal.getByRole('button', { name: /Удалить/, exact: true }).click()
  await expect(modal).toBeHidden()
  expect((await qa.state()).photos).toEqual([])
})

test('day, week, session, calendar, lesson details and free time', async ({
  page,
  qa,
}) => {
  await qa.useSession()
  await page.clock.setFixedTime(new Date('2026-11-30T06:30:00Z'))
  await page.goto('/schedule?date=2026-11-30')
  await expect(page.getByText('Системное моделирование')).toBeVisible()
  await expect(page.getByText('Прикладная статистика')).toBeVisible()
  await expect(page.getByText(/свободное окно|свободно|перерыв/i)).toBeVisible()
  await page.getByText('Системное моделирование').click()
  const details = page.getByRole('dialog')
  await expect(details.getByText('Тестовый преподаватель')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(details).toBeHidden()
  await page.getByRole('button', { name: 'Неделя', exact: true }).click()
  await expect(
    page.getByRole('button', { name: 'Следующая неделя' }),
  ).toBeVisible()
  await page.getByRole('button', { name: /Выбрать дату/ }).click()
  await expect(page.getByRole('grid', { name: 'Дни месяца' })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Экзамены', exact: true }).click()
  await expect(page.getByText('Физика экзамен')).toBeVisible()

  await qa.state({ uncertainLessonAudience: true })
  await page.goto('/schedule?date=2026-11-30')
  await expect(page.getByText('Системное моделирование')).toBeVisible()
  await expect(page.getByText('Прикладная статистика')).toBeVisible()
  await expect(page.getByText(/свободное окно|свободно|перерыв/i)).toHaveCount(0)
})

test('schedule shows empty day separately from source failure', async ({
  page,
  qa,
}) => {
  await qa.useSession()
  await page.goto('/schedule?date=2026-12-01')
  await expect(page.getByText('На этот период занятий нет')).toBeVisible()
  await qa.state({ failedSchedule: true })
  await page.reload()
  await expect(page.getByRole('alert')).toContainText(
    'Связь с сервером прервалась',
  )
  const source = page.getByRole('link', { name: 'Официальное расписание' })
  await expect(source).toBeVisible()
  await expect(source).toHaveCount(1)
})

test('task form retains draft on network error, supports Moscow deadline, filter, edit, complete and confirmed deletion', async ({
  page,
  qa,
}) => {
  await qa.useSession()
  await page.clock.setFixedTime(new Date('2026-11-30T06:00:00Z'))
  await page.goto('/tasks')
  await page.getByRole('button', { name: 'Новая задача' }).click()
  const title = page.getByLabel('Название', { exact: true })
  const save = page.getByRole('button', { name: 'Сохранить задачу' })
  await title.fill('QA контрольная')
  await page.getByRole('button', { name: 'Выбрать дедлайн' }).click()
  await page
    .getByRole('button', { name: /30 ноября 2026/ })
    .last()
    .click()
  await page.getByLabel('Время дедлайна (МСК)').fill('08:59')
  await save.click()
  await expect(page.getByRole('alert')).toHaveText('Выберите срок в будущем.')
  expect((await qa.state()).taskWrites).toBe(0)
  await page.getByLabel('Время дедлайна (МСК)').fill('10:15')
  await qa.state({ failedTask: true })
  await save.click()
  await expect(
    page.getByRole('button', { name: 'Проверить список задач' }),
  ).toBeVisible()
  await expect(title).toHaveValue('QA контрольная')
  await expect(save).toBeDisabled()
  await page.getByRole('button', { name: 'Проверить список задач' }).click()
  await save.click()
  await expect(page.getByText('QA контрольная', { exact: true })).toBeVisible()
  const newest = (await qa.state()).tables.tasks?.find(
    (row) => row.title === 'QA контрольная',
  )
  expect(newest).toMatchObject({
    due_at: '2026-11-30T07:15:00.000Z',
    owner_id: firstId,
  })
  expect((await qa.state()).taskWrites).toBe(2)
  await page
    .getByRole('searchbox', { name: 'Поиск по названию' })
    .fill('QA контрольная')
  await expect(page.getByText('Личная задача Альфы')).toHaveCount(0)
  await page.getByRole('button', { name: /Фильтры/ }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Действия с задачей' }).click()
  await page.getByRole('dialog', { name: 'Действия с задачей' }).getByRole('button', { name: 'Редактировать задачу' }).click()
  await title.fill('QA отредактированная')
  await save.click()
  await page
    .getByRole('searchbox', { name: 'Поиск по названию' })
    .fill('QA отредактированная')
  await page.getByRole('button', { name: 'Завершить задачу' }).click()
  await expect(
    page.getByRole('button', { name: 'Вернуть в активные' }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Действия с задачей' }).click()
  await page.getByRole('dialog', { name: 'Действия с задачей' }).getByRole('button', { name: 'Удалить задачу' }).click()
  await page
    .getByRole('dialog', { name: 'Удалить задачу?', exact: true })
    .getByRole('button', { name: 'Удалить задачу', exact: true })
    .click()
  await expect(
    page.getByRole('heading', { name: 'Задачи не найдены' }),
  ).toBeVisible()
  expect(
    (await qa.state()).tables.tasks?.some(
      (row) => row.title === 'QA отредактированная',
    ),
  ).toBe(false)
  expect(
    (await qa.state()).tables.tasks?.some((row) => row.owner_id === secondId),
  ).toBeTruthy()
})
