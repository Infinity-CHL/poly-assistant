import assert from 'node:assert/strict'
import { test } from 'node:test'
import { googlePolicy } from '../../src/features/auth/model/social-policy.ts'

const production = {
  origin: 'https://hey-poli.vercel.app', backend: 'https://hstvofipasoatdcechdq.supabase.co',
  mode: 'production', deployment: 'production', enabled: 'true', manual: 'true', approved: true,
}
const preview = {
  ...production, mode: 'oauth-preview', deployment: 'preview', approved: false,
  origin: 'https://preview.example.org', previewOrigin: 'https://preview.example.org',
  backend: 'https://abcdefghijklmnopqrst.supabase.co',
}
const off = { signIn: false, link: false }

test('production requires explicit acceptance, flag, exact app origin and project, never linking', () => {
  assert.deepEqual(googlePolicy(production), { signIn: true, link: false })
  for (const change of [{ enabled: undefined }, { approved: false }, { origin: preview.origin },
    { backend: preview.backend }, { deployment: '' }, { mode: 'oauth-preview' }])
    assert.deepEqual(googlePolicy({ ...production, ...change }), off)
})

test('isolated preview pins HTTPS origin and excludes production Supabase', () => {
  assert.deepEqual(googlePolicy(preview), { signIn: true, link: false })
  for (const change of [{ backend: production.backend }, { origin: production.origin, previewOrigin: production.origin },
    { previewOrigin: undefined }, { origin: preview.origin + '.invalid' }, { deployment: 'production' }])
    assert.deepEqual(googlePolicy({ ...preview, ...change }), off)
})

test('manual linking requires explicit local opt-in and both endpoints on loopback', () => {
  const local = { ...preview, deployment: '', origin: 'http://localhost:5173', backend: 'http://127.0.0.1:54321' }
  assert.deepEqual(googlePolicy(local), { signIn: true, link: true })
  assert.deepEqual(googlePolicy({ ...local, mode: 'development', manual: undefined }), { signIn: true, link: false })
  assert.deepEqual(googlePolicy({ ...local, backend: production.backend }), off)
  assert.deepEqual(googlePolicy({ ...local, enabled: 'false' }), off)
})
