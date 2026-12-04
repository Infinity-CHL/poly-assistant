import assert from 'node:assert/strict'
import { runInNewContext } from 'node:vm'
import { test } from 'node:test'
import {
  accessibilityDefaults,
  parsePreferences,
  themeBootstrap,
} from '../../src/shared/theme/preferences.ts'
import { speechChunks } from '../../src/features/answer-speech/model/speech-text.ts'

test('accessibility settings retain allowed values and reject malformed stored options', () => {
  const valid = {
    textScale: 200,
    highContrast: true,
    strongFocus: true,
    motion: false,
    autoSpeak: true,
    speechRate: 1.25,
    voice: false,
  }
  assert.deepEqual(parsePreferences(JSON.stringify(valid)), {
    ...accessibilityDefaults,
    notificationBadge: true,
    ...valid,
  })
  assert.deepEqual(
    parsePreferences(
      JSON.stringify({
        textScale: '200',
        speechRate: 9,
        highContrast: 1,
        strongFocus: 'true',
        autoSpeak: 'true',
      }),
    ),
    {
      ...accessibilityDefaults,
      voice: true,
      notificationBadge: true,
    },
  )
})

test('stored appearance is applied before the application starts and respects OS reduced motion', () => {
  const root = {
    dataset: {
      textScale: '',
      contrast: '',
      strongFocus: '',
      motion: '',
      theme: '',
    },
  }
  runInNewContext(themeBootstrap(), {
    document: { documentElement: root, querySelector: () => ({}) },
    localStorage: {
      getItem: (key: string) =>
        key.endsWith(':theme')
          ? 'dark'
          : JSON.stringify({
              textScale: 150,
              highContrast: true,
              strongFocus: true,
            }),
    },
    matchMedia: (query: string) => ({
      matches: query.includes('reduced-motion'),
    }),
  })
  assert.deepEqual(root.dataset, {
    textScale: '150',
    contrast: 'high',
    strongFocus: 'true',
    motion: 'off',
    theme: 'dark',
  })
})

test('speech reads manageable plain text chunks without code fences and raw links', () => {
  assert.deepEqual(
    speechChunks(
      '# Справка\n' +
        '\u0060\u0060\u0060js\nconsole.log(1)\n\u0060\u0060\u0060\n' +
        '1. Открой [личный кабинет](https://example.test).',
    ),
    ['Справка Открой личный кабинет.'],
  )
  const words = 'Поли рассказывает об учебном плане. '.repeat(24).trim()
  const chunks = speechChunks(words)
  assert.ok(chunks.length > 1)
  assert.ok(chunks.every((part) => part.length <= 180))
  assert.equal(chunks.join(' '), words)
})
