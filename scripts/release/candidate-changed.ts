import { appendFileSync, readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { isReleaseVersion, compareReleaseVersions } from '../../src/shared/lib/release-version.ts'

export function candidateChanged(previous: unknown, current: unknown, event: string | undefined) {
  if (!isReleaseVersion(current)) throw new Error('Invalid candidate version')
  if (event === 'workflow_dispatch') return true
  if (event !== 'push' || !isReleaseVersion(previous)) throw new Error('Cannot verify previous candidate')
  if (compareReleaseVersions(current, previous) < 0) throw new Error('Candidate version decreased')
  return previous !== current
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const current = JSON.parse(readFileSync('releases/candidate.json', 'utf8')).version
  const event = process.env.EVENT_NAME
  const before = process.env.BEFORE_SHA
  let previous: unknown
  if (event === 'push') {
    if (!before || !/^[a-f0-9]{40}$/.test(before)) throw new Error('Missing previous main SHA')
    previous = JSON.parse(execFileSync('git', ['show', before + ':releases/candidate.json'], { encoding: 'utf8' })).version
  }
  const changed = candidateChanged(previous, current, event)
  const output = process.env.GITHUB_OUTPUT
  if (!output) throw new Error('Missing workflow output path')
  appendFileSync(output, 'changed=' + changed + '\n')
  console.log(changed ? 'Candidate release requested' : 'Candidate version unchanged; publication skipped')
}
