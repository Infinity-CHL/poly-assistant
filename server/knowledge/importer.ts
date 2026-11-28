import { createHash } from 'node:crypto'
import { categories, KnowledgeError, type Card } from './contract.ts'
import { validateDataset } from './validate.ts'

interface Connection {
  query<Row extends Record<string, unknown>>(
    sql: string,
    values?: unknown[],
  ): Promise<{ rows: Row[] }>
}

interface ImportOptions {
  dryRun?: boolean
  publish?: readonly string[]
}

function contentOf(card: Card) {
  const { summary, steps, notes } = card.answer
  return [
    summary,
    ...steps.map((step, index) => index + 1 + '. ' + step),
    ...notes,
  ].join('\n\n')
}

export async function importKnowledge(
  db: Connection,
  rawSources: unknown,
  rawCards: unknown,
  options: ImportOptions = {},
) {
  const data = validateDataset(rawSources, rawCards)
  const approved = new Set(options.publish ?? [])
  const cards = new Map(data.documents.map((card) => [card.id, card]))
  for (const id of approved) {
    if (cards.get(id)?.kind !== 'verified')
      throw new KnowledgeError('publish_requires_verified_document')
  }

  const report = {
    dryRun: options.dryRun ?? false,
    sourcesChanged: 0,
    inserted: 0,
    updated: 0,
    unchanged: 0,
    published: 0,
    protected: 0,
  }
  await db.query('begin')
  try {
    await db.query(
      "select pg_advisory_xact_lock(hashtextextended('poly-assistant:knowledge-import', 0))",
    )
    for (const source of data.sources) {
      const { rows } = await db.query(
        `insert into public.knowledge_sources
           (id,title,url,publisher,purpose,checked_on,availability,reuse_policy)
         values ($1,$2,$3,$4,$5,$6,$7,$8)
         on conflict (id) do update set title=excluded.title,publisher=excluded.publisher,
           purpose=excluded.purpose,checked_on=excluded.checked_on,
           availability=excluded.availability,reuse_policy=excluded.reuse_policy
         where knowledge_sources.url=excluded.url
           and knowledge_sources.checked_on <= excluded.checked_on
           and (knowledge_sources.title,knowledge_sources.publisher,knowledge_sources.purpose,
             knowledge_sources.checked_on,knowledge_sources.availability,knowledge_sources.reuse_policy)
             is distinct from (excluded.title,excluded.publisher,excluded.purpose,
             excluded.checked_on,excluded.availability,excluded.reuse_policy)
         returning id`,
        [
          source.id,
          source.title,
          source.url,
          source.publisher,
          source.purpose,
          source.checkedOn,
          source.availability,
          source.reusePolicy,
        ],
      )
      report.sourcesChanged += rows.length
      const saved = await db.query<{ url: string }>(
        'select url from public.knowledge_sources where id=$1',
        [source.id],
      )
      if (saved.rows[0]?.url !== source.url)
        throw new KnowledgeError('source_url_changed')
    }

    const sourceMap = new Map(data.sources.map((source) => [source.id, source]))
    for (const card of data.documents) {
      const { rows } = await db.query<{
        knowledge_source_id: string | null
        knowledge_verified_on: string | null
        knowledge_review_status: string | null
        knowledge_fingerprint: string | null
        has_publication: boolean
      }>(
        `select knowledge_source_id,knowledge_fingerprint,
           knowledge_verified_on::text,knowledge_review_status,
           published_at is not null as has_publication
         from public.documents where slug=$1 for update`,
        [card.id],
      )
      const existing = rows[0]
      if (existing && !existing.knowledge_source_id)
        throw new KnowledgeError('legacy_document_id_conflict')
      const publish = approved.has(card.id)
      if (publish) {
        const { rows } = await db.query<{ availability: string }>(
          'select availability from public.knowledge_sources where id=$1',
          [card.sourceId],
        )
        if (rows[0]?.availability !== 'available')
          throw new KnowledgeError('publish_requires_available_source')
      }
      const hash = createHash('sha256')
        .update(JSON.stringify(card))
        .digest('hex')
      const same = existing?.knowledge_fingerprint === hash
      if (same && (!publish || existing?.has_publication)) {
        report.unchanged++
        continue
      }
      if (
        existing &&
        ((existing.knowledge_verified_on &&
          existing.knowledge_verified_on > card.checkedOn) ||
          (existing.knowledge_review_status === 'verified' &&
            card.kind !== 'verified') ||
          (existing.has_publication && !publish))
      ) {
        report.protected++
        continue
      }

      const category = card.category.replaceAll('_', '-')
      await db.query(
        'insert into public.document_categories (slug,name) values ($1,$2) on conflict (slug) do nothing',
        [category, categories[card.category]],
      )
      const url = sourceMap.get(card.sourceId)?.url
      await db
        .query(
          `insert into public.documents
           (slug,category_id,title,content,source_url,knowledge_source_id,knowledge_source_section,
            knowledge_question,knowledge_answer,knowledge_keywords,knowledge_alternatives,
            knowledge_verified_on,knowledge_updated_on,knowledge_review_status,knowledge_review_note,
            knowledge_is_demo,knowledge_fingerprint,published_at)
         values ($1,(select id from public.document_categories where slug=$2),$3,$4,$5,$6,$7,
           $8,$9,$10,$11,$12,$13,$14,$15,$16,$17,case when $18::boolean then now() end)
         on conflict (slug) do update set category_id=excluded.category_id,title=excluded.title,
           content=excluded.content,source_url=excluded.source_url,knowledge_source_id=excluded.knowledge_source_id,
           knowledge_source_section=excluded.knowledge_source_section,knowledge_question=excluded.knowledge_question,
           knowledge_answer=excluded.knowledge_answer,knowledge_keywords=excluded.knowledge_keywords,
           knowledge_alternatives=excluded.knowledge_alternatives,knowledge_verified_on=excluded.knowledge_verified_on,
           knowledge_updated_on=excluded.knowledge_updated_on,knowledge_review_status=excluded.knowledge_review_status,
           knowledge_review_note=excluded.knowledge_review_note,knowledge_is_demo=excluded.knowledge_is_demo,
           knowledge_fingerprint=excluded.knowledge_fingerprint,published_at=excluded.published_at
         where documents.knowledge_source_id is not null returning id`,
          [
            card.id,
            category,
            card.title,
            contentOf(card),
            url,
            card.sourceId,
            card.sourceSection,
            card.question,
            card.answer,
            card.keywords,
            card.alternativeQuestions,
            card.checkedOn,
            card.sourceUpdatedOn,
            card.kind === 'verified' ? 'verified' : 'draft',
            card.reviewNote,
            card.kind === 'demo',
            hash,
            publish,
          ],
        )
        .then(({ rows }) => {
          if (!rows.length)
            throw new KnowledgeError('legacy_document_id_conflict')
        })
      if (existing) report.updated++
      else report.inserted++
      if (publish) report.published++
    }
    await db.query(options.dryRun ? 'rollback' : 'commit')
    return report
  } catch (error) {
    await db.query('rollback')
    throw error
  }
}
