import assert from 'node:assert/strict'
import { test } from 'node:test'
import { detectLanguage, intlLocales } from '../../src/shared/i18n/language.ts'
import { normalizeProfileName } from '../../src/shared/lib/profile-name.ts'
import { common } from '../../src/shared/i18n/common.ts'
import { international } from '../../src/shared/i18n/international.ts'
import { internationalTaskTemplates, readInternationalTaskTemplate } from '../../src/shared/lib/international-task-template.ts'
import { moscowDateLabel, greetStudent } from '../../src/shared/lib/student-date.ts'
import { queryErrorMessage } from '../../src/shared/api/query-errors.ts'

test('explicit language wins, then the first supported device locale, then Russian', () => {
  assert.equal(detectLanguage('ru', ['en-US']), 'ru')
  assert.equal(detectLanguage(null, ['de-DE', 'en-AU', 'ru-RU']), 'en')
  assert.equal(detectLanguage('invalid', ['pt-BR']), 'ru')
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
  assert.equal(internationalTaskTemplates.length, 4)
  for (const template of internationalTaskTemplates) {
    assert.equal(readInternationalTaskTemplate(template), template)
    for (const language of ['ru', 'en'] as const) {
      assert(international[language][`${template}Task`].length > 0)
      assert(international[language][`${template}Task`].length <= 240)
    }
  }
  for (const value of [null, '', 'Registration', 'other', 'registration&owner=123', 'https://other.example']) {
    assert.equal(readInternationalTaskTemplate(value), undefined)
  }
})
