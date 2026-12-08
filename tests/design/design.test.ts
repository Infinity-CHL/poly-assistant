import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { test } from 'node:test'
import {
  accessibilityDefaults,
  parsePreferences,
  preferencesKey,
  reducedMotionMedia,
  parseTheme,
  resolveTheme,
  themeBootstrap,
  themeColors,
  themeModes,
} from '../../src/shared/theme/preferences.ts'
import { greetStudent, moscowDay } from '../../src/shared/lib/student-date.ts'
import { scheduleAvailability } from '../../src/widgets/schedule/model/availability.ts'

test('theme bootstrap and provider resolve light, dark and system identically', () => {
  for (const stored of [...themeModes, '', 'legacy', null, undefined]) {
    for (const prefersDark of [false, true]) {
      const head = { content: '' }
      const root = { dataset: { theme: '' } }
      const expected = resolveTheme(parseTheme(stored), prefersDark)
      runInNewContext(themeBootstrap(), {
        document: { documentElement: root, querySelector: () => head },
        localStorage: {
          getItem: () => {
            if (stored === undefined) throw Error('Storage unavailable')
            return stored
          },
        },
        matchMedia: () => ({ matches: prefersDark }),
      })
      assert.equal(root.dataset.theme, expected)
      assert.equal(head.content, themeColors[expected])
    }
  }
})

test('browser preferences survive reload and reduced motion takes priority from first paint', () => {
  const saved = JSON.stringify({
    motion: false,
    voice: false,
    notificationBadge: false,
    winter: false,
    ignored: 'value',
  })
  assert.deepEqual(parsePreferences(saved), {
    ...accessibilityDefaults,
    motion: false,
    voice: false,
    notificationBadge: false,
    winter: false,
  })
  assert.deepEqual(parsePreferences('broken'), {
    ...accessibilityDefaults,
    motion: true,
    voice: true,
    notificationBadge: true,
    winter: true,
  })
  for (const motion of [false, true]) {
    for (const reduced of [false, true]) {
      const root = { dataset: { motion: '', theme: '' } }
      runInNewContext(themeBootstrap(), {
        document: { documentElement: root, querySelector: () => ({}) },
        localStorage: {
          getItem: (key: string) =>
            key === preferencesKey ? JSON.stringify({ motion }) : 'dark',
        },
        matchMedia: (query: string) => ({
          matches: query === reducedMotionMedia && reduced,
        }),
      })
      assert.equal(root.dataset.motion, motion && !reduced ? 'on' : 'off')
      assert.equal(root.dataset.theme, 'dark')
    }
  }
})

function luminance(hex: string) {
  const channels = hex.match(/[a-f\d]{2}/gi)
  assert.equal(channels?.length, 3)
  assert.ok(channels)
  return channels.reduce((sum, pair, index) => {
    const sRGB = parseInt(pair, 16) / 255
    const linear =
      sRGB <= 0.04045 ? sRGB / 12.92 : ((sRGB + 0.055) / 1.055) ** 2.4
    return sum + ([0.2126, 0.7152, 0.0722][index] ?? 0) * linear
  }, 0)
}

function contrast(a: string, b: string) {
  const first = luminance(a)
  const second = luminance(b)
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05)
}

function readTokens(css: string) {
  return Object.fromEntries(
    [...css.matchAll(/--([a-z-]+):\s*(#[A-F\d]{6}|var\(--[a-z-]+\));/gi)].map(
      (match) => [match[1], match[2]],
    ),
  )
}

test('functional text and control colors meet WCAG contrast in both themes', () => {
  const css = readFileSync(
    new URL('../../src/app/styles.css', import.meta.url),
    'utf8',
  )
  const readBlock = (selector: string) =>
    css.split(selector + ' {')[1]?.split('}')[0] ?? ''
  const light = readTokens(readBlock(':root'))
  const dark = {
    ...light,
    ...readTokens(readBlock(":root[data-theme='dark']")),
  }
  for (const [theme, tokens] of Object.entries({ light, dark })) {
    function value(token: string): string {
      const color = tokens[token]
      assert.ok(color, 'Missing token ' + token)
      return color.startsWith('var(--') ? value(color.slice(6, -1)) : color
    }
    const pairs: readonly (readonly [string, string])[] = [
      ['foreground', 'background'],
      ['foreground', 'surface'],
      ['foreground', 'assistant-surface'],
      ['muted-foreground', 'surface'],
      ['muted-foreground', 'background'],
      ['assistant-muted', 'assistant-surface'],
      ['muted-foreground', 'muted'],
      ['primary-foreground', 'primary'],
      ['primary-foreground', 'primary-hover'],
      ['primary-foreground', 'primary-active'],
      ['accent-foreground', 'accent'],
      ['accent-foreground', 'background'],
      ['accent-foreground', 'surface'],
      ...['success', 'warning', 'destructive', 'info'].map(
        (tone) => [tone, tone + '-surface'] as const,
      ),
      ...['schedule', 'tasks', 'documents', 'navigation'].map(
        (module) => [module + '-foreground', module + '-surface'] as const,
      ),
    ]
    for (const [foreground, background] of pairs) {
      assert.ok(
        contrast(value(foreground), value(background)) >= 4.5,
        theme + ': ' + foreground + ' on ' + background,
      )
    }
    for (const token of ['control-border', 'focus']) {
      assert.ok(
        contrast(value(token), value('surface')) >= 3,
        theme + ': ' + token + ' on surface',
      )
      assert.ok(
        contrast(value(token), value('background')) >= 3,
        theme + ': ' + token + ' on background',
      )
    }
  }
})

test('illustrations reuse the silhouette and installation PNGs have the declared dimensions', () => {
  const states = [
    'idle',
    'greeting',
    'thinking',
    'responding',
    'success',
    'offline',
  ]
  const outlines = states.map((state) => {
    const svg = readFileSync(
      new URL(
        '../../src/shared/assets/persona/' + state + '.svg',
        import.meta.url,
      ),
      'utf8',
    )
    assert.ok(svg.includes('viewBox="0 0 128 102"'))
    return svg.match(/<path d="([^"]+)"/)?.[1]
  })
  assert.ok(outlines[0])
  assert.ok(outlines.every((path) => path === outlines[0]))
  for (const [name, size] of [
    ['apple-touch-icon', 180],
    ['icon-192', 192],
    ['icon-512', 512],
    ['icon-maskable-512', 512],
  ] as const) {
    const png = readFileSync(
      new URL('../../public/icons/' + name + '.png', import.meta.url),
    )
    assert.equal(png.readUInt32BE(16), size)
    assert.equal(png.readUInt32BE(20), size)
  }
})

test('schedule distinguishes a missing slice from an empty or outdated slice', () => {
  const now = Date.parse('2026-11-28T08:00:00Z')
  const base = { pending: false, failed: false, entries: 0, now }
  assert.equal(scheduleAvailability({ ...base, pending: true }), 'loading')
  assert.equal(scheduleAvailability({ ...base, failed: true }), 'error')
  assert.equal(scheduleAvailability(base), 'not_imported')
  assert.equal(
    scheduleAvailability({ ...base, syncedAt: '2026-11-27T08:00:00Z' }),
    'no_lessons',
  )
  assert.equal(
    scheduleAvailability({
      ...base,
      syncedAt: '2026-11-09T08:00:00Z',
      entries: 1,
    }),
    'stale',
  )
  assert.equal(
    scheduleAvailability({
      ...base,
      syncedAt: '2026-11-27T08:00:00Z',
      entries: 1,
    }),
    'available',
  )
  assert.equal(moscowDay(new Date('2026-11-27T22:00:00Z')), '2026-11-28')
  assert.equal(greetStudent(new Date('2026-11-28T06:00:00Z')), 'Доброе утро')
})
