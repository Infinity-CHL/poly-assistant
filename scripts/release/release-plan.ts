import { createHash } from 'node:crypto'
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  compareReleaseVersions,
  isReleaseVersion,
  parseReleaseNotes,
} from '../../src/shared/lib/release-version.ts'

export const projectRef = 'hstvofipasoatdcechdq'
export const poolerHost = 'aws-1-eu-west-1.pooler.supabase.com'

// The owner waived only the manual HTTPS auto-link scenario for this release.
// The scoped marker still attests to the remaining acceptance requirements.
export function googleAcceptanceAllowed(marker: string | undefined, version: string) {
  return marker === 'gmail-guard-v1' ||
    (version === '0.6.8' && marker === 'gmail-guard-v1-0.6.8-except-manual-auto-link')
}

// Require a prior, independently reviewed database rollout before enabling the UI.
export function googleReleaseEnv(env: NodeJS.ProcessEnv, publishingVersion?: string) {
  const enabled = env.VITE_GOOGLE_OAUTH_ENABLED === 'true'
  if (publishingVersion === '0.6.8' && !enabled)
    throw new Error('The 0.6.8 release notes require Google sign-in')
  if (enabled && (!migrationPlan().applied.includes('20261217123823_google_identity_guard.sql') ||
    !googleAcceptanceAllowed(env.GOOGLE_OAUTH_ACCEPTANCE, readCandidate().version)))
    throw new Error('Google OAuth requires security acceptance and an applied identity guard')
  return {
    VERCEL_ENV: 'production',
    VITE_GOOGLE_OAUTH_ENABLED: String(enabled),
    GOOGLE_OAUTH_ACCEPTANCE: enabled ? env.GOOGLE_OAUTH_ACCEPTANCE! : '',
  }
}

export function migrationPlan() {
  const policy = JSON.parse(
    readFileSync('scripts/release/migrations.json', 'utf8'),
  ) as {
    baselineThrough: string
    eligible: Record<string, string>
    applied: Record<string, string>
    deferred: string[]
  }
  const eligible = Object.keys(policy.eligible)
  const applied = Object.keys(policy.applied)
  const classified = [...eligible, ...applied, ...policy.deferred]
  if (new Set(classified).size !== classified.length)
    throw new Error('Migration has multiple release classifications')
  const files = readdirSync('supabase/migrations')
    .filter((name) => name.endsWith('.sql'))
    .sort()
  const timestamp = (name: string) => name.slice(0, 14)
  if (
    new Set(files.map(timestamp)).size !== files.length ||
    files.some((file) => !/^\d{14}_[a-z0-9_]+\.sql$/.test(file))
  )
    throw new Error('Invalid migration names')
  for (const file of classified) {
    if (!files.includes(file) || timestamp(file) <= policy.baselineThrough)
      throw new Error('Invalid explicit migration policy')
  }
  const staged = files.filter((file) => !policy.deferred.includes(file))
  for (const file of staged) {
    if (timestamp(file) <= policy.baselineThrough) continue
    const sql = readFileSync('supabase/migrations/' + file, 'utf8').replaceAll(
      '\r\n',
      '\n',
    )
    if (
      createHash('sha256').update(sql).digest('hex') !==
      (policy.eligible[file] ?? policy.applied[file])
    )
      throw new Error(
        'Migration requires explicit compatibility review: ' + file,
      )
  }
  if (
    policy.deferred.some((file) => timestamp(file) <= timestamp(staged.at(-1)!))
  )
    throw new Error(
      'Resolve the deferred migration before a later production migration',
    )
  return { staged, eligible, applied }
}

export function withSupabaseWorkdir<T>(
  run: (directory: string, eligible: string[]) => T,
): T {
  const { staged, eligible } = migrationPlan()
  const directory = mkdtempSync(join(tmpdir(), 'poly-approved-sql-'))
  const target = join(directory, 'supabase')
  const migrations = join(target, 'migrations')
  try {
    mkdirSync(migrations, { recursive: true })
    cpSync('supabase/config.jsonc', join(target, 'config.jsonc'))
    cpSync('supabase/templates', join(target, 'templates'), { recursive: true })
    for (const file of staged)
      cpSync(join('supabase/migrations', file), join(migrations, file))
    return run(directory, eligible)
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
}

export function previewMigrations(
  output: string,
  eligible: string[],
  usePooler = false,
) {
  const line = output
    .split(/\r?\n/)
    .reverse()
    .find((entry) => entry.trim().startsWith('{'))

  const result = line ? JSON.parse(line) : null

  const migrations =
    result?.migrations ?? (result?.upToDate === true ? [] : null)
  const seeds = result?.seeds ?? (result?.upToDate === true ? [] : null)
  const roles = result?.roles ?? (result?.upToDate === true ? [] : null)

  const targetValid = usePooler
    ? result?.target?.kind === 'db-url' &&
      result.target.host === poolerHost &&
      result.target.port === 5432
    : result?.target?.project_ref === projectRef &&
      result.target.environment === 'production'

  if (
    result?.dryRun !== true ||
    !targetValid ||
    !Array.isArray(migrations) ||
    !Array.isArray(seeds) ||
    seeds.length ||
    !Array.isArray(roles) ||
    roles.length ||
    new Set(migrations).size !== migrations.length ||
    migrations.some((name: string) => !eligible.includes(name))
  )
    throw new Error(
      'Unexpected target, history or unapproved production migrations',
    )

  return migrations as string[]
}

export function reconcileMigrations(
  dryRun: () => string,
  apply: () => void,
  eligible: string[],
  usePooler = false,
) {
  // Applied history files are staged for CLI comparison but never eligible.
  const preview = () => previewMigrations(dryRun(), eligible, usePooler)
  const pending = preview()
  if (pending.length) apply()
  if (preview().length) throw new Error('Migration history did not converge')
  return pending
}

export function readCandidate() {
  const json = (path: string) => JSON.parse(readFileSync(path, 'utf8'))
  const candidate = json('releases/candidate.json')
  const lock = json('package-lock.json')
  const unreleased = readFileSync('CHANGELOG.md', 'utf8')
    .split(/^## /m)
    .find((section) => section.startsWith('В разработке'))
  if (
    !isReleaseVersion(candidate.version) ||
    json('package.json').version !== candidate.version ||
    lock.version !== candidate.version ||
    lock.packages?.['']?.version !== candidate.version ||
    candidate.beta !== true ||
    !unreleased?.includes('Кандидат ' + candidate.version + ' Beta') ||
    typeof candidate.title !== 'string' ||
    !candidate.title.trim() ||
    candidate.title.length > 120 ||
    typeof candidate.summary !== 'string' ||
    !candidate.summary.trim() ||
    candidate.summary.length > 280 ||
    !parseReleaseNotes(candidate.notes)
  )
    throw new Error('Release candidate and npm versions must match')
  return {
    version: candidate.version,
    title: candidate.title as string,
    summary: candidate.summary as string,
    notes: parseReleaseNotes(candidate.notes)!,
    beta: true,
  }
}

export function backendChanged(paths: string[]) {
  return paths.some((path) =>
    /^(server\/|src\/shared\/(?:lib|api)\/|src\/entities\/(?:campus\/model|task\/model|schedule\/(?:model|api\/reader)|knowledge\/(?:model|api\/reader))|render\.yaml$|package(?:-lock)?\.json$)/.test(
      path,
    ),
  )
}

export function withoutPackageVersion(content: string) {
  const json = JSON.parse(content)
  delete json.version
  if (json.packages?.['']) delete json.packages[''].version
  return JSON.stringify(json)
}

export function versionIsCurrent(version: string, tags: string[]) {
  return tags.every(
    (tag) =>
      !isReleaseVersion(tag.slice(1)) ||
      compareReleaseVersions(tag.slice(1), version) <= 0,
  )
}
