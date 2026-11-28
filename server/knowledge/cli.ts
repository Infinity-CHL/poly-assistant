import { Client } from 'pg'
import { KnowledgeError } from './contract.ts'
import { importKnowledge } from './importer.ts'
import { loadDataset } from './validate.ts'

async function main(args: string[]) {
  const [command, ...publish] = args
  if (command !== 'validate' && command !== 'dry-run' && command !== 'import') {
    throw new KnowledgeError('invalid_command')
  }
  const data = await loadDataset()
  if (command === 'validate') {
    if (publish.length) throw new KnowledgeError('invalid_arguments')
    return {
      sources: data.sources.length,
      verified: data.documents.filter((item) => item.kind === 'verified')
        .length,
      draft: data.documents.filter((item) => item.kind === 'draft').length,
      demo: data.documents.filter((item) => item.kind === 'demo').length,
    }
  }
  const connectionString = process.env.KNOWLEDGE_DATABASE_URL
  if (!connectionString)
    throw new KnowledgeError('knowledge_database_url_required')
  const url = new URL(connectionString)
  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
    url.search ||
    url.hash
  ) {
    throw new KnowledgeError('local_database_required')
  }
  const client = new Client({
    connectionString,
    connectionTimeoutMillis: 5000,
    statement_timeout: 30_000,
  })
  try {
    await client.connect()
    return await importKnowledge(client, data.sources, data.documents, {
      dryRun: command === 'dry-run',
      publish,
    })
  } finally {
    await client.end()
  }
}

try {
  process.stdout.write(
    JSON.stringify(
      { status: 'ok', ...(await main(process.argv.slice(2))) },
      null,
      2,
    ) + '\n',
  )
} catch (error) {
  process.stderr.write(
    JSON.stringify({
      status: 'error',
      code:
        error instanceof KnowledgeError
          ? error.message
          : 'knowledge_command_failed',
    }) + '\n',
  )
  process.exitCode = 1
}
