import { test, expect } from './fixtures'
import { firstId } from './data'

// These isolated RPC fixtures intercept requests across reloads. PWA behavior has its own suite.
test.use({ serviceWorkers: 'block' })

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

test('curator saves a group event draft with Moscow time', async ({
  qa,
  page,
}) => {
  await qa.useSession()
  const group = '33333333-3333-4333-8333-333333333333'
  const drafts: Record<string, unknown>[] = []
  await page.route('**/rest/v1/rpc/get_curator_groups', (route) =>
    route.fulfill({ json: [{ id: group, code: '261-322' }] }),
  )
  await page.route('**/rest/v1/rpc/get_curator_group_day', (route) =>
    route.fulfill({
      json: { covered: false, rosterSize: 0, students: [], lessons: [] },
    }),
  )
  await page.route('**/rest/v1/rpc/get_group_drafts', (route) => {
    expect(route.request().postDataJSON().p_group).toBe(group)
    return route.fulfill({ json: drafts })
  })
  await page.route('**/rest/v1/rpc/save_group_draft', (route) => {
    const input = route.request().postDataJSON()
    expect(input.p_group).toBe(group)
    expect(input.p_starts_at).toBe('2026-12-10T09:00:00.000Z')
    drafts.push({
      id: input.p_id,
      title: input.p_title,
      body: input.p_body,
      kind: input.p_kind,
      starts_at: input.p_starts_at,
      revision: 1,
    })
    return route.fulfill({ status: 204 })
  })
  await page.setViewportSize({ width: 390, height: 900 })
  await page.goto('/curator')
  await page.getByRole('button', { name: 'Новый черновик' }).click()
  await page.getByRole('button', { name: 'Мероприятие', exact: true }).click()
  await page
    .getByRole('textbox', { name: 'Заголовок' })
    .fill('Событие тестовой группы')
  await page.getByLabel('Начало по Москве').fill('2026-12-10T12:00')
  await page
    .getByRole('textbox', { name: 'Текст' })
    .fill('Черновик местного сценария.')
  await page.getByRole('button', { name: 'Сохранить черновик' }).click()
  await expect(page.getByText('Черновик сохранён.')).toBeVisible()
  expect(drafts).toHaveLength(1)
  await page.reload()
  await expect(
    page.getByRole('heading', { name: 'Событие тестовой группы' }),
  ).toBeVisible()
})

test('admin reads aggregates, reviews feedback and saves a knowledge revision', async ({
  qa,
  page,
}) => {
  await qa.useSession()
  let reviewed = false
  let revision = 0
  let summary = 'Исходный ответ'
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
  await page.route('**/rest/v1/rpc/get_admin_operations', (route) =>
    route.fulfill({
      json: {
        sync: [],
        knowledge: [
          { id: 'test-card', title: 'Пример редакторского черновика' },
        ],
        usage: [],
      },
    }),
  )
  await page.route('**/rest/v1/rpc/get_admin_knowledge_draft', (route) =>
    route.fulfill({
      json: {
        title: 'Пример редакторского черновика',
        summary,
        reviewNote: 'Сверить источник',
        sourceUrl: 'https://mospolytech.ru/',
        base: 'test-fingerprint',
        revision,
      },
    }),
  )
  await page.route('**/rest/v1/rpc/save_admin_knowledge_draft', (route) => {
    const body = route.request().postDataJSON()
    expect(body).toMatchObject({
      p_slug: 'test-card',
      p_base: 'test-fingerprint',
      p_revision: 0,
      p_summary: 'Проверенная сводка',
    })
    summary = body.p_summary
    revision++
    return route.fulfill({ json: revision })
  })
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
  await page.getByText('Данные и синхронизация', { exact: true }).click()
  await expect(
    page.getByText('Пример редакторского черновика', { exact: true }),
  ).toBeVisible()
  const draft = page.getByRole('button', {
    name: 'Пример редакторского черновика',
  })
  await draft.click()
  await expect(
    page.getByRole('link', { name: 'Официальный источник' }),
  ).toHaveAttribute('href', 'https://mospolytech.ru/')
  await page
    .getByRole('textbox', { name: 'Краткий ответ' })
    .fill('Проверенная сводка')
  await page.getByRole('button', { name: 'Сохранить редакцию' }).click()
  await expect(page.getByText('Редакция сохранена в черновике.')).toBeVisible()
  await page.getByRole('button', { name: 'Закрыть', exact: true }).click()
  await draft.click()
  await expect(
    page.getByRole('textbox', { name: 'Краткий ответ' }),
  ).toHaveValue('Проверенная сводка')
  await page.getByRole('button', { name: 'Отметить рассмотренным' }).click()
  await expect(page.getByText('Рассмотрено', { exact: true })).toBeVisible()
})
