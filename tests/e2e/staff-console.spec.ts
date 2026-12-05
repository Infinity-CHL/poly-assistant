import { mkdir } from 'node:fs/promises'
import { test, expect } from './fixtures'
import { firstId } from './data'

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
