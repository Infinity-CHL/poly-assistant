import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { stripVTControlCharacters } from 'node:util'

export const vercelCliVersion = '48.12.0'

export function cliFailureDetails(output: string, env: NodeJS.ProcessEnv) {
  let safe = stripVTControlCharacters(output).replace(
    /[\p{Cc}\p{Cf}]/gu,
    (character) => (character === '\n' || character === '\t' ? character : ''),
  )
  const secrets = Object.entries(env)
    .filter(([name]) =>
      /TOKEN|(?:^|_)KEY|PASSWORD|SECRET|CREDENTIAL|AUTH|DATABASE_URL/i.test(
        name,
      ),
    )
    .flatMap(([, value]) => (value?.trim() ? [value, value.trim()] : []))
    .sort((a, b) => b.length - a.length)
  for (const secret of new Set(secrets)) {
    const encoded = encodeURIComponent(secret)
    for (const form of new Set([
      secret,
      encoded,
      encoded.replace(/%[0-9A-F]{2}/g, (part) => part.toLowerCase()),
      JSON.stringify(secret).slice(1, -1),
      Buffer.from(secret).toString('base64'),
      Buffer.from(secret).toString('base64url'),
    ]))
      safe = safe.replaceAll(form, '[REDACTED]')
  }
  safe = safe
    .replace(/(^|[\s"'])([a-z][a-z0-9+.-]*:\/\/)[^/\s@]+@/gi, '$1$2[REDACTED]@')
    .replace(
      /(\b[a-z][a-z0-9+.-]*:\/\/[^\s"'<>?#]+)\?[^\s"'<>]+/gi,
      '$1?[REDACTED]',
    )
    .replace(/\b(Bearer|Basic)[ \t]+[^\s"',;]+/gi, '$1 [REDACTED]')
    .replace(
      /((?:--token(?:=|\s+)|\b[\w.-]*(?:token|secret|password|authorization|apikey|api[_-]key|cookie|_auth)[\w.-]*["']?\s*[:=]\s*))(?:"[^"\n]*"|'[^'\n]*'|[^\s,;]+)/gi,
      '$1[REDACTED]',
    )
    .replace(
      /\b(?:eyJ[\w-]+\.[\w-]+\.[\w-]+|sb_secret_[\w-]+|gh[pousr]_[\w]+|github_pat_[\w]+)\b/g,
      '[REDACTED]',
    )
    .replace(
      /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----[\s\S]*?(?:-----END (?:[A-Z]+ )*PRIVATE KEY-----|$)/g,
      '[REDACTED]',
    )
  return safe
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(-12)
    .join(' | ')
    .replaceAll('::', ': :')
    .slice(0, 1800)
}

type VercelProject = { orgId: string; projectId: string }

export function writeVercelPrebuilt(
  root: string,
  project: VercelProject,
  marker: { sha: string; version: string },
  scan: (directory: string) => void,
) {
  const dist = join(root, 'dist')
  const output = join(root, '.vercel/output')
  const config = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8'))
  if (!Array.isArray(config.routes))
    throw new Error('Vercel SPA routes are missing')
  for (const asset of ['index.html', 'sw.js', 'manifest.webmanifest'])
    if (!readFileSync(join(dist, asset)).length)
      throw new Error('Empty Vercel artifact: ' + asset)
  writeFileSync(join(dist, 'release-build.json'), JSON.stringify(marker))
  scan(dist)
  mkdirSync(output, { recursive: true })
  writeFileSync(join(root, '.vercel/project.json'), JSON.stringify(project))
  writeFileSync(
    join(output, 'builds.json'),
    JSON.stringify({ target: 'production', builds: [] }),
  )
  writeFileSync(
    join(output, 'config.json'),
    JSON.stringify({
      version: 3,
      routes: [
        {
          src: '/release-build\\.json',
          headers: { 'Cache-Control': 'no-store' },
          continue: true,
        },
        ...config.routes,
      ],
    }),
  )
  cpSync(dist, join(output, 'static'), { recursive: true })
}

type VercelDeployment = {
  meta?: { releaseSha?: string }
  projectId?: string
  readyState?: string
  state?: string
  target?: string
  url?: string | null
}

type StageOptions = VercelProject & {
  domain: string
  sha: string
  read: (path: string) => Promise<unknown>
  verify: (origin: string) => Promise<void>
  build: () => void
  deploy: (args: string[]) => string
}

function deploymentOrigin(value: string) {
  if (!/^https:\/\/[a-z0-9-]+\.vercel\.app\/?$/i.test(value))
    throw new Error('Vercel CLI did not return a valid deployment URL')
  return new URL(value).origin
}

export async function stageVercelFrontend(options: StageOptions) {
  const { projectId, orgId, domain, sha, read, verify, build, deploy } = options
  if (!/^prj_[\w-]+$/.test(projectId) || !/^[\w-]+$/.test(orgId))
    throw new Error(
      'Use VERCEL_ORG_ID and VERCEL_PROJECT_ID from the linked project.json',
    )
  const teamScope: Record<string, string> = orgId.startsWith('team_')
    ? { teamId: orgId }
    : {}
  const domainQuery = new URLSearchParams(teamScope).toString()
  const linked = (await read(
    '/v9/projects/' +
      projectId +
      '/domains/' +
      domain +
      (domainQuery ? '?' + domainQuery : ''),
  )) as {
    projectId?: string
    verified?: boolean
    name?: string
    gitBranch?: string
    redirect?: string
  }
  if (
    linked?.projectId !== projectId ||
    linked.name !== domain ||
    !linked.verified ||
    linked.gitBranch ||
    linked.redirect
  )
    throw new Error(
      'Configured Vercel project does not own the verified production domain',
    )

  const query = new URLSearchParams({
    ...teamScope,
    projectId,
    target: 'production',
    limit: '20',
    'meta-releaseSha': sha,
  })
  const { deployments } = (await read('/v7/deployments?' + query)) as {
    deployments?: VercelDeployment[]
  }
  if (!Array.isArray(deployments))
    throw new Error('Unexpected Vercel deployment list')
  const existing = deployments.find(
    (item) =>
      item.meta?.releaseSha === sha &&
      item.projectId === projectId &&
      item.target === 'production' &&
      ['READY', 'BUILDING', 'QUEUED', 'INITIALIZING'].includes(
        item.readyState ?? item.state ?? '',
      ),
  )
  if (existing && !existing.url)
    throw new Error(
      'Vercel candidate is still uploading. Retry this workflow after upload completes.',
    )
  let origin: string
  if (existing?.url) {
    origin = deploymentOrigin('https://' + existing.url)
  } else {
    build()
    const output = deploy([
      'deploy',
      '--prebuilt',
      '--prod',
      '--skip-domain',
      '--yes',
      '--archive=tgz',
      '--meta',
      'releaseSha=' + sha,
    ])
    const url = stripVTControlCharacters(output)
      .split(/\r?\n/)
      .map((line) => line.trim())
      .findLast((line) => /^https:\/\/[a-z0-9-]+\.vercel\.app\/?$/i.test(line))
    origin = deploymentOrigin(url ?? '')
  }
  if (new URL(origin).hostname === domain)
    throw new Error('Expected the immutable staging deployment URL')
  await verify(origin)
  return origin
}
