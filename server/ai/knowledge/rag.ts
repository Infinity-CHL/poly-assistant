import { createClient } from '@supabase/supabase-js'
import type { Database } from '../../../src/shared/api/database.types.ts'
import type { AssistantMetadata } from '../../../src/shared/lib/assistant-response.ts'
import { createKnowledgeReader } from '../../../src/entities/knowledge/api/reader.ts'
import { normalize, rankKnowledge } from './retrieval.ts'

export interface KnowledgeGrounding {
  evidence: string
  metadata: AssistantMetadata
}

const topic =
  /справк|общежити|стипенди|студенческ.{0,12}билет|деканат|академическ.{0,12}отпуск|пересдач|воинск.{0,12}уч[её]т|учебн.{0,12}процедур|дубликат|диплом|зач[её]тн.{0,10}книжк|техподдерж|карточк.{0,12}студент|лмс|lms|сдо|мфц|уч[её]тн.{0,8}запис|тьютор|график.{0,15}учеб|университетск.{0,15}сервис|личн.{0,8}кабинет|электронн.{0,8}почт|политех|университет/u

export function asksUniversityKnowledge(query: string) {
  const text = normalize(query)
  return topic.test(text) || /(?:подтвер|доказ).*(?:студент|обуч)/u.test(text)
}

export function groundKnowledge(
  docs: ReturnType<typeof rankKnowledge>,
): KnowledgeGrounding | undefined {
  const best = docs.slice(0, 2)
  if (!best.length) return undefined

  return {
    evidence: JSON.stringify(best),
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
      context: {},
    },
  }
}

export function createKnowledgeRetrieval(url: URL, publishableKey: string) {
  return async function (token: string, query: string, signal: AbortSignal) {
    const client = createClient<Database>(url.href, publishableKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
      accessToken: async () => token,
      db: { retry: false },
    })
    const rows = await createKnowledgeReader(client, signal).list({
      limit: 100,
    })
    return groundKnowledge(rankKnowledge(rows, query))
  }
}
