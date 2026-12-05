import { appendFile, open, readFile, stat, unlink } from 'node:fs/promises'
import { KnowledgeError } from './contract.ts'
import { loadDataset } from './validate.ts'
import { reviewOfficialSources, type SourceReview } from './source-review.ts'

async function readPrevious(journal: string) {
  const previous = new Map<string, SourceReview>()
  const size = await stat(journal).then(
    (entry) => entry.size,
    (error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return 0
      throw error
    },
  )
  if (!size) return previous
  if (size > 16 * 1024 * 1024)
    throw new KnowledgeError('rotate_source_review_journal')
  for (const line of (await readFile(journal, 'utf8')).trimEnd().split('\n')) {
    const entry = JSON.parse(line) as { reports: SourceReview[] }
    for (const report of entry.reports) previous.set(report.id, report)
  }
  return previous
}

async function readApproval(file: string | undefined) {
  const approved = new Map<string, { url: string; digest: string }>()
  if (!file) return approved
  if ((await stat(file)).size > 128 * 1024)
    throw new KnowledgeError('invalid_source_review_approval')
  const rows: unknown = JSON.parse(await readFile(file, 'utf8'))
  if (!Array.isArray(rows) || rows.length > 200)
    throw new KnowledgeError('invalid_source_review_approval')
  for (const row of rows) {
    if (
      !row ||
      typeof row.id !== 'string' ||
      typeof row.url !== 'string' ||
      typeof row.digest !== 'string' ||
      !/^[0-9a-f]{64}$/.test(row.digest) ||
      approved.has(row.id)
    )
      throw new KnowledgeError('invalid_source_review_approval')
    approved.set(row.id, { url: row.url, digest: row.digest })
  }
  return approved
}

async function main(journal: string, approval: string | undefined) {
  const lockPath = journal + '.lock'
  const lock = await open(lockPath, 'wx', 0o600)
  try {
    const reports = await reviewOfficialSources(
      await loadDataset(),
      await readPrevious(journal),
      undefined,
      undefined,
      await readApproval(approval),
    )
    await appendFile(journal, JSON.stringify({ reports }) + '\n', {
      mode: 0o600,
    })
    console.log(
      JSON.stringify({
        sources: reports.length,
        requiresReview: reports.filter((report) => report.requiresReview)
          .length,
        unavailable: reports.filter((report) => report.status === 'unavailable')
          .length,
      }),
    )
  } finally {
    await lock.close()
    await unlink(lockPath)
  }
}

try {
  const [journal, approval, ...rest] = process.argv.slice(2)
  if (!journal?.endsWith('.jsonl') || rest.length)
    throw new KnowledgeError('source_review_journal_required')
  await main(journal, approval)
} catch (error) {
  console.error(
    error instanceof KnowledgeError ? error.message : 'source_review_failed',
  )
  process.exitCode = 1
}
