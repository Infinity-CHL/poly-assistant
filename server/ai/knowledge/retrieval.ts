import {
  object,
  verifiedHttps,
} from '../../../src/shared/lib/assistant-response.ts'
import type { Database } from '../../../src/shared/api/database.types.ts'

type Document = Database['public']['Views']['knowledge_documents']['Row']
const stop = new Set(
  'как что где какой какие мне мой нужно можно для чтобы или это про если кто взять получить делать нужно сколько стоит университета университет'.split(
    ' ',
  ),
)

export function normalize(value: string) {
  return value.normalize('NFKC').toLocaleLowerCase('ru').replaceAll('ё', 'е')
}

function terms(value: string) {
  return [
    ...new Set(
      (normalize(value).match(/[\p{L}\p{N}]+/gu) ?? []).filter(
        (term) =>
          term.length > 2 &&
          !stop.has(term) &&
          !/^(?:политех|университет)/.test(term),
      ),
    ),
  ]
}

export function knowledgeQuery(value: string) {
  const plain = normalize(value)
  if (/\b(?:enrol(?:l)?ment certificate|proof of enrol(?:l)?ment)\b/u.test(plain)) return 'справка об обучении статус обучающегося'
  if (
    !/прослушан|дисциплин|социальн|вызов/u.test(plain) &&
    /справк.*(?:учеб|обуч|работ|университет)|(?:подтвер|доказ).*(?:студент|обуч)/u.test(
      plain,
    )
  )
    return 'справка об обучении статус обучающегося'
  return value
}

function content(document: Document) {
  const answer = object(document.answer)
  return {
    summary:
      typeof answer.summary === 'string' ? answer.summary.slice(0, 600) : '',
    steps: Array.isArray(answer.steps)
      ? answer.steps
          .filter((item): item is string => typeof item === 'string')
          .slice(0, 6)
          .map((item) => item.slice(0, 400))
      : [],
    notes: Array.isArray(answer.notes)
      ? answer.notes
          .filter((item): item is string => typeof item === 'string')
          .slice(0, 4)
          .map((item) => item.slice(0, 400))
      : [],
  }
}

export function verifiedDocument(row: Document) {
  const url = row.source_url && verifiedHttps(row.source_url)
  if (
    !row.id ||
    !row.title ||
    !row.verified_on ||
    !row.published_at ||
    !row.source_id ||
    !row.source_title ||
    !url
  )
    return undefined
  const answer = content(row)
  if (!answer.summary) return undefined
  return {
    id: row.id,
    title: row.title,
    category: row.category,
    ...answer,
    source: { title: row.source_title, url, verifiedOn: row.verified_on },
  }
}

export function rankKnowledge(
  rows: readonly Document[],
  query: string,
  fullTextIds = new Set<string>(),
) {
  const wanted = terms(knowledgeQuery(query)).slice(0, 16)
  if (!wanted.length) return []
  return rows
    .flatMap((row) => {
      const document = verifiedDocument(row)
      if (!document) return []
      const names = terms(
        [
          row.title,
          row.question,
          row.category,
          ...(row.keywords ?? []),
          ...(row.alternative_questions ?? []),
        ].join(' '),
      )
      const body = normalize(
        [document.summary, ...document.steps, ...document.notes].join(' '),
      )
      const hits = wanted.filter((word) =>
        names.some(
          (name) =>
            name === word ||
            (word.length >= 5 && name.startsWith(word.slice(0, -2))),
        ),
      )
      const score =
        hits.length * 4 +
        wanted.filter(
          (word) => word.length >= 5 && body.includes(word.slice(0, -2)),
        ).length +
        (fullTextIds.has(document.id) ? 4 : 0)
      return score >= 4 ? [{ document, score }] : []
    })
    .sort(
      (a, b) => b.score - a.score || a.document.id.localeCompare(b.document.id),
    )
    .filter(
      (item, index, ranked) =>
        index === 0 || item.score >= (ranked[0]?.score ?? 0) * 0.65,
    )
    .slice(0, 3)
    .map(({ document }) => document)
}
