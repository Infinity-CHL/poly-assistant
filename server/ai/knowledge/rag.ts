import { createClient } from '@supabase/supabase-js'
import type { Database } from '../../../src/shared/api/database.types.ts'
import type { AssistantMetadata } from '../../../src/shared/lib/assistant-response.ts'
import { createKnowledgeReader } from '../../../src/entities/knowledge/api/reader.ts'
import {
  enrollmentQuery,
  knowledgeQuery,
  knowledgeReviewDue,
  scanKnowledgeCatalog,
  normalize,
  rankKnowledge,
  verifiedDocument,
} from './retrieval.ts'

export interface KnowledgeGrounding {
  metadata: AssistantMetadata
  text: string
}

const topic =
  /справк|общежити|стипенди|студенческ.{0,12}билет|деканат|академическ.{0,12}отпуск|пересдач|воинск.{0,12}уч[её]т|учебн.{0,12}процедур|дубликат|диплом|зач[её]тн.{0,10}книжк|техподдерж|карточк.{0,12}студент|лмс|lms|сдо|мфц|уч[её]тн.{0,8}запис|тьютор|график.{0,15}учеб|университетск.{0,15}сервис|личн.{0,8}кабинет|электронн.{0,8}почт|политех|университет/u

export function asksUniversityKnowledge(query: string) {
  const text = normalize(query)
  return knowledgeQuery(query) !== query || /\b(?:enrol(?:l)?ment certificate|proof of enrol(?:l)?ment|student id card|academic leave|student portal|university dormitory)\b/u.test(text) || topic.test(text) || /(?:подтвер|доказ).*(?:студент|обуч)/u.test(text)
}

function reviewNotice(docs: ReturnType<typeof rankKnowledge>, language: 'ru' | 'en', now: Date) {
  return docs.some((doc) => knowledgeReviewDue(doc.source.verifiedOn, now))
    ? language === 'en'
      ? 'Some guides have not been reviewed in the last 90 days. Check the official source for current details.'
      : 'Некоторые инструкции не проверялись последние 90 дней. Уточни актуальные условия в официальном источнике.'
    : ''
}

export function groundKnowledge(
  docs: ReturnType<typeof rankKnowledge>,
  language: 'ru' | 'en' = 'ru',
  now = new Date(),
): KnowledgeGrounding | undefined {
  const best = docs.slice(0, 2)
  const first = best[0]
  if (!first) return undefined

  return {
    text: [
      language === 'en'
        ? best.length === 1
          ? 'I found a verified university guide. Open the card for the original instructions and official source.'
          : 'I found several relevant guides. Which one do you need?'
        : best.length === 1
        ? first.summary + ' Подробности — в карточке.'
        : 'Нашлось несколько подходящих инструкций. Уточни, какая нужна.',
      reviewNotice(best, language, now),
    ].filter(Boolean).join('\n\n'),
    metadata: {
      blocks: best.map((document) => ({
        type: 'document',
        title: document.title,
        summary: document.summary,
        items: document.steps.map((step) => ({ title: step })),
        href: '/documents',
      })),
      sources: [
        ...new Map(
          best.map((document) => [
            document.source.url + '#' + document.source.verifiedOn,
            document.source,
          ]),
        ).values(),
      ],
      context: {
        topic: 'document',
        document: best.length === 1 ? best[0]?.id : undefined,
        documentIds: best.map((doc) => doc.id),
      },
    },
  }
}

function answerFromDocument(
  document: NonNullable<ReturnType<typeof verifiedDocument>>,
  query: string,
  language: 'ru' | 'en' = 'ru',
): KnowledgeGrounding | undefined {
  const ground = groundKnowledge([document], language)
  if (!ground || language === 'en') return ground
  const steps = document.steps
  const ordering = /заказать|оформить|подать/u.test(normalize(query))
  const options = ordering
    ? steps.filter((step) =>
        /заказ|оформ|под(ай|ач)|кабинет/u.test(normalize(step)),
      )
    : []
  const body = options.length ? options : steps
  return {
    ...ground,
    text: [
      document.summary,
      body.length ? body.map((step) => '- ' + step).join('\n') : '',
      ...document.notes,
      reviewNotice([document], language, new Date()),
    ]
      .filter(Boolean)
      .join('\n\n'),
  }
}

export function createKnowledgeRetrieval(url: URL, publishableKey: string) {
  return async function (
    token: string,
    query: string,
    signal: AbortSignal,
    reference?: { id?: string; title?: string },
    language: 'ru' | 'en' = 'ru',
  ) {
    const client = createClient<Database>(url.href, publishableKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
      accessToken: async () => token,
      db: { retry: false },
    })
    const readSignal = AbortSignal.any([signal, AbortSignal.timeout(6_000)])
    const reader = createKnowledgeReader(client, readSignal)
    const rows = reference?.id
      ? [await reader.byId(reference.id)]
      : await scanKnowledgeCatalog((offset, limit) => reader.list({ offset, limit }), readSignal)
    readSignal.throwIfAborted()
    if (!reference) {
      const ranked = rankKnowledge(
        rows.filter((row) => row !== null),
        query,
      )
      const canonical =
        knowledgeQuery(query) === enrollmentQuery &&
        ranked.find((doc) => doc.id === 'enrollment-certificate')
      return canonical
        ? answerFromDocument(canonical, query, language)
        : groundKnowledge(ranked, language)
    }
    const matches = rows.flatMap((row) => {
      if (!row || (reference.title && row.title !== reference.title)) return []
      const doc = verifiedDocument(row)
      return doc ? [doc] : []
    })
    const document = matches.length === 1 ? matches[0] : undefined
    return document ? answerFromDocument(document, query, language) : undefined
  }
}
