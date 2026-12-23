import { appendFileSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import {
  productionAccessIssue,
  readAssistantAccess,
} from '../../server/ai/access.ts'
import { checkArtifacts } from './artifact-check.ts'
import {
  backendChanged,
  googleReleaseEnv,
  poolerHost,
  reconcileMigrations,
  projectRef,
  readCandidate,
  versionIsCurrent,
  withoutPackageVersion,
  withSupabaseWorkdir,
} from './release-plan.ts'
import { runRelease } from './run-release.ts'
import {
  cliFailureDetails,
  stageVercelFrontend,
  vercelCliVersion,
  writeVercelPrebuilt,
} from './vercel-staging.ts'
import {
  isReleaseVersion,
  releaseNoteKinds,
} from '../../src/shared/lib/release-version.ts'

function hasBackendChanges(base: string, sha: string) {
  const paths = command('git', ['diff', '--name-only', base, sha])
    .trim()
    .split(/\r?\n/)
  return backendChanged(
    paths.filter((path) => {
      if (path !== 'package.json' && path !== 'package-lock.json') return true
      return (
        withoutPackageVersion(command('git', ['show', base + ':' + path])) !==
        withoutPackageVersion(command('git', ['show', sha + ':' + path]))
      )
    }),
  )
}

const frontend = 'https://hey-poli.vercel.app'
const backend = 'https://poly-assistant-api.onrender.com'
const expectedRepo = 'Infinity-CHL/poly-assistant'
const renderPending = new Set([
  'created',
  'queued',
  'build_in_progress',
  'pre_deploy_in_progress',
  'update_in_progress',
])
const deadline = 15 * 60_000
const env = process.env
const safeEnv = Object.fromEntries(
  ['PATH', 'HOME', 'USER', 'CI', 'LANG', 'TMPDIR', 'NODE_EXTRA_CA_CERTS']
    .filter((name) => env[name])
    .map((name) => [name, env[name]]),
)
const required = (name: string) => {
  const value = env[name]?.trim()
  if (!value) throw new Error('Missing production parameter ' + name)
  return value
}
function command(
  program: string,
  args: string[],
  variables = safeEnv,
  timeout = 120_000,
  diagnosticLabel?: string,
) {
  const result = spawnSync(program, args, {
    env: variables,
    encoding: 'utf8',
    timeout,
    maxBuffer: 8 * 1024 * 1024,
  })
  if (result.status !== 0) {
    const detail = diagnosticLabel
      ? cliFailureDetails(
          [result.stdout, result.stderr].filter(Boolean).join('\n'),
          env,
        )
      : ''
    const status =
      result.status ??
      (result.error as NodeJS.ErrnoException | undefined)?.code ??
      result.signal ??
      'launch failure'
    throw new Error(
      (diagnosticLabel ?? program) +
        ' failed (' +
        status +
        ')' +
        (detail ? ': ' + detail : ''),
    )
  }
  return result.stdout
}

async function request(
  url: string,
  options: RequestInit = {},
  accept: number[] = [200],
) {
  const response = await fetch(url, {
    ...options,
    signal: AbortSignal.timeout(25_000),
    redirect: 'error',
    cache: 'no-store',
  })
  if (!accept.includes(response.status)) {
    await response.body?.cancel()
    throw new Error(new URL(url).hostname + ' returned HTTP ' + response.status)
  }
  return response
}

async function poll<T>(read: () => Promise<T | undefined>, timeout = deadline) {
  const end = Date.now() + timeout
  let transient = 0
  while (Date.now() < end) {
    try {
      const result = await read()
      if (result !== undefined) return result
      transient = 0
    } catch (error) {
      if (++transient >= 3) throw error
    }
    await delay(8_000)
  }
  throw new Error('Timed out waiting for deployment')
}

async function main() {
  const summary = env.GITHUB_STEP_SUMMARY
  const report = (stage: string, state: string) => {
    const line = '- **' + stage + '** · ' + state
    console.log(line)
    if (summary) appendFileSync(summary, line + '\n')
  }
  if (
    env.GITHUB_ACTIONS !== 'true' ||
    env.GITHUB_REPOSITORY !== expectedRepo ||
    env.GITHUB_REF !== 'refs/heads/main' ||
    env.PRODUCTION_RELEASE_ENABLED !== 'true'
  )
    throw new Error(
      'Production release only runs from the enabled main workflow',
    )
  const sha = required('GITHUB_SHA')
  if (
    !/^[\da-f]{40}$/.test(sha) ||
    command('git', ['rev-parse', 'HEAD']).trim() !== sha
  )
    throw new Error('Checkout SHA does not match the workflow run')
  const candidate = readCandidate()
  const tag = 'v' + candidate.version
  const renderId = required('RENDER_SERVICE_ID')
  const vercelProject = required('VERCEL_PROJECT_ID')
  const vercelOrg = required('VERCEL_ORG_ID')
  const supabase = 'https://' + projectRef + '.supabase.co'
  const supabaseKey = required('VITE_SUPABASE_PUBLISHABLE_KEY')
  const turnstileSiteKey = required('VITE_TURNSTILE_SITE_KEY').trim()
  if (!/^0x[\w-]+$/.test(turnstileSiteKey))
    throw new Error('Production requires a non-test Turnstile site key')
  if (required('SUPABASE_PROJECT_REF') !== projectRef)
    throw new Error('Unexpected Supabase project')
  if (!supabaseKey.startsWith('sb_publishable_'))
    throw new Error('A public Supabase publishable key is required')
  const supabaseEnv = {
    ...safeEnv,
    SUPABASE_ACCESS_TOKEN: required('SUPABASE_ACCESS_TOKEN'),
    SUPABASE_DB_PASSWORD: required('SUPABASE_DB_PASSWORD'),
  }
  const vercelToken = required('VERCEL_TOKEN')
  const renderToken = required('RENDER_API_KEY')
  const githubToken = required('GH_TOKEN')
  const releaseKey = required('SUPABASE_RELEASE_KEY')
  const gh = (path: string, method = 'GET', body?: unknown, accept = [200]) =>
    request(
      'https://api.github.com/repos/' + expectedRepo + path,
      {
        method,
        headers: {
          Authorization: 'Bearer ' + githubToken,
          Accept: 'application/vnd.github+json',
          'Content-Type': 'application/json',
          'X-GitHub-Api-Version': '2022-11-28',
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      },
      accept,
    )
  const render = (
    path: string,
    method = 'GET',
    body?: unknown,
    accept = [200],
  ) =>
    request(
      'https://api.render.com/v1/services/' +
        encodeURIComponent(renderId) +
        path,
      {
        method,
        headers: {
          Authorization: 'Bearer ' + renderToken,
          'Content-Type': 'application/json',
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      },
      accept,
    )
  const vercel = (path: string) =>
    request('https://api.vercel.com' + path, {
      headers: { Authorization: 'Bearer ' + vercelToken },
    })
  const vercelCli = (args: string[]) =>
    command(
      'npx',
      [
        '--yes',
        '--package=vercel@' + vercelCliVersion,
        '--',
        'vercel',
        ...args,
        '--no-color',
        '--token',
        vercelToken,
      ],
      {
        ...safeEnv,
        VERCEL_ORG_ID: vercelOrg,
        VERCEL_PROJECT_ID: vercelProject,
        NO_COLOR: '1',
        VERCEL_TELEMETRY_DISABLED: '1',
      },
      7 * 60_000,
      'Vercel CLI ' + vercelCliVersion + ' ' + args[0],
    )
  const restHeaders = { apikey: releaseKey, 'Content-Type': 'application/json' }
  const marker = { sha, version: candidate.version }
  let previousTag: string | undefined
  let githubExists = false

  const activeMarker = async (origin: string, privateStage = false) => {
    const headers: Record<string, string> = {}
    if (privateStage && env.VERCEL_AUTOMATION_BYPASS_SECRET)
      headers['x-vercel-protection-bypass'] =
        env.VERCEL_AUTOMATION_BYPASS_SECRET
    const response = await request(
      origin + '/release-build.json',
      { headers },
      [200, 404],
    )
    if (!response.ok) return false
    const body = await response.json()
    return body.sha === marker.sha && body.version === marker.version
  }

  async function checkFrontend(origin: string, staged: boolean) {
    if (!(await activeMarker(origin, staged))) return
    const headers: Record<string, string> = {}
    if (staged && env.VERCEL_AUTOMATION_BYPASS_SECRET)
      headers['x-vercel-protection-bypass'] =
        env.VERCEL_AUTOMATION_BYPASS_SECRET
    const [page, callback, manifest, sw] = await Promise.all([
      request(origin + '/schedule', { headers }),
      request(origin + '/auth/callback', { headers }),
      request(origin + '/manifest.webmanifest', { headers }),
      request(origin + '/sw.js', { headers }),
    ])
    if (
      !(await page.text()).includes('id="root"') ||
      !(await callback.text()).includes('id="root"') ||
      (await manifest.json()).display !== 'standalone' ||
      !(await sw.text()).includes('precache')
    )
      return
    return true
  }
  async function checkBackend() {
    const headers = { Origin: frontend }
    const response = await request(backend + '/healthz', { headers })
    if (
      response.headers.get('access-control-allow-origin') !== frontend ||
      (await response.json()).status !== 'ok'
    )
      throw new Error('Backend is not ready for the production frontend')
    const unauthorized = await request(
      backend + '/api/assistant/quota',
      { method: 'POST', headers },
      [401],
    )
    await unauthorized.body?.cancel()
    return true
  }

  const checkHead = async () => {
    const mainRef = await (await gh('/git/ref/heads/main')).json()
    if (mainRef.object?.sha !== sha)
      throw new Error('A newer main commit exists; release stopped')
  }

  async function renderPolicy() {
    const service = await (await render('')).json()
    if (
      !(service.autoDeploy === 'no' || service.autoDeployTrigger === 'off') ||
      service.serviceDetails?.url !== backend
    )
      throw new Error(
        'Render service or auto-deploy setting does not match production',
      )
    const entries = await (await render('/env-vars?limit=100')).json()
    const direct = new Map<string, string>(
      entries.map(({ envVar }: { envVar: { key: string; value: string } }) => [
        envVar.key,
        envVar.value,
      ]),
    )
    const accessEnv = Object.fromEntries(direct)
    const access = readAssistantAccess(accessEnv)
    const owner = direct.get('ASSISTANT_OWNER_ID')
    if (
      !direct.has('ASSISTANT_ACCESS_MODE') ||
      (access.mode !== 'owner' && access.mode !== 'authenticated') ||
      !owner ||
      productionAccessIssue(access, owner, accessEnv) !== null ||
      direct.get('SCHEDULE_DYNAMIC_IMPORT_ENABLED') !==
        String(env.VITE_SCHEDULE_DYNAMIC_IMPORT_ENABLED === 'true') ||
      (env.VITE_SCHEDULE_DYNAMIC_IMPORT_ENABLED === 'true' &&
        !direct.get('SCHEDULE_DATABASE_URL')) ||
      direct.get('SCHEDULE_AUTO_SYNC_ENABLED') !== 'false'
    )
      throw new Error(
        'Render must use an explicitly enabled assistant access mode, match the approved dynamic import flag and keep its periodic cycle disabled',
      )
  }

  async function renderDeploys() {
    const rows = await (await render('/deploys?limit=20')).json()
    return rows.map(
      ({
        deploy,
      }: {
        deploy: {
          id: string
          status: string
          commit?: { id: string }
          finishedAt?: string
        }
      }) => deploy,
    )
  }
  report('Версия и SHA', candidate.version + ' · ' + sha)
  report('CI', 'OK · обязательная проверка workflow')
  await runRelease(
    {
      async inspect() {
        await checkHead()
        const pulls = await (await gh('/commits/' + sha + '/pulls')).json()
        if (
          !pulls.some(
            (pr: {
              merged_at?: string
              merge_commit_sha?: string
              base?: { ref?: string }
            }) =>
              pr.merged_at &&
              pr.merge_commit_sha === sha &&
              pr.base?.ref === 'main',
          )
        )
          throw new Error(
            'Release SHA must be a merge or squash commit from a PR to main',
          )
        const tags = command('git', [
          'tag',
          '--list',
          'v*',
          '--sort=-version:refname',
        ])
          .trim()
          .split(/\r?\n/)
        if (!versionIsCurrent(candidate.version, tags))
          throw new Error('An existing tag has a higher version')
        previousTag = tags.find(
          (value) =>
            value !== tag &&
            value.startsWith('v') &&
            isReleaseVersion(value.slice(1)),
        )
        const existing = await gh(
          '/git/ref/tags/' + tag,
          'GET',
          undefined,
          [200, 404],
        )
        if (existing.ok) {
          const { object } = await existing.json()
          const actual =
            object.type === 'tag'
              ? (await (await gh('/git/tags/' + object.sha)).json()).object
              : object
          if (actual.type !== 'commit' || actual.sha !== sha)
            throw new Error('Version tag already points to another SHA')
        }
        githubExists = (
          await gh('/releases/tags/' + tag, 'GET', undefined, [200, 404])
        ).ok
        await renderPolicy()
      },
      async stageFrontend() {
        await checkHead()
        return stageVercelFrontend({
          orgId: vercelOrg,
          projectId: vercelProject,
          domain: new URL(frontend).hostname,
          sha,
          read: async (path) => (await vercel(path)).json(),
          build: () => {
            command(
              process.execPath,
              ['node_modules/vite/bin/vite.js', 'build'],
              {
                ...safeEnv,
                ...googleReleaseEnv(env, candidate.version),
                VITE_SUPABASE_URL: supabase,
                VITE_SUPABASE_PUBLISHABLE_KEY: supabaseKey,
                VITE_TURNSTILE_SITE_KEY: turnstileSiteKey,
                VITE_GUEST_DEMO_ENABLED: String(env.VITE_GUEST_DEMO_ENABLED === 'true'),
                VITE_ASSISTANT_API_URL: backend,
                VITE_STAFF_CONSOLE_ENABLED: String(
                  env.VITE_STAFF_CONSOLE_ENABLED === 'true',
                ),
                VITE_SCHEDULE_DYNAMIC_IMPORT_ENABLED: String(
                  env.VITE_SCHEDULE_DYNAMIC_IMPORT_ENABLED === 'true',
                ),
                VITE_PIONEER_ENABLED: String(
                  env.VITE_PIONEER_ENABLED === 'true',
                ),
              },
              180_000,
            )
            writeVercelPrebuilt(
              process.cwd(),
              { projectId: vercelProject, orgId: vercelOrg },
              marker,
              (dist) => {
                checkArtifacts(dist, env)
                const assets = join(dist, 'assets')
                const files = readdirSync(assets).filter((name) =>
                  name.endsWith('.js'),
                )
                if (!files.some((name) => /^admin-.*\.js$/.test(name))) {
                  throw new Error('Production build is missing admin module')
                }
                if (
                  !files.some((name) =>
                    readFileSync(join(assets, name), 'utf8').includes(
                      'achievement_awards',
                    ),
                  )
                ) {
                  throw new Error('Production build is missing Pioneer module')
                }
              },
            )
          },
          deploy: vercelCli,
          verify: async (origin) => {
            await poll(() => checkFrontend(origin, true), 180_000)
          },
        })
      },
      async migrate() {
        await checkHead()
        return withSupabaseWorkdir((directory, eligible) => {
          const dbUrl =
            'postgresql://postgres.' +
            projectRef +
            ':' +
            encodeURIComponent(required('SUPABASE_DB_PASSWORD')) +
            '@' +
            poolerHost +
            ':5432/postgres'

          const cli = [
            'db',
            'push',
            '--remote=' + dbUrl,
            '--skip-vault',
            '--workdir',
            directory,
            '--output-format',
            'json',
          ]

          return reconcileMigrations(
            () =>
              command(
                'node_modules/.bin/supabase',
                [...cli, '--dry-run'],
                supabaseEnv,
                120_000,
                'Supabase CLI dry-run',
              ),
            () =>
              command(
                'node_modules/.bin/supabase',
                [...cli, '--yes'],
                supabaseEnv,
                180_000,
                'Supabase CLI apply migrations',
              ),
            eligible,
            true,
          )
        })
      },
      async deployBackend() {
        await checkHead()
        const rows = await renderDeploys()
        const live = rows.find(
          (item: { status: string }) => item.status === 'live',
        )
        const needsBackend = !previousTag || hasBackendChanges(previousTag, sha)
        if (live && live.commit?.id !== sha && !needsBackend) {
          if (!live.commit?.id || hasBackendChanges(live.commit.id, sha))
            throw new Error(
              'Live Render code is incompatible with this frontend-only release',
            )
          await poll(checkBackend, 180_000)
          return 'Без изменений · ' + live.id
        }
        if (
          rows.some(
            (item: { status: string; commit?: { id: string } }) =>
              renderPending.has(item.status) && item.commit?.id !== sha,
          )
        )
          throw new Error('A different Render deployment is in progress')
        let deploy = rows.find(
          (item: { status: string; commit?: { id: string } }) =>
            item.commit?.id === sha &&
            (item.status === 'live' || renderPending.has(item.status)),
        )
        if (!deploy)
          deploy = await (
            await render('/deploys', 'POST', { commitId: sha }, [201, 202])
          ).json()
        if (!deploy?.id) throw new Error('Render deploy ID is missing')
        const id: string = deploy.id
        report(
          'Render deploy ID',
          'https://dashboard.render.com/web/' + renderId + '/deploys/' + id,
        )
        const terminal = await poll(async () => {
          const status = await (
            await render('/deploys/' + encodeURIComponent(id))
          ).json()
          return renderPending.has(status.status) ? undefined : status
        })
        if (terminal.status !== 'live' || terminal.commit?.id !== sha)
          throw new Error(
            'Render deployment failed or returned a different SHA',
          )
        await poll(checkBackend, 180_000)
        return id + ' · live'
      },
      async compatibility(deployment) {
        await poll(() => checkFrontend(deployment, true), 180_000)
        await poll(checkBackend, 180_000)
      },
      async promote(deployment) {
        await checkHead()
        if (!(await activeMarker(frontend)))
          vercelCli([
            'promote',
            deployment,
            '--yes',
            '--scope',
            'javohir-s-projects6',
          ])
      },
      async smoke() {
        await poll(() => checkFrontend(frontend, false), 180_000)
        await poll(checkBackend, 180_000)
      },
      async githubRelease() {
        await checkHead()
        const sections = {
          features: 'Новые возможности',
          improvements: 'Улучшения',
          fixes: 'Исправления',
        }
        if (!githubExists) {
          const body =
            candidate.summary +
            '\n\n' +
            releaseNoteKinds
              .filter((kind) => candidate.notes[kind].length > 0)
              .map(
                (kind) =>
                  '### ' +
                  sections[kind] +
                  '\n' +
                  candidate.notes[kind].map((line) => '- ' + line).join('\n'),
              )
              .join('\n\n')
          await gh(
            '/releases',
            'POST',
            {
              tag_name: tag,
              target_commitish: sha,
              name: candidate.title,
              prerelease: true,
              body,
            },
            [201],
          )
        }
        return 'https://github.com/' + expectedRepo + '/releases/tag/' + tag
      },
      async publishNotice() {
        await checkHead()
        const url = supabase + '/rest/v1/app_releases'
        const payload = { ...candidate, sha }
        await request(
          url + '?on_conflict=version',
          {
            method: 'POST',
            headers: {
              ...restHeaders,
              Prefer: 'resolution=ignore-duplicates,return=minimal',
            },
            body: JSON.stringify(payload),
          },
          [201],
        )
        const rows = await (
          await request(url + '?select=sha&version=eq.' + candidate.version, {
            headers: restHeaders,
          })
        ).json()
        if (rows[0]?.sha !== sha)
          throw new Error('Published release metadata SHA differs')
      },
    },
    report,
  )
}

await main().catch((error: unknown) => {
  const message =
    error instanceof Error ? error.message : 'Unexpected release failure'
  console.error(message)
  if (env.GITHUB_STEP_SUMMARY)
    appendFileSync(
      env.GITHUB_STEP_SUMMARY,
      '\n**Выпуск остановлен** · ' + message + '\n',
    )
  process.exitCode = 1
})
