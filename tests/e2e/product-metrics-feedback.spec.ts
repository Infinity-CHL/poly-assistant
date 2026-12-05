import { test, expect } from './fixtures'
import { firstId } from './data'

test.beforeEach(() => {
  test.skip(
    process.env.QA_PRODUCT_FIXTURES !== 'true',
    'Explicit feature-flag rehearsal',
  )
})

test('feedback sends only the voluntary form and shows an acknowledgement', async ({
  qa,
  page,
}) => {
  await qa.useSession()
  let submissions = 0
  await page.route('**/rest/v1/rpc/submit_product_feedback', (route) => {
    const input = route.request().postDataJSON()
    expect(Object.keys(input).sort()).toEqual([
      'p_category',
      'p_comment',
      'p_rating',
      'p_request',
    ])
    expect(input.p_rating).toBe(5)
    expect(input.p_comment).toBe('Тестовый добровольный отзыв')
    submissions++
    return route.fulfill({ status: 204 })
  })
  await page.setViewportSize({ width: 320, height: 900 })
  await page.goto('/settings#feedback')
  await page
    .getByRole('button', { name: 'Оставить отзыв в приложении' })
    .click()
  const form = page.getByRole('form', { name: 'Отзыв' })
  await expect(
    form.getByRole('button', { name: 'Отправить отзыв' }),
  ).toBeDisabled()
  await form.getByRole('button', { name: '5', exact: true }).click()
  await form
    .getByRole('textbox', { name: 'Комментарий' })
    .fill('Тестовый добровольный отзыв')
  await form.getByRole('button', { name: 'Отправить отзыв' }).click()
  await expect(page.getByText('Спасибо, отзыв отправлен.')).toBeVisible()
  expect(submissions).toBe(1)
})

test('admin reads aggregates and marks a feedback item as reviewed', async ({
  qa,
  page,
}) => {
  await qa.useSession()
  let reviewed = false
  await page.route('**/rest/v1/rpc/get_admin_dashboard', (route) =>
    route.fulfill({
      json: {
        users: 1,
        groups: 1,
        campuses: 8,
        documents: 33,
        hasMore: false,
        accounts: [],
      },
    }),
  )
  await page.route('**/rest/v1/rpc/get_admin_assignment_log', (route) =>
    route.fulfill({ json: [] }),
  )
  await page.route('**/rest/v1/rpc/get_admin_product_metrics', (route) =>
    route.fulfill({
      json: {
        registered: 1,
        dailyActive: 1,
        weeklyActive: 1,
        monthlyActive: 1,
        activeGroups: 1,
        scheduleUsers: 1,
        taskUsers: 0,
        documentUsers: 0,
        aiAttempts: 2,
        aiAnswers: 2,
        aiCompleted: 1,
        aiErrors: 1,
        apiAverageMs: 200,
        registrations: [{ day: '2026-12-05', count: 1 }],
      },
    }),
  )
  await page.route('**/rest/v1/rpc/get_admin_feedback', (route) =>
    route.fulfill({
      json: {
        received: 1,
        rated: 1,
        average: 5,
        items: [
          {
            id: firstId,
            category: 'rating',
            rating: 5,
            comment: 'Тестовый отзыв',
            created_at: '2026-12-05T05:30:00Z',
            reviewed_at: reviewed ? '2026-12-05T06:00:00Z' : null,
          },
        ],
      },
    }),
  )
  await page.route('**/rest/v1/rpc/review_product_feedback', (route) => {
    expect(route.request().postDataJSON()).toEqual({ p_id: firstId })
    reviewed = true
    return route.fulfill({ status: 204 })
  })
  await page.goto('/admin')
  await expect(
    page.getByText('Среднее время HTTP-запроса чата 200 мс.'),
  ).toBeVisible()
  await expect(page.getByText('Тестовый отзыв', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Отметить рассмотренным' }).click()
  await expect(page.getByText('Рассмотрено', { exact: true })).toBeVisible()
})
