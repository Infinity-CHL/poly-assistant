import assert from 'node:assert/strict'
import { test } from 'node:test'
import { detectLanguage, intlLocales } from '../../src/shared/i18n/language.ts'
import { normalizeProfileName } from '../../src/shared/lib/profile-name.ts'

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
