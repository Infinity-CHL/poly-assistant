import { lstatSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const privateNames = [
  'SUPABASE_ACCESS_TOKEN',
  'SUPABASE_DB_PASSWORD',
  'SUPABASE_RELEASE_KEY',
  'SUPABASE_SECRET_KEY',
  'RENDER_API_KEY',
  'VERCEL_TOKEN',
  'GIGACHAT_AUTH_KEY',
  'GH_TOKEN',
  'VERCEL_AUTOMATION_BYPASS_SECRET',
  'VAPID_PRIVATE_KEY',
]

export function checkArtifacts(directory: string, env = process.env) {
  const secrets = privateNames.flatMap((name) => {
    const value = env[name]
    return value && value.length >= 12 ? [value] : []
  })
  let checked = 0
  function scan(path: string) {
    for (const name of readdirSync(path)) {
      const file = join(path, name)
      const entry = lstatSync(file)
      if (
        entry.isSymbolicLink() ||
        /^(?:tests?|fixtures|tools|docs|server|ui-kit|persona-lab|test-results|playwright-report)$/i.test(
          name,
        )
      )
        throw new Error('Development artifact in build: ' + name)
      if (entry.isDirectory()) {
        scan(file)
        continue
      }
      if (
        /^(?:\.env(?:$|\.)|.*\.(?:pem|key|map|log|tmp|bak|orig)$)/i.test(name)
      )
        throw new Error('Unexpected private file or source map: ' + name)
      const content = readFileSync(file, 'utf8')
      if (
        /sb_publishable_poly_fixture_only|Ты — Поли, персональный цифровой помощник студентов/.test(
          content,
        )
      )
        throw new Error('Development content in build: ' + name)
      const jwt =
        content.match(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g) ??
        []
      if (
        secrets.some((value) => content.includes(value)) ||
        /sb_secret_[a-z0-9_-]{16,}|-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/i.test(
          content,
        ) ||
        jwt.some((value) =>
          /"role"\s*:\s*"service_role"/.test(
            Buffer.from(value.split('.')[1]!, 'base64url').toString(),
          ),
        )
      )
        throw new Error('Private value in build artifact: ' + name)
      checked++
    }
  }
  scan(directory)
  if (!checked) throw new Error('No build artifacts to check')
  return checked
}

if (process.argv[1]?.endsWith('artifact-check.ts'))
  console.log('Artifacts checked: ' + checkArtifacts(process.argv[2] ?? 'dist'))
