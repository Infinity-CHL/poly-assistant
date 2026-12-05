import { mkdir } from 'node:fs/promises'
import { test, expect } from './fixtures'
import { firstId } from './data'

for (const role of ['student', 'admin', 'curator']) {
  test(
    'More shows only the verified menu entry for ' + role,
    async ({ qa, page }) => {
      await qa.useSession()
      const forbidden = { status: 403, json: { code: '42501' } }
      await page.route(
        '**/rest/v1/rpc/get_admin_curator_assignments',
        (route) => route.fulfill(role === 'admin' ? { json: [] } : forbidden),
      )
      await page.route('**/rest/v1/rpc/get_curator_groups', (route) =>
        route.fulfill(role === 'curator' ? { json: [] } : forbidden),
      )
      const checked = page.waitForResponse((response) =>
        response
          .url()
          .endsWith(
            role === 'admin'
              ? '/get_admin_curator_assignments'
              : '/get_curator_groups',
          ),
      )
      await page.goto('/more')
      await checked
      await expect(
        page.getByRole('link', { name: 'Администрирование' }),
      ).toHaveCount(role === 'admin' ? 1 : 0)
      await expect(
        page.getByRole('link', { name: 'Кабинет куратора' }),
      ).toHaveCount(role === 'curator' ? 1 : 0)
    },
  )
}

test('a student cannot open the administration console', async ({
  qa,
  page,
}) => {
  await qa.useSession('second')
  await page.route('**/rest/v1/rpc/get_admin_dashboard', (route) =>
    route.fulfill({ status: 403, json: { code: '42501' } }),
  )
  await page.goto('/admin')
  await expect(page.getByRole('alert')).toHaveText(/нужны права администратора/)
  await expect(page.getByRole('heading', { name: 'Пользователи' })).toHaveCount(
    0,
  )
})

test('a curator sees an assigned group, Moscow times and the minimal roster', async ({
  qa,
  page,
}) => {
  await qa.useSession()
  await page.setViewportSize({ width: 390, height: 900 })
  await page.clock.setFixedTime(new Date('2026-12-05T05:30:00Z'))
  const group = '33333333-3333-4333-8333-333333333333'
  await page.route('**/rest/v1/rpc/get_curator_groups', (route) =>
    route.fulfill({ json: [{ id: group, code: '261-322' }] }),
  )
  await page.route('**/rest/v1/rpc/get_curator_group_day', (route) => {
    const { p_group, p_day } = route.request().postDataJSON()
    expect(p_group).toBe(group)
    return route.fulfill({
      json: {
        covered: p_day === '2026-12-05',
        rosterSize: 1,
        students: ['Тестовый студент'],
        lessons:
          p_day === '2026-12-05'
            ? [
                {
                  id: firstId,
                  subject_name: 'Тестовое занятие',
                  status: 'scheduled',
                  lesson_type: 'Лекция',
                  location_label: 'Аудитория 1',
                  starts_at: '2026-12-05T06:00:00Z',
                  ends_at: '2026-12-05T07:30:00Z',
                },
              ]
            : [],
      },
    })
  })
  await page.goto('/curator')
  await expect(page.getByRole('button', { name: '261-322' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(page.getByText('Тестовое занятие')).toBeVisible()
  await expect(page.getByText('09:00–10:30')).toBeVisible()
  await expect(page.getByText('Тестовый студент')).toBeVisible()
  if (process.env.STAFF_CAPTURE === 'true') {
    const dir = 'docs/screenshots/staff-console'
    await mkdir(dir, { recursive: true })
    await page.screenshot({
      path: dir + '/curator-light.png',
      animations: 'disabled',
    })
  }
  await expect
    .poll(() =>
      page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    )
    .toBeLessThanOrEqual(1)
  await page.getByRole('button', { name: 'Следующий день' }).click()
  await expect(
    page.getByText('На этот день данные пока не опубликованы.'),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Сегодня' }).click()
  await expect(page.getByText('Тестовое занятие')).toBeVisible()
})

test('assignments require confirmation and refresh the admin view', async ({
  qa,
  page,
}) => {
  await qa.useSession()
  const group = '33333333-3333-4333-8333-333333333333'
  const student = '22222222-2222-4222-8222-222222222222'
  const actions: boolean[] = []
  await page.route('**/rest/v1/academic_groups?**', (route) =>
    route.fulfill({ json: [{ id: group, code: '261-322' }] }),
  )
  await page.route('**/rest/v1/rpc/get_admin_dashboard', (route) =>
    route.fulfill({
      json: {
        users: 2,
        groups: 1,
        campuses: 2,
        documents: 10,
        hasMore: false,
        accounts: [
          {
            id: student,
            display_name: 'Тестовый куратор',
            group_code: null,
            role: 'curator',
          },
        ],
      },
    }),
  )
  await page.route('**/rest/v1/rpc/get_admin_assignment_log', (route) =>
    route.fulfill({ json: [] }),
  )
  await page.route('**/rest/v1/rpc/get_admin_curator_assignments', (route) =>
    route.fulfill({
      json: actions.at(-1) ? [{ id: group, code: '261-322' }] : [],
    }),
  )
  await page.route('**/rest/v1/rpc/set_curator_assignment', (route) => {
    const input = route.request().postDataJSON()
    expect(input.p_curator).toBe(student)
    expect(input.p_group).toBe(group)
    actions.push(input.p_assigned)
    return route.fulfill({ status: 204 })
  })
  await page.setViewportSize({ width: 390, height: 900 })
  await page.goto('/admin')
  await page.getByRole('button', { name: 'Назначения' }).click()
  await page.getByRole('textbox', { name: 'Номер группы' }).fill('261-322')
  await page.getByRole('button', { name: 'Назначить', exact: true }).click()
  const confirm = page.getByRole('dialog', { name: 'Подтвердить назначение?' })
  await expect(confirm).toBeVisible()
  expect(actions).toEqual([])
  await confirm
    .getByRole('button', { name: 'Подтвердить', exact: true })
    .click()
  const remove = page.getByRole('button', { name: 'Снять назначение 261-322' })
  await expect(remove).toBeVisible()
  await remove.click()
  await page
    .getByRole('dialog', { name: 'Снять назначение?' })
    .getByRole('button', { name: 'Подтвердить', exact: true })
    .click()
  await expect(remove).toHaveCount(0)
  expect(actions).toEqual([true, false])
})

for (const theme of ['light', 'dark']) {
  test(
    'the administration console loads and filters accounts in ' + theme,
    async ({ qa, page }) => {
      await qa.useSession()
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.addInitScript(
        (theme) => localStorage.setItem('poly-assistant:theme', theme),
        theme,
      )
      await page.setViewportSize({ width: 320, height: 900 })
      await page.route('**/rest/v1/rpc/get_admin_dashboard', (route) => {
        const filter = route.request().postDataJSON()
        const show =
          filter.p_role !== 'curator' && filter.p_query !== 'Нет совпадения'
        return route.fulfill({
          json: {
            users: 1,
            groups: 1,
            campuses: 2,
            documents: 10,
            hasMore: false,
            accounts: show
              ? [
                  {
                    id: firstId,
                    display_name: 'Студент тестовой группы',
                    group_code: '261-322',
                    role: 'student',
                  },
                ]
              : [],
          },
        })
      })
      await page.route('**/rest/v1/rpc/get_admin_assignment_log', (route) =>
        route.fulfill({ json: [] }),
      )
      await page.goto('/admin')
      await expect(page.getByText('Студент тестовой группы')).toBeVisible()
      await expect
        .poll(() =>
          page.evaluate(
            () => document.documentElement.scrollWidth - innerWidth,
          ),
        )
        .toBeLessThanOrEqual(1)
      if (process.env.STAFF_CAPTURE === 'true') {
        const dir = 'docs/screenshots/staff-console'
        await mkdir(dir, { recursive: true })
        await page.screenshot({
          path: dir + '/' + theme + '.png',
          animations: 'disabled',
        })
      }
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.getByRole('button', { name: 'Куратор', exact: true }).click()
      await expect(page.getByText('Пользователи не найдены.')).toBeVisible()
      await page.getByRole('button', { name: 'Все роли' }).click()
      await expect(page.getByText('Студент тестовой группы')).toBeVisible()
      await page
        .getByRole('searchbox', { name: 'Имя или группа' })
        .fill('Нет совпадения')
      await page.getByRole('button', { name: 'Найти' }).click()
      await expect(page.getByText('Пользователи не найдены.')).toBeVisible()
      await expect(
        page.getByRole('searchbox', { name: 'Имя или группа' }),
      ).toHaveValue('Нет совпадения')
    },
  )
}
