import assert from 'node:assert/strict'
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
import {
  cliFailureDetails,
  stageVercelFrontend,
  writeVercelPrebuilt,
} from '../../scripts/release/vercel-staging.ts'
import { runRelease } from '../../scripts/release/run-release.ts'

const projectId = 'prj_example'
const orgId = 'team_example'
const domain = 'hey-poli.vercel.app'
const sha = 'a'.repeat(40)
const candidateUrl = 'https://hey-poli-candidate.vercel.app'

test('prebuilt carries the production target, approved SHA, SPA routes, PWA and project link', () => {
  const root = mkdtempSync(join(tmpdir(), 'poly-vercel-test-'))
  try {
    mkdirSync(join(root, 'dist'))
    for (const asset of ['index.html', 'sw.js', 'manifest.webmanifest'])
      writeFileSync(join(root, 'dist', asset), asset)
    const routes = [
      { handle: 'filesystem' },
      { src: '/schedule', dest: '/index.html' },
    ]
    writeFileSync(join(root, 'vercel.json'), JSON.stringify({ routes }))
    const marker = { sha, version: '0.1.2' }
    const json = (file: string) =>
      JSON.parse(readFileSync(join(root, file), 'utf8'))
    writeVercelPrebuilt(root, { projectId, orgId }, marker, (dist) => {
      assert.equal(dist, join(root, 'dist'))
      assert.deepEqual(json('dist/release-build.json'), marker)
    })
    assert.deepEqual(json('.vercel/project.json'), { projectId, orgId })
    assert.equal(json('.vercel/output/builds.json').target, 'production')
    const config = json('.vercel/output/config.json')
    assert.equal(config.version, 3)
    assert.equal(config.routes[0].headers['Cache-Control'], 'no-store')
    assert.deepEqual(config.routes.slice(1), routes)
    assert.deepEqual(json('.vercel/output/static/release-build.json'), marker)
    assert.equal(
      readFileSync(join(root, '.vercel/output/static/sw.js'), 'utf8'),
      'sw.js',
    )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('staging checks the project and domain, sends skip-domain and verifies the candidate before migrations', async () => {
  const events: string[] = []
  const list: unknown[] = []
  const stage = () =>
    stageVercelFrontend({
      projectId,
      orgId,
      domain,
      sha,
      async read(path) {
        const url = new URL(path, 'https://mock.invalid')
        assert.equal(url.searchParams.get('teamId'), orgId)
        if (url.pathname === '/v9/projects/' + projectId + '/domains/' + domain)
          return { projectId, name: domain, verified: true }
        assert.equal(url.pathname, '/v7/deployments')
        assert.equal(url.searchParams.get('projectId'), projectId)
        assert.equal(url.searchParams.get('meta-releaseSha'), sha)
        return { deployments: list }
      },
      build() {
        events.push('build')
      },
      deploy(args) {
        assert.ok(
          args.includes('--prebuilt') &&
            args.includes('--prod') &&
            args.includes('--skip-domain'),
        )
        assert.ok(args.includes('releaseSha=' + sha))
        events.push('stage')
        return '\n' + candidateUrl + '\n'
      },
      async verify(origin) {
        assert.equal(origin, candidateUrl)
        events.push('verify')
      },
    })
  await runRelease(
    {
      inspect: async () => {},
      stageFrontend: stage,
      migrate: async () => {
        events.push('migrate mock')
        return []
      },
      deployBackend: async () => 'backend mock',
      compatibility: async () => {},
      promote: async () => {
        events.push('promote mock')
      },
      smoke: async () => {},
      githubRelease: async () => 'release mock',
      publishNotice: async () => {},
    },
    () => {},
  )
  assert.deepEqual(events, [
    'build',
    'stage',
    'verify',
    'migrate mock',
    'promote mock',
  ])
  list.push({
    projectId,
    target: 'production',
    readyState: 'READY',
    url: new URL(candidateUrl).hostname,
    meta: { releaseSha: sha },
  })
  events.length = 0
  assert.equal(await stage(), candidateUrl)
  assert.deepEqual(events, ['verify'])
})

test('staging stops before mutations when project or staging verification fails', async () => {
  const options = {
    projectId,
    orgId: 'personalOrg',
    domain,
    sha,
    async read(path: string) {
      assert.equal(
        new URL(path, 'https://mock.invalid').searchParams.has('teamId'),
        false,
      )
      return { projectId: 'prj_wrong', name: domain, verified: true }
    },
    build() {
      assert.fail('Unexpected build')
    },
    deploy() {
      assert.fail('Unexpected deploy')
    },
    async verify() {
      assert.fail('Unexpected verification')
    },
  }
  await assert.rejects(
    stageVercelFrontend(options),
    /verified production domain/,
  )
  let migrations = 0
  await assert.rejects(
    runRelease(
      {
        inspect: async () => {},
        stageFrontend: () =>
          stageVercelFrontend({
            ...options,
            read: async (path) =>
              path.startsWith('/v9')
                ? { projectId, name: domain, verified: true }
                : { deployments: [] },
            build: () => {},
            deploy: () => candidateUrl,
            verify: async () => {
              throw new Error('marker does not match SHA')
            },
          }),
        migrate: async () => {
          migrations++
          return []
        },
        deployBackend: async () => 'backend mock',
        compatibility: async () => {},
        promote: async () => {
          assert.fail('Unexpected promotion')
        },
        smoke: async () => {},
        githubRelease: async () => 'release mock',
        publishNotice: async () => {},
      },
      () => {},
    ),
    /marker does not match SHA/,
  )
  assert.equal(migrations, 0)
})

test('diagnostics retain provider errors and redact secrets before logging', () => {
  const token = 'vercel-canary-private'
  const password = 'db/secret="value"'
  const unknown = 'unknown-header-secret'
  const result = cliFailureDetails(
    [
      '\x1b[31mError: project access denied\x1b[0m',
      'token ' + token.slice(0, 7) + '\x1b[31m' + token.slice(7),
      'encoded ' + encodeURIComponent(password),
      'escaped ' + JSON.stringify(password).slice(1, -1),
      'base64 ' + Buffer.from(password).toString('base64'),
      'Authorization: Bearer ' + unknown,
      'npm_config_authToken=' + unknown,
      'endpoint https://user:' +
        unknown +
        '@example.test/path?credential=' +
        unknown,
      '::error::not a workflow command',
    ].join('\n'),
    { VERCEL_TOKEN: token, SUPABASE_DB_PASSWORD: password },
  )
  assert.match(result, /project access denied/)
  for (const value of [
    token,
    password,
    encodeURIComponent(password),
    JSON.stringify(password).slice(1, -1),
    Buffer.from(password).toString('base64'),
    unknown,
    '::',
    '\n',
    '\x1b',
  ])
    assert.equal(result.includes(value), false)
  assert.ok(cliFailureDetails('E'.repeat(5000), {}).length <= 1800)
})
