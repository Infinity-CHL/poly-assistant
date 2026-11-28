import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import type { Database } from '../../src/shared/api/database.types.ts'
import { readAssistantMetadata } from '../../src/shared/lib/assistant-response.ts'
import { createEngine } from '../../server/ai/engine.ts'
import {
  asksUniversityKnowledge,
  groundKnowledge,
} from '../../server/ai/knowledge/rag.ts'
import { rankKnowledge } from '../../server/ai/knowledge/retrieval.ts'

type Row = Database['public']['Views']['knowledge_documents']['Row']

test('ранжирование ищет справку по перефразированному вопросу и исключает неподтверждённый материал', async () => {
  type SourceFixture = { id: string; title: string; url: string }
  type DocumentFixture = {
    id: string
    title: string
    question: string
    category: string
    keywords: string[]
    alternativeQuestions: string[]
    answer: Row['answer']
    checkedOn: string
    sourceId: string
    sourceSection: string
    sourceUpdatedOn: string | null
    kind: string
  }
  const sources: SourceFixture[] = JSON.parse(
    await readFile(
      new URL('../../docs/knowledge-base/sources.json', import.meta.url),
      'utf8',
    ),
  )
  const cards: DocumentFixture[] = JSON.parse(
    await readFile(
      new URL('../../docs/knowledge-base/documents.json', import.meta.url),
      'utf8',
    ),
  )
  const rows: Row[] = cards.map((card) => {
    const source = sources.find(({ id }) => id === card.sourceId)
    return {
      id: card.id,
      title: card.title,
      question: card.question,
      category: card.category,
      keywords: card.keywords,
      alternative_questions: card.alternativeQuestions,
      answer: card.answer,
      verified_on: card.checkedOn,
      published_at: card.kind === 'verified' ? '2026-11-27T00:00:00Z' : null,
      source_id: source?.id ?? null,
      source_url: source?.url ?? null,
      source_title: source?.title ?? null,
      source_section: card.sourceSection,
      source_updated_on: card.sourceUpdatedOn,
      source_publisher: null,
      search_text: null,
    }
  })
  for (const question of [
    'Как получить справку об обучении?',
    'Где взять справку для работы?',
    'Как подтвердить, что я студент?',
  ]) {
    assert.equal(asksUniversityKnowledge(question), true)
    const matches = rankKnowledge(rows, question)
    assert.equal(matches[0]?.title, 'Справка о статусе обучающегося')
    const context = groundKnowledge(matches)
    assert(context?.metadata.sources[0]?.url.startsWith('https://'))
  }
  assert.equal(asksUniversityKnowledge('Объясни замыкания JavaScript'), false)
  assert.deepEqual(
    rankKnowledge(rows, 'Сколько стоит парковка в Политехе?'),
    [],
  )
})

test('движок передаёт только выбранные сведения и продолжает выдавать фрагменты', async () => {
  const chat = createEngine(
    {
      countTokens: async (_, texts) => texts.map(() => 10),
      async *streamText(_, messages) {
        assert.match(messages.at(-1)?.content ?? '', /проверенная карточка/)
        assert.equal(messages.filter(({ role }) => role === 'system').length, 1)
        yield 'Первый '
        yield 'фрагмент'
      },
    },
    'mock',
    1000,
    300,
  )
  const stream = chat(
    [{ role: 'user', content: 'Вопрос о справке' }],
    new AbortController().signal,
    'проверенная карточка',
  )
  assert.equal((await stream.next()).value, 'Первый ')
  assert.equal((await stream.next()).value, 'фрагмент')
  assert.equal((await stream.next()).done, true)
  assert.deepEqual(
    readAssistantMetadata({
      blocks: [],
      sources: [{ title: 'Университет', url: 'javascript:alert(1)' }],
    })?.sources,
    [],
  )
})
