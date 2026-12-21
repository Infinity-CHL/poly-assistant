import { achievements } from '../../src/shared/i18n/achievements.ts'
import { auth } from '../../src/shared/i18n/auth.ts'
import { releaseUi } from '../../src/shared/i18n/release-ui.ts'
import { welcome } from '../../src/shared/i18n/welcome.ts'
import { calendarDateLabel } from '../../src/shared/lib/student-date.ts'
import { lessonLocationLabel, lessonTypeLabel } from '../../src/shared/lib/schedule-language.ts'
import { internationalGuides } from '../../src/shared/lib/international-guides.ts'
import { isDocumentExpiryTask, parseDocumentExpiryTask } from '../../src/shared/lib/document-expiry-task.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { detectLanguage, intlLocales } from '../../src/shared/i18n/language.ts'
import { normalizeProfileName } from '../../src/shared/lib/profile-name.ts'
import { common } from '../../src/shared/i18n/common.ts'
import { international } from '../../src/shared/i18n/international.ts'
import { internationalCategories, readInternationalCategory } from '../../src/shared/lib/international-categories.ts'
import { safeDestination } from '../../src/shared/lib/auth-return.ts'
import { internationalTaskTemplates, readInternationalTaskTemplate } from '../../src/shared/lib/international-task-template.ts'
import { moscowDateLabel, greetStudent } from '../../src/shared/lib/student-date.ts'
import { queryErrorMessage } from '../../src/shared/api/query-errors.ts'

test('explicit language wins, then the first supported device locale, then English', () => {
  assert.equal(detectLanguage('ru', ['en-US']), 'ru')
  assert.equal(detectLanguage(null, ['de-DE', 'en-AU', 'ru-RU']), 'en')
  assert.equal(detectLanguage(null, ['ru-RU', 'en-AU']), 'ru')
  assert.equal(detectLanguage('invalid', ['pt-BR']), 'en')
  assert.equal(intlLocales.en, 'en-GB')
})

test('international names keep existing Unicode checks', () => {
  assert.equal(normalizeProfileName('  Zhao\u0300  O’Neill  '), 'Zhaò O’Neill')
  assert.equal(normalizeProfileName('李 小龍'), '李 小龍')
  assert.equal(normalizeProfileName('Alex\u202E Smith'), null)
})


test('Russian and English common keys remain in sync', () => {
  assert.deepEqual(Object.keys(common.ru).sort(), Object.keys(common.en).sort())
  assert.equal(common.ru.documents, 'База знаний')
  assert.equal(common.en.documents, 'Knowledge base')
})

test('English date labels still use Moscow day and time', () => {
  const now = new Date('2026-12-10T22:00:00Z')
  assert.match(moscowDateLabel(now, 'en'), /Friday.*11 December/)
  assert.equal(greetStudent(now, 'en'), 'Good morning')
  assert.equal(greetStudent(now), 'Доброй ночи')
  assert.match(queryErrorMessage({ status: 403 }, 'fallback', false, 'en'), /Access denied/)
  assert.match(queryErrorMessage({ status: 503 }, 'fallback', true, 'en'), /last loaded data/)
})


test('international task templates are whitelisted, bilingual and only contain task titles', () => {
  assert.deepEqual(Object.keys(international.ru).sort(), Object.keys(international.en).sort())
  assert.deepEqual(internationalTaskTemplates, ['registration', 'medical', 'insurance', 'documents', 'housing', 'document-renewal', 'document-expiry'])
  for (const template of internationalTaskTemplates) {
    assert.equal(readInternationalTaskTemplate(template), template)
    if (template === 'document-expiry') continue
    for (const language of ['ru', 'en'] as const) {
      assert(international[language][`${template}Task`].length > 0)
      assert(international[language][`${template}Task`].length <= 240)
    }
  }
  for (const value of [null, '', 'Registration', 'other', 'registration&owner=123', 'https://other.example']) {
    assert.equal(readInternationalTaskTemplate(value), undefined)
  }
})

test('the seven International Hub routes have distinct bilingual categories and safe sign-in redirects', () => {
  assert.deepEqual(internationalCategories, [
    'registration', 'medical', 'insurance', 'documents', 'housing', 'adaptation', 'contacts',
  ])
  for (const category of internationalCategories) {
    assert.equal(readInternationalCategory(category), category)
    for (const language of ['ru', 'en'] as const) {
      assert(international[language][category])
      assert(international[language][`${category}Description`])
    }
    const route = '/more/international/' + category
    assert.equal(safeDestination(route), route)
  }
  assert.equal(safeDestination('/more/international'), '/more/international')
  for (const slug of [undefined, '', 'not-in-catalog', '../settings']) {
    assert.equal(readInternationalCategory(slug), undefined)
    if (slug) assert.equal(safeDestination('/more/international/' + slug), '/')
  }
  assert.notEqual(international.en.medicalTask, international.en.insuranceTask)
})

test('the International checklists share verifiable sources and topic questions in RU/EN', () => {
  for (const category of internationalCategories) {
    const guide = internationalGuides[category]
    const source = new URL(guide.url)
    assert.equal(source.protocol, 'https:')
    assert.match(source.hostname, /^(?:www\.)?mospolytech\.ru$/u)
    assert.equal(guide.verifiedOn, '2026-12-11')
    for (const language of ['ru', 'en'] as const) {
      assert(guide[language].steps.length >= 2)
      assert(guide[language].question.endsWith('?'))
    }
    assert.equal(safeDestination('/assistant?topic=' + category + '&owner=another'), '/assistant?topic=' + category)
  }
  assert.equal(safeDestination('/assistant?topic=https://example.com'), '/assistant')
})

test('document tracking accepts a generic title and explicit Moscow date only', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-17T12:00:00+03:00') })
  for (const title of ['1234 567890', 'Учебная виза 1234567', 'https://example.com/passport', '']) {
    assert.equal(parseDocumentExpiryTask(title, '2026-12-18', 'normal').field, 'title')
  }
  for (const date of ['', '2026-02-31']) {
    assert.equal(parseDocumentExpiryTask('Учебная виза', date, 'normal').field, 'due-time')
  }
  const task = parseDocumentExpiryTask('Учебная виза', '2026-12-18', 'normal').draft
  assert(task && isDocumentExpiryTask(task))
  assert.equal(task.title, 'Учебная виза')
  assert.equal(task.due_at, '2026-12-18T20:59:00.000Z')
})

test('all RU and EN namespaces have the same direct keys and interpolation arguments', () => {
  const params = (value: string) => [...value.matchAll(/\{\{\s*([^}]+?)\s*\}\}/gu)]
    .map((match) => match[1]).sort()
  for (const [name, table] of Object.entries({ achievements, auth, common, releaseUi, international, welcome })) {
    const ru: Record<string, string> = table.ru
    const en: Record<string, string> = table.en
    assert.deepEqual(Object.keys(en).sort(), Object.keys(ru).sort(), name)
    for (const [key, text] of Object.entries(ru)) {
      const translated = en[key] ?? ''
      assert(translated.trim(), name + '.' + key)
      assert.deepEqual(params(translated), params(text), name + '.' + key)
    }
  }
})

test('verified dates and schedule labels are localized without rewriting schedule data', () => {
  assert.equal(calendarDateLabel('2026-12-11', 'en'), '11 Dec 2026')
  assert.match(calendarDateLabel('2026-12-11', 'ru'), /11 дек/)
  assert.equal(lessonTypeLabel('Зачёт', 'en'), 'Pass/fail assessment')
  assert.equal(lessonTypeLabel('Кафедральный практикум', 'en'), 'Кафедральный практикум')
  assert.equal(lessonLocationLabel('Дистанционно', 'en'), 'Online')
  assert.equal(lessonLocationLabel('ПР405', 'en'), 'ПР405')
})
