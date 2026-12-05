import { createHash } from 'node:crypto'
import { KnowledgeError, type Dataset } from './contract.ts'

const hosts = new Set([
  'mospolytech.ru',
  'help.mospolytech.ru',
  'online.mospolytech.ru',
  'mpunav.ru',
])
const maxBytes = 8 * 1024 * 1024

export interface SourceReview {
  id: string
  url: string
  status: 'first_observation' | 'unchanged' | 'changed' | 'unavailable'
  checkedAt: string
  lastAvailableAt: string | null
  changedAt: string | null
  digest: string | null
  error: string | null
  requiresReview: boolean
  publishedCandidates: string[]
}

async function sourceDigest(url: URL, request: typeof fetch) {
  const response = await request(url, {
    redirect: 'manual',
    signal: AbortSignal.timeout(8_000),
    headers: { Accept: 'text/html, application/pdf, text/plain' },
  })
  const media = response.headers
    .get('content-type')
    ?.split(';')[0]
    ?.trim()
    .toLowerCase()
  if (
    !response.ok ||
    !response.body ||
    !media ||
    !['text/html', 'application/pdf', 'text/plain'].includes(media) ||
    Number(response.headers.get('content-length')) > maxBytes
  ) {
    await response.body?.cancel()
    throw new KnowledgeError(
      !response.ok ? 'http_' + response.status : 'unsupported_source_response',
    )
  }
  const reader = response.body.getReader()
  const sha = createHash('sha256')
  let bytes = 0
  try {
    while (true) {
      const part = await reader.read()
      if (part.done) break
      bytes += part.value.length
      if (bytes > maxBytes)
        throw new KnowledgeError('source_response_too_large')
      sha.update(part.value)
    }
    if (!bytes) throw new KnowledgeError('empty_source_response')
    return sha.digest('hex')
  } finally {
    await reader.cancel().catch(() => undefined)
    reader.releaseLock()
  }
}

export async function reviewOfficialSources(
  dataset: Dataset,
  previous: ReadonlyMap<string, SourceReview>,
  request = fetch,
  now = () => new Date(),
  reviewed: ReadonlyMap<string, { url: string; digest: string }> = new Map(),
) {
  const reports: SourceReview[] = []
  for (const source of dataset.sources) {
    const url = URL.parse(source.url)
    const last = previous.get(source.id)
    const prior = last?.url === source.url ? last : undefined
    const checkedAt = now().toISOString()
    const report: SourceReview = {
      id: source.id,
      url: source.url,
      status: 'unavailable',
      checkedAt,
      lastAvailableAt: prior?.lastAvailableAt ?? null,
      changedAt: prior?.changedAt ?? null,
      digest: prior?.digest ?? null,
      error: null,
      requiresReview: true,
      publishedCandidates: dataset.documents
        .filter((doc) => doc.sourceId === source.id && doc.kind === 'verified')
        .map((doc) => doc.id),
    }
    try {
      if (
        !url ||
        url.protocol !== 'https:' ||
        !hosts.has(url.hostname) ||
        url.username ||
        url.password ||
        url.port
      )
        throw new KnowledgeError('source_not_allowlisted')
      const digest = await sourceDigest(url, request)
      report.status = !prior?.digest
        ? 'first_observation'
        : prior.digest === digest
          ? 'unchanged'
          : 'changed'
      report.digest = digest
      report.lastAvailableAt = checkedAt
      if (report.status === 'changed') report.changedAt = checkedAt
      const approved = reviewed.get(source.id)
      report.requiresReview =
        approved?.url !== source.url || approved.digest !== digest
    } catch (error) {
      report.error =
        error instanceof KnowledgeError
          ? error.message
          : error instanceof Error && error.name === 'TimeoutError'
            ? 'source_timeout'
            : 'source_network_error'
    }
    reports.push(report)
  }
  return reports
}
