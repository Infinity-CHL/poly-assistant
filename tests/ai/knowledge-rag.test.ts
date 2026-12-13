import { internationalGuides } from '../../src/shared/lib/international-guides.ts'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import type { Database } from '../../src/shared/api/database.types.ts'
import { readAssistantMetadata } from '../../src/shared/lib/assistant-response.ts'
import { createEngine } from '../../server/ai/engine.ts'
import {
  asksUniversityKnowledge,
  groundKnowledge,
  createKnowledgeRetrieval,
  internationalFollowUp,
} from '../../server/ai/knowledge/rag.ts'
import { rankKnowledge } from '../../server/ai/knowledge/retrieval.ts'
import { englishKnowledgeEntry } from '../../src/entities/knowledge/model/english-catalog.ts'
import { isInsuranceSearch, matchesDocument } from '../../src/entities/knowledge/model/search.ts'

type Row = Database['public']['Views']['knowledge_documents']['Row']

test('all 33 published guides have translated content; bilingual search handles common address queries', async () => {
  const rows = (await catalog()).filter((row) => row.id !== 'student-id-unified-date' && row.id !== 'dorm-single-payment-channel')
  assert.equal(rows.length, 33)
  for (const row of rows) {
    const english = englishKnowledgeEntry(row.id, row.verified_on)
    assert(english?.title && english.question && english.answer.summary && english.answer.steps.length, row.id ?? undefined)
  }
  const campus = rows.find((row) => row.id === 'campus-address')!
  for (const query of ['Campuses', 'Address', 'Adress', 'адреса', 'корпуса']) assert(matchesDocument(campus, query), query)
  assert(rows.filter((row) => matchesDocument(row, 'Student Certificate')).some((row) => row.id === 'enrollment-certificate'))
  assert(isInsuranceSearch('Страховой полис'))
  assert(isInsuranceSearch('health insurance'))
  assert.equal(englishKnowledgeEntry('campus-address', '2026-12-12'), undefined)
})

async function catalog() {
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
  return rows
}

test('ранжирование ищет справку по перефразированному вопросу и исключает неподтверждённый материал', async () => {
  const rows = await catalog()
  for (const question of [
    'Как получить справку, чтобы подтвердить свой статус обучающегося?',
    'Где взять справку для работы?',
    'Как подтвердить, что я студент?',
  ]) {
    assert.equal(asksUniversityKnowledge(question), true)
    const matches = rankKnowledge(rows, question)
    assert.equal(matches[0]?.title, 'Справка о статусе обучающегося')
    const context = groundKnowledge(matches)
    assert(context?.metadata.sources[0]?.url.startsWith('https://'))
    assert(context?.text)
    assert.doesNotMatch(context.text, /Госуслуг/)
  }
  assert.equal(asksUniversityKnowledge('Объясни замыкания JavaScript'), false)
  assert.deepEqual(
    rankKnowledge(rows, 'Сколько стоит парковка в Политехе?'),
    [],
  )
})

test('движок продолжает выдавать фрагменты для общего вопроса', async () => {
  const chat = createEngine(
    {
      async *streamText(_, messages) {
        assert.match(messages.at(-1)?.content ?? '', /Объясни двоичный поиск/)
        assert.equal(messages.filter(({ role }) => role === 'system').length, 1)
        yield 'Первый '
        yield 'фрагмент'
      },
    },
    'mock',
    12288,
    300,
  )
  const stream = chat(
    [{ role: 'user', content: 'Объясни двоичный поиск' }],
    new AbortController().signal,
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

test('QA-005: сравнение независимо находит обе опубликованные справки и объясняет их назначение', async (t) => {
  const rows = await catalog()
  t.mock.method(globalThis, 'fetch', async () => Response.json(rows))
  const retrieve = createKnowledgeRetrieval(
    new URL('https://knowledge.example.test'),
    'fixture',
  )
  const signal = new AbortController().signal
  for (const [question, language] of [
    [
      'Чем справка о статусе обучающегося отличается от справки о прослушанных дисциплинах?',
      'ru',
    ],
    [
      'В чем разница между справкой о прослушанных дисциплинах и справкой о статусе обучающегося?',
      'ru',
    ],
    [
      'What is the difference between an enrollment certificate and a certificate listing courses completed?',
      'en',
    ],
  ] as const) {
    const result = await retrieve(
      'fixture',
      question,
      signal,
      undefined,
      language,
    )
    assert(result, question)
    assert.deepEqual([...(result.metadata.context.documentIds ?? [])].sort(), [
      'enrollment-certificate',
      'study-certificate',
    ])
    if (language === 'en') {
      assert.match(result.text, /Confirms your current status/)
      assert.match(result.text, /Lists the courses you took/)
    } else {
      assert.match(result.text, /подтверждения текущего статуса/)
      assert.match(result.text, /перечень дисциплин за период обучения/)
    }
    assert.doesNotMatch(result.text, /уточни, какая|which one do you need/i)
    assert.equal(result.metadata.blocks.length, 2)
    assert(
      result.metadata.sources.every((source) =>
        source.url.startsWith('https://'),
      ),
    )
    assert(result.metadata.sources.length)
  }
})

test('academic policy guidance links the verified regulations index without citing portal or LMS login', async (t) => {
  const rows = await catalog()
  t.mock.method(globalThis, 'fetch', async () => Response.json(rows))
  const retrieve = createKnowledgeRetrieval(
    new URL('https://knowledge.example.test'),
    'fixture',
  )
  const signal = new AbortController().signal
  for (const question of [
    'Можно ли отправить отчёт до закрытия СДО, а защитить его на следующей паре?',
    'Как понять, нужно ли приходить на зачёт, если оценка уже стоит в личном кабинете?',
  ]) {
    const result = await retrieve('fixture', question, signal)
    assert(result)
    assert.match(result.text, /Уточни у преподавателя/)
    assert.deepEqual(result.metadata.context.documentIds, ['study-regulations'])
    assert(result.metadata.sources[0]?.url.startsWith('https://'))
  }
})

test('International prompts and follow-ups return reviewed bilingual sources without remote reads or guesses', async (t) => {
  const net = t.mock.method(globalThis, 'fetch', () => assert.fail('Unexpected remote source read'))
  const retrieve = createKnowledgeRetrieval(new URL('https://knowledge.example.test'), 'fixture')
  const signal = new AbortController().signal
  for (const [category, guide] of Object.entries(internationalGuides)) {
    for (const language of ['ru', 'en'] as const) {
      const result = await retrieve('fixture', guide[language].question, signal, undefined, language)
      assert(result, category + ' ' + language)
      assert.match(result.text, /чек-лист|checklist/i)
      assert.equal(result.metadata.context.document, 'international-' + category)
      const restored = readAssistantMetadata(result.metadata)
      assert.equal(restored?.blocks[0]?.href, '/more/international/' + category)
      assert.deepEqual(restored?.sources.map(({ url, verifiedOn }) => [url, verifiedOn]), [[guide.url, guide.verifiedOn]])
    }
  }
  const unclear = await retrieve('fixture', 'Какие документы нужны иностранному студенту?', signal)
  assert.match(unclear?.text ?? '', /Уточни/)
  assert.equal(unclear?.metadata.blocks.length, 0)
  assert.equal(internationalFollowUp('Когда мне продлить дедлайн задачи?', 'international-documents'), undefined)
  const deadline = await retrieve('fixture', 'When do I have to extend my visa?', signal, undefined, 'en')
  assert.match(deadline?.text ?? '', /Confirm personal requirements and deadlines/)
  assert.doesNotMatch(deadline?.text ?? '', /\d+ days/)
  const followUp = await retrieve('fixture', 'Расскажи подробнее', signal, { id: 'international-registration' })
  assert.equal(followUp?.metadata.context.document, 'international-registration')
  assert.equal(net.mock.callCount(), 0)
})
