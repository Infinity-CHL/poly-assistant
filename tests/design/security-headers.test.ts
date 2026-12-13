import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { writeVercelPrebuilt } from '../../scripts/release/vercel-staging.ts'
import { themeBootstrap } from '../../src/shared/theme/preferences.ts'

test('Vercel prebuilt preserves SPA security headers and the bootstrap hash', () => {
  const rawConfig = readFileSync(
    new URL('../../vercel.json', import.meta.url),
    'utf8',
  )
  const config = JSON.parse(rawConfig)
  const html = readFileSync(
    new URL('../../index.html', import.meta.url),
    'utf8',
  )
  const inlineScript = html
    .replaceAll('\r\n', '\n')
    .replace('/* POLY_THEME_BOOTSTRAP */', themeBootstrap())
    .match(/<script>([\s\S]*?)<\/script>/)?.[1]
  assert.ok(inlineScript)
  const hash = createHash('sha256').update(inlineScript).digest('base64')
  const route = config.routes[0]
  assert.equal(route.src, '/.*')
  assert.equal(route.continue, true)
  assert.equal(route.headers['X-Content-Type-Options'], 'nosniff')
  assert.equal(route.headers['Referrer-Policy'], 'no-referrer')
  assert.equal(route.headers['X-Frame-Options'], 'DENY')
  assert.equal(
    route.headers['Permissions-Policy'],
    'microphone=(self), camera=(), geolocation=()',
  )
  const csp: string = route.headers['Content-Security-Policy-Report-Only']
  const directives = Object.fromEntries(
    csp.split(';').map((part) => {
      const [name, ...values] = part.trim().split(/\s+/)
      return [name, values]
    }),
  )
  assert.deepEqual(directives['script-src'], [
    "'self'",
    "'sha256-" + hash + "'",
    'https://challenges.cloudflare.com',
  ])
  assert.deepEqual(directives['frame-src'], ['https://challenges.cloudflare.com'])
  assert.deepEqual(directives['connect-src'], [
    "'self'",
    'https://hstvofipasoatdcechdq.supabase.co',
    'https://poly-assistant-api.onrender.com',
    'https://challenges.cloudflare.com',
  ])
  assert.deepEqual(directives['frame-ancestors'], ["'none'"])
  assert.equal(directives['report-uri'], undefined)
  assert.equal(directives['report-to'], undefined)
  const root = mkdtempSync(join(tmpdir(), 'poly-security-headers-'))
  try {
    mkdirSync(join(root, 'dist'))
    for (const name of ['index.html', 'sw.js', 'manifest.webmanifest'])
      writeFileSync(join(root, 'dist', name), name)
    writeFileSync(join(root, 'vercel.json'), rawConfig)
    writeVercelPrebuilt(
      root,
      { projectId: 'prj_fixture', orgId: 'team_fixture' },
      { sha: 'a'.repeat(40), version: '0.1.2' },
      () => {},
    )
    const prebuilt = JSON.parse(
      readFileSync(join(root, '.vercel/output/config.json'), 'utf8'),
    )
    assert.deepEqual(prebuilt.routes.slice(1), config.routes)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
