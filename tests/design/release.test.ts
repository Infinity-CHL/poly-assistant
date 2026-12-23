import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { test } from 'node:test'
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import ts from 'typescript'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  runRelease,
  type ReleaseOperations,
} from '../../scripts/release/run-release.ts'
import {
  backendChanged,
  migrationPlan,
  googleAcceptanceAllowed,
  googleReleaseEnv,
  previewMigrations,
  poolerHost,
  reconcileMigrations,
  projectRef,
  readCandidate,
  versionIsCurrent,
  withoutPackageVersion,
  withSupabaseWorkdir,
} from '../../scripts/release/release-plan.ts'
import { checkArtifacts } from '../../scripts/release/artifact-check.ts'
import { compareReleaseVersions } from '../../src/shared/lib/release-version.ts'

// Build from the staged release input, not the developer's OAuth overrides.
// CI and source archives already supply the release checkout.
function withReleaseInput(run: () => void) {
  const root = process.cwd()
  const config = !process.env.CI && existsSync('.git')
    ? execFileSync('git', ['show', ':supabase/config.jsonc'])
    : readFileSync('supabase/config.jsonc')
  const input = mkdtempSync(join(tmpdir(), 'poly-release-input-'))
  try {
    for (const path of ['scripts/release/migrations.json', 'supabase/migrations', 'supabase/templates'])
      cpSync(path, join(input, path), { recursive: true })
    writeFileSync(join(input, 'supabase/config.jsonc'), config)
    // withSupabaseWorkdir resolves relative paths synchronously.
    process.chdir(input)
    run()
  } finally {
    process.chdir(root)
    rmSync(input, { recursive: true, force: true })
  }
}

function assertReleaseConfig(configPath: string) {
  const raw = readFileSync(configPath, 'utf8')
  const { config, error } = ts.parseConfigFileTextToJson(configPath, raw)
  assert.equal(error, undefined)
  assert.equal(config.auth.hook.before_user_created.enabled, false, 'Release Auth hook must be disabled')
  return config
}

test('Supabase release workdir resolves Auth templates and contains only approved SQL', () => withReleaseInput(() => {
  const plan = migrationPlan()
  const directory = withSupabaseWorkdir((workdir, eligible) => {
    const target = join(workdir, 'supabase')
    const configPath = join(target, 'config.jsonc')
    const raw = readFileSync(configPath, 'utf8')
    assert.equal(raw, readFileSync('supabase/config.jsonc', 'utf8'))
    const config = assertReleaseConfig(configPath)
    const templates = config.auth.email.template
    assert.ok(templates.confirmation)
    assert.ok(templates.recovery)
    for (const { content_path } of Object.values(templates) as {
      content_path: string
    }[]) {
      assert.deepEqual(
        readFileSync(join(workdir, content_path)),
        readFileSync(content_path),
      )
    }
    assert.deepEqual(readdirSync(target).sort(), [
      'config.jsonc',
      'migrations',
      'templates',
    ])
    const actual = readdirSync(join(target, 'migrations')).sort()
    assert.deepEqual(actual, plan.staged)
    assert.deepEqual(eligible, plan.eligible)
    const archived = '20261204100000_account_integrity.sql'
    assert.ok(actual.includes(archived))
    assert.ok(!eligible.includes(archived))
    assert.deepEqual(
      readFileSync(join(target, 'migrations', archived)),
      readFileSync(join('supabase/migrations', archived)),
    )
    return workdir
  })
  assert.equal(existsSync(directory), false)
}))

test('Supabase release check rejects a hook enabled only in the generated workdir', () => withReleaseInput(() => {
  withSupabaseWorkdir((workdir) => {
    const path = join(workdir, 'supabase/config.jsonc')
    const config = assertReleaseConfig(path)
    config.auth.hook.before_user_created.enabled = true
    writeFileSync(path, JSON.stringify(config))
    assert.throws(() => assertReleaseConfig(path), {
      code: 'ERR_ASSERTION', actual: true, expected: false,
    })
  })
}))

const operations = [
  'inspect',
  'stageFrontend',
  'migrate',
  'deployBackend',
  'compatibility',
  'promote',
  'smoke',
  'githubRelease',
  'publishNotice',
] as const

test('release gates every subsequent stage after build, migration, Render or Vercel failure', async () => {
  for (const fail of [
    'stageFrontend',
    'migrate',
    'deployBackend',
    'promote',
    'smoke',
  ] as const) {
    const tried: string[] = []
    const mock = Object.fromEntries(
      operations.map((name) => [
        name,
        async () => {
          tried.push(name)
          if (name === fail) throw new Error('injected')
          return name === 'migrate' ? [] : 'mock'
        },
      ]),
    ) as unknown as ReleaseOperations
    const logs: string[] = []
    await assert.rejects(
      runRelease(mock, (_stage, state) => logs.push(state)),
      /injected/,
    )
    assert.deepEqual(tried, operations.slice(0, operations.indexOf(fail) + 1))
    assert.equal(logs.at(-1), 'Ошибка')
  }
})

test('interrupted releases resume by revision and publish one notice after smoke', async () => {
  const effects = new Map<string, string>()
  let failing = true
  const mock = Object.fromEntries(
    operations.map((name) => [
      name,
      async () => {
        if (name === 'compatibility' && failing) throw Error('worker went down')
        if (
          [
            'migrate',
            'stageFrontend',
            'deployBackend',
            'promote',
            'githubRelease',
            'publishNotice',
          ].includes(name)
        )
          effects.set(name, effects.get(name) ?? 'same revision')
        return name === 'migrate' ? [] : 'mock'
      },
    ]),
  ) as unknown as ReleaseOperations
  await assert.rejects(
    runRelease(mock, () => undefined),
    /worker went down/,
  )
  assert.equal(effects.has('publishNotice'), false)
  failing = false
  await runRelease(mock, () => undefined)
  await runRelease(mock, () => undefined)
  assert.equal(effects.size, 6)
  assert.equal(effects.get('publishNotice'), 'same revision')
})

const guard = '20261217123823_google_identity_guard.sql'

test('applied guard is included for history only and OAuth still requires acceptance', () => {
  withReleaseInput(() => withSupabaseWorkdir((dir, eligible) => {
    assert.ok(existsSync(join(dir, 'supabase/migrations', guard)))
    assert.ok(!eligible.includes(guard))
  }))
  assert.equal(googleReleaseEnv({}).VITE_GOOGLE_OAUTH_ENABLED, 'false')
  assert.throws(() => googleReleaseEnv({ VITE_GOOGLE_OAUTH_ENABLED: 'true' }), /security acceptance/)
})

const scopedMarker = 'gmail-guard-v1-0.6.8-owner-waived-manual-https'

test('owner exception for manual HTTPS checks is release specific and never reports full acceptance', () => {
  assert.equal(googleAcceptanceAllowed('gmail-guard-v1-0.6.8-except-manual-auto-link', '0.6.8'), false)
  assert.equal(googleAcceptanceAllowed(scopedMarker, '0.6.7'), false)
  assert.equal(googleAcceptanceAllowed(scopedMarker, '0.6.9'), false)
  assert.equal(googleAcceptanceAllowed(scopedMarker, '0.6.8'), true)
  assert.equal(googleAcceptanceAllowed('gmail-guard-v1', '0.6.9'), true)
  assert.equal(googleAcceptanceAllowed('waived', '0.6.8'), false)
  assert.equal(googleReleaseEnv({ GOOGLE_OAUTH_ACCEPTANCE: scopedMarker }).VITE_GOOGLE_OAUTH_ENABLED, 'false')
  assert.throws(() => googleReleaseEnv({}, '0.6.8'), /release notes require Google/)
  assert.equal(googleReleaseEnv({}, '0.6.7').VITE_GOOGLE_OAUTH_ENABLED, 'false')
  if (readCandidate().version === '0.6.8') {
    assert.equal(googleReleaseEnv({
      VITE_GOOGLE_OAUTH_ENABLED: 'true', GOOGLE_OAUTH_ACCEPTANCE: scopedMarker,
    }).GOOGLE_OAUTH_ACCEPTANCE, scopedMarker)
  }
})

test('prebuilt release refuses OAuth while the identity guard is deferred', () => {
  withReleaseInput(() => {
    const path = 'scripts/release/migrations.json'
    const policy = JSON.parse(readFileSync(path, 'utf8'))
    delete policy.applied[guard]
    policy.deferred.push(guard)
    writeFileSync(path, JSON.stringify(policy))
    for (const marker of ['gmail-guard-v1', scopedMarker]) {
      assert.throws(() => googleReleaseEnv({
        VITE_GOOGLE_OAUTH_ENABLED: 'true', GOOGLE_OAUTH_ACCEPTANCE: marker,
      }), /applied identity guard/)
    }
  })
})

test('migration policy only admits reviewed SQL for the production project', () => {
  const { staged, eligible, applied } = migrationPlan()
  const pendingV062 = [
    '20261212202212_task_write_validation.sql',
    '20261212202827_notification_dismissal.sql',
  ]
  assert.deepEqual(eligible, [
    '20261211180710_profile_subgroup_choices.sql',
    ...pendingV062,
    '20261215120000_assistant_finalize_deleted_chat.sql',
  ])
  assert.deepEqual(applied, [
    '20261201090000_release_updates.sql',
    '20261201100000_profile_avatars.sql',
    '20261204100000_account_integrity.sql',
    '20261205100000_staff_console.sql',
    '20261205110000_curator_workspace.sql',
    '20261205120000_push_devices.sql',
    '20261205130000_schedule_occurrence_periods.sql',
    '20261205140000_staff_assignments.sql',
    '20261205150000_product_activity.sql',
    '20261205160000_product_feedback.sql',
    '20261205170000_group_drafts.sql',
    '20261205180000_staff_operations.sql',
    '20261205190000_knowledge_draft_revisions.sql',
    '20261205192523_assistant_task_proposal_batch.sql',
    '20261205201455_poly_pioneer.sql',
    '20261206133349_assistant_global_quota.sql',
    '20261206145439_pioneer_congratulations.sql',
    '20261206162621_profile_badge_selection.sql',
    '20261213124214_guest_sessions.sql',
    '20261213125443_guest_full_experience.sql',
    '20261213131529_guest_session_cleanup.sql',
    guard,
  ])
  assert.deepEqual(staged.slice(-(applied.length + eligible.length)), [
    ...applied,
    ...eligible,
  ].sort())
  assert.ok(staged.includes('20261205192523_assistant_task_proposal_batch.sql'))
  const output = (names: string[], project_ref = projectRef) =>
    JSON.stringify({
      dryRun: true,
      migrations: names,
      seeds: [],
      roles: [],
      target: { project_ref, environment: 'production' },
    })
  assert.deepEqual(previewMigrations(output([]), eligible), [])
  assert.deepEqual(previewMigrations(output(eligible), eligible), eligible)
  assert.deepEqual(previewMigrations(output(pendingV062), eligible), pendingV062)
  assert.deepEqual(
    previewMigrations(
      JSON.stringify({
        upToDate: true,
        dryRun: true,
        target: { project_ref: projectRef, environment: 'production' },
      }),
      eligible,
    ),
    [],
  )
  for (const migration of applied) {
    assert.throws(
      () => previewMigrations(output([migration]), eligible),
      /unapproved production migrations/,
    )
  }
  assert.throws(() =>
    previewMigrations(output([applied[0]!, applied[0]!]), applied),
  )
  assert.throws(() =>
    previewMigrations(
      output(['20261205192523_assistant_task_proposal_batch.sql']),
      eligible,
    ),
  )
  assert.throws(() => previewMigrations(output([], 'wrong-project'), eligible))
})

test('isolated release reconciles applied-only history before deployment or notification', async () => {
  const historical = '20261204100000_account_integrity.sql'
  const { staged, eligible } = migrationPlan()
  for (const alreadyApplied of [true, false]) {
    const history = new Set(staged.filter((file) => !eligible.includes(file)))
    let applications = 0
    if (!alreadyApplied) history.delete(historical)
    let dryRuns = 0
    const calls: string[] = []
    const mock = Object.fromEntries(
      operations.map((name) => [
        name,
        async () => {
          calls.push(name)
          return 'isolated'
        },
      ]),
    ) as unknown as ReleaseOperations
    mock.migrate = async () => {
      calls.push('migrate')
      return withSupabaseWorkdir((directory, approved) => {
        const files = readdirSync(join(directory, 'supabase', 'migrations'))
        return reconcileMigrations(
          () => {
            dryRuns++
            if ([...history].some((file) => !files.includes(file)))
              throw new Error('DbPushMissingLocalError')
            return JSON.stringify({
              dryRun: true,
              migrations: files.filter((file) => !history.has(file)),
              seeds: [],
              roles: [],
              target: { kind: 'db-url', host: poolerHost, port: 5432 },
            })
          },
          () => {
            applications++
            assert.ok(history.has(historical))
            for (const migration of approved) history.add(migration)
          },
          approved,
          true,
        )
      })
    }

    if (alreadyApplied) {
      await runRelease(mock, () => undefined)
      assert.deepEqual(calls, operations)
      assert.equal(dryRuns, 2)
      assert.equal(applications, eligible.length ? 1 : 0)
    } else {
      await assert.rejects(
        runRelease(mock, () => undefined),
        /unapproved production migrations/,
      )
      assert.deepEqual(calls, ['inspect', 'stageFrontend', 'migrate'])
      assert.equal(dryRuns, 1)
      assert.equal(applications, 0)
    }
  }
})

test('candidate, lockfile, SemVer ordering and backend change detection agree', () => {
  assert.match(readCandidate().version, /^0\.\d+\.\d+$/)
  assert.ok(compareReleaseVersions('0.1.9', '0.1.10') < 0)
  assert.equal(versionIsCurrent('0.1.2', ['v0.1.1', 'v0.1.3']), false)
  assert.equal(backendChanged(['src/pages/settings.tsx']), false)
  assert.equal(backendChanged(['package-lock.json']), true)
  assert.equal(backendChanged(['src/entities/schedule/api/reader.ts']), true)
  assert.equal(backendChanged(['src/shared/ui/button.tsx']), false)
  const lockVersion = (version: string, dependencyVersion = '1.0.0') =>
    withoutPackageVersion(
      JSON.stringify({
        version,
        packages: {
          '': { version },
          'node_modules/foo': { version: dependencyVersion },
        },
      }),
    )
  assert.equal(lockVersion('0.1.1'), lockVersion('0.1.2'))
  assert.notEqual(lockVersion('0.1.1'), lockVersion('0.1.1', '1.0.1'))
})

test('artifact scanner rejects development directories and bundled server prompt markers', () => {
  const folder = mkdtempSync(join(tmpdir(), 'poly-build-trace-test-'))
  try {
    writeFileSync(join(folder, 'index.js'), 'public asset')
    mkdirSync(join(folder, 'ui-kit'))
    assert.throws(
      () => checkArtifacts(folder, {}),
      /Development artifact in build/,
    )
    rmSync(join(folder, 'ui-kit'), { recursive: true })
    writeFileSync(
      join(folder, 'index.js'),
      'Ты — Поли, персональный цифровой помощник студентов',
    )
    assert.throws(
      () => checkArtifacts(folder, {}),
      /Development content in build/,
    )
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test('artifact scanner rejects secret values without printing them', () => {
  const folder = mkdtempSync(join(tmpdir(), 'poly-build-test-'))
  try {
    writeFileSync(join(folder, 'index.js'), 'public-key')
    assert.equal(checkArtifacts(folder, {}), 1)
    writeFileSync(join(folder, 'index.js'), 'test-secret-of-provider')
    assert.throws(
      () => checkArtifacts(folder, { VERCEL_TOKEN: 'test-secret-of-provider' }),
      {
        message: 'Private value in build artifact: index.js',
      },
    )
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
