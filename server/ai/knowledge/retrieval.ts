import {
  object,
  verifiedHttps,
} from '../../../src/shared/lib/assistant-response.ts'
import type { Database } from '../../../src/shared/api/database.types.ts'
import { validCalendarDate, validTimestamp } from '../../../src/shared/lib/data-validation.ts'

type Document = Database['public']['Views']['knowledge_documents']['Row']
const stop = new Set(
  'как что где какой какие мне мой нужно можно для чтобы или это про если кто взять получить делать нужно сколько стоит университета университет the what where when which how can could would should does about with from have need get find please for and your you student'.split(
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

export const enrollmentQuery = 'справка об обучении статус обучающегося'

export function ambiguousStudyCertificate(value: string) {
  const plain = normalize(value)
  return /справк\p{L}*\s+об\s+обучени|\b(?:student|study) certificate\b/u.test(plain) &&
    !/статус|подтвер|прослушан|дисциплин|предмет|работ|социальн|вызов|\b(?:status|enrolment|enrollment|courses|subjects)\b/u.test(plain)
}

// Search aliases point to topics in the verified catalog. They do not
// translate or generate the official instructions themselves.
const englishAliases: readonly [RegExp, string][] = [
  [/\b(?:certificate (?:of |listing |showing )?(?:courses|subjects) (?:taken|completed)|certificate listing (?:courses|subjects)|record of (?:courses|subjects) (?:taken|completed))\b/u, 'справка о прослушанных дисциплинах перечень предметов'],
  [/\b(?:enrol(?:l)?ment certificate|proof of enrol(?:l)?ment|student status certificate)\b/u, enrollmentQuery],
  [/\b(?:return|resume|end|finish).{0,30}academic leave\b/u, 'выход из академического отпуска'],
  [/\bacademic leave\b/u, 'заявление академический отпуск'],
  [/\b(?:dormitory|dorm|student housing)\b.{0,30}\b(?:cost|fee|rent|payment|price)s?\b|\b(?:cost|fee|rent|payment|price)s?\b.{0,30}\b(?:dormitory|dorm|student housing)\b/u, 'стоимость проживания в общежитии оплата'],
  [/\b(?:apply|application|move in|check in)\b.{0,35}\b(?:dormitory|dorm|student housing)\b|\b(?:dormitory|dorm|student housing)\b.{0,35}\b(?:apply|application|move in|check in)\b/u, 'заявление на общежитие заселение'],
  [/\b(?:student portal|student account)\b.{0,35}\b(?:password|recover|reset)\b|\b(?:password|recover|reset)\b.{0,35}\b(?:student portal|student account)\b/u, 'восстановление доступа личный кабинет пароль'],
  [/\bstudent portal\b/u, 'доступ в личный кабинет'],
  [/\b(?:digital student id|student id card)\b/u, 'электронный студенческий билет'],
  [/\bacademic tutor\b/u, 'академический тьютор'],
  [/\b(?:exam retakes?|retake (?:an? )?exam)\b/u, 'информация о пересдачах аттестация'],
  [/\b(?:technical support|help desk)\b/u, 'заявка в техподдержку ошибка'],
]

export function knowledgeQuery(value: string) {
  const plain = normalize(value)
  const alias = englishAliases.find(([pattern]) => pattern.test(plain))
  if (alias) return alias[1]
  if (
    !ambiguousStudyCertificate(value) &&
    !/прослушан|дисциплин|социальн|вызов/u.test(plain) &&
    /справк.*(?:учеб|обуч|работ|университет)|(?:подтвер|доказ).*(?:студент|обуч)/u.test(
      plain,
    )
  )
    return enrollmentQuery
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
    !validCalendarDate(row.verified_on) ||
    !validTimestamp(row.published_at) ||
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

export async function scanKnowledgeCatalog<T>(
  read: (offset: number, limit: number) => Promise<readonly T[]>,
  signal: AbortSignal,
): Promise<T[]> {
  const rows: T[] = []
  const pageSize = 100
  const maxRows = 500
  for (let offset = 0; offset < maxRows; offset += pageSize) {
    signal.throwIfAborted()
    const page = await read(offset, pageSize)
    signal.throwIfAborted()
    if (page.length > pageSize) throw new RangeError('Invalid knowledge page')
    rows.push(...page)
    if (page.length < pageSize) return rows
  }
  signal.throwIfAborted()
  const extra = await read(maxRows, 1)
  signal.throwIfAborted()
  if (extra.length) throw new RangeError('Knowledge catalog exceeds scan budget')
  return rows
}

export function knowledgeReviewDue(verifiedOn: string, now: Date, reviewDays = 90) {
  if (!validCalendarDate(verifiedOn) || !Number.isFinite(now.getTime())) return true
  // Review age is an editorial signal, not proof that the source has changed.
  return now.getTime() - Date.parse(verifiedOn + 'T00:00:00Z') >= reviewDays * 86_400_000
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
      const primary = terms([row.title, row.question].join(' '))
      const aliases = terms([
        ...(row.keywords ?? []), ...(row.alternative_questions ?? []),
      ].join(' '))
      const body = terms([document.summary, ...document.steps, ...document.notes].join(' '))
      const weight = (word: string, names: string[], exact: number, prefix: number) => {
        if (names.includes(word)) return exact
        return word.length >= 5 && names.some((name) => name.startsWith(word.slice(0, -2))) ? prefix : 0
      }
      let hits = 0
      let score = 0
      for (const word of wanted) {
        const evidence = Math.max(weight(word, primary, 7, 4), weight(word, aliases, 5, 3))
        if (evidence) hits++
        score += evidence + weight(word, body, 1, 1)
      }
      // A category label or full-text hit alone is insufficient to identify
      // a guide. Avoid presenting a generic category as an answer.
      if (!hits) return []
      if (wanted.length >= 3 && hits === 1 && score < 9) return []
      if (fullTextIds.has(document.id)) score += 2
      return [{ document, score }]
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
