import { test, expect } from './fixtures'
import { scanAccessibility } from './axe'
import { preferencesKey } from '../../src/shared/theme/preferences'

test('shows source bounds crossing New Year in the lesson and its details', async ({
  qa,
  page,
}) => {
  await qa.useSession()
  await qa.state({ lessonPeriods: true })
  await page.setViewportSize({ width: 320, height: 850 })
  await page.clock.setFixedTime(new Date('2026-11-30T06:20:00Z'))
  await page.goto('/schedule?date=2026-11-30')
  const lesson = page.getByRole('button', { name: /Системное моделирование/ })
  await expect(lesson).toContainText(/9 нояб.*2026.*3 янв.*2027/)
  await lesson.click()
  const details = page.getByRole('dialog', { name: 'Системное моделирование' })
  await expect(
    details.getByText('Период проведения занятий', { exact: true }),
  ).toBeVisible()
  await expect(details.getByText(/9 нояб.*2026.*3 янв.*2027/)).toBeVisible()
})

test('week omits an empty Sunday, date picker crosses months and years', async ({
  qa,
  page,
}) => {
  await qa.useSession()
  await page.clock.setFixedTime(new Date('2026-11-30T06:20:00Z'))
  await page.goto('/schedule?date=2026-11-30')
  const main = page.getByRole('main')
  const week = main.getByRole('group', { name: 'Дни недели' })
  await expect(main.getByText('Системное моделирование')).toBeVisible()
  await expect(week.getByRole('button')).toHaveCount(6)
  await expect(
    week.getByRole('button', { name: /Пн.*занятия/ }),
  ).toHaveAttribute('aria-current', 'date')
  await main.getByRole('button', { name: 'Неделя', exact: true }).click()
  await main.getByRole('button', { name: 'Следующая неделя' }).click()
  await expect(week.getByRole('button', { name: /Пн 7 дек/ })).toBeVisible()
  await main.getByRole('button', { name: 'Предыдущая неделя' }).click()
  await expect(week.getByRole('button', { name: /Пн 30 ноя/ })).toBeVisible()
  await main.getByRole('button', { name: 'День', exact: true }).click()
  await main.getByRole('button', { name: 'Выбрать дату', exact: true }).click()
  const calendar = page.getByRole('dialog', { name: 'Календарь' })
  await calendar.getByRole('button', { name: 'Следующий месяц' }).click()
  await calendar
    .getByRole('button', { name: /воскресенье, 6 декабря 2026/ })
    .click()
  await expect(main.getByRole('heading', { name: /6 декабря/i })).toBeVisible()
  await expect(main.getByText('На этот период занятий нет')).toBeVisible()
  await expect(week.getByRole('button', { name: /^Вс/ })).toHaveCount(0)
  await main.getByRole('button', { name: 'Выбрать дату', exact: true }).click()
  await calendar.getByRole('button', { name: 'Следующий месяц' }).click()
  await expect(calendar.getByRole('combobox', { name: 'Год' })).toHaveValue(
    '2027',
  )
  await calendar.getByRole('button', { name: /, 1 января 2027/ }).click()
  await expect(main.getByRole('heading', { name: /1 января/i })).toBeVisible()
  await expect(
    main.getByText('Расписание на этот период не загружено'),
  ).toBeVisible()
})

test('Sunday exam and lesson appear in the week and a failure preserves the last check', async ({
  qa,
  page,
}) => {
  await qa.useSession()
  await qa.state({ sundaySchedule: true })
  await page.clock.install({ time: new Date('2026-12-10T12:00:00Z') })
  let imports = 0
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/schedule/import') imports++
  })
  await page.goto('/schedule?date=2026-11-30')
  const main = page.getByRole('main')
  const week = main.getByRole('group', { name: 'Дни недели' })
  const sunday = week.getByRole('button', { name: /Вс 6 дек.*экзамены/ })
  await expect(sunday).toBeVisible()
  await sunday.click()
  await expect(main.getByText('Воскресная консультация')).toBeVisible()
  await expect(main.getByText('Воскресный экзамен')).toBeVisible()
  const status = main.getByRole('status', { name: 'Статус расписания' })
  await expect(status).toContainText('Данные устарели')
  const checkedTime = status.getByText(/^Проверено /).locator('time')
  const changedTime = status.getByText(/^Расписание изменилось /).locator('time')
  const checkedAt = await checkedTime.getAttribute('datetime')
  const changedAt = await changedTime.getAttribute('datetime')
  expect(checkedAt).toBeTruthy()
  expect(changedAt).toBeTruthy()

  await qa.state({ failedSchedule: true })
  await page.clock.fastForward(31_000)
  await page.evaluate(() => {
    window.dispatchEvent(new Event('offline'))
    window.dispatchEvent(new Event('online'))
  })
  // Let the two bounded retries finish against the failed API fixture.
  await expect(main.getByRole('alert')).toContainText(
    'Связь с сервером прервалась',
  )
  await expect(main.getByText('Воскресный экзамен')).toBeVisible()
  await expect(checkedTime).toHaveAttribute('datetime', checkedAt!)
  await expect(changedTime).toHaveAttribute('datetime', changedAt!)
  await expect(
    main.getByRole('link', { name: 'Официальное расписание' }),
  ).toHaveAttribute('href', 'https://rasp.dmami.ru/')
  expect(imports).toBe(0)
})

for (const theme of ['light', 'dark']) {
  test(
    'schedule calendar and seven-day strip fit at 200% in ' + theme,
    async ({ qa, page }) => {
      await qa.useSession()
      await qa.state({ sundaySchedule: true })
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.clock.setFixedTime(new Date('2026-11-30T06:20:00Z'))
      await page.addInitScript(
        ({ theme, key }) => {
          localStorage.setItem('poly-assistant:theme', theme)
          localStorage.setItem(
            key,
            JSON.stringify({ textScale: 200, highContrast: true }),
          )
        },
        { theme, key: preferencesKey },
      )
      await page.setViewportSize({ width: 320, height: 844 })
      await page.goto('/schedule?date=2026-11-30')
      const main = page.getByRole('main')
      await expect(
        main.getByRole('button', { name: /Вс.*экзамены/ }),
      ).toBeVisible()
      await expect(main.getByText('Системное моделирование')).toBeVisible()
      await expect(
        main.getByRole('status', { name: 'Статус расписания' }),
      ).toContainText('Актуально')
      const overflow = await main.evaluate((el) =>
        Math.max(
          el.scrollWidth - el.clientWidth,
          document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        ),
      )
      expect(overflow).toBeLessThanOrEqual(1)
      await scanAccessibility(page, 'main')
      await main
        .getByRole('button', { name: 'Выбрать дату', exact: true })
        .press('Enter')
      const calendar = page.getByRole('dialog', { name: 'Календарь' })
      await expect(
        calendar.getByRole('grid', { name: 'Дни месяца' }),
      ).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(
        main.getByRole('button', { name: 'Выбрать дату', exact: true }),
      ).toBeFocused()
    },
  )
}
