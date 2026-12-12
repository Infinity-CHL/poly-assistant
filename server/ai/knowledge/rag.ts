import { englishKnowledgeEntry } from '../../../src/entities/knowledge/model/english-catalog.ts'
import { internationalGuides } from '../../../src/shared/lib/international-guides.ts'
import { readInternationalCategory } from '../../../src/shared/lib/international-categories.ts'
import { international } from '../../../src/shared/i18n/international.ts'
import { createClient } from '@supabase/supabase-js'
import type { Database } from '../../../src/shared/api/database.types.ts'
import type { AssistantMetadata } from '../../../src/shared/lib/assistant-response.ts'
import { createKnowledgeReader } from '../../../src/entities/knowledge/api/reader.ts'
import {
  enrollmentQuery, ambiguousStudyCertificate,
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

export function academicPolicyIntent(query: string) {
  const text = normalize(query)
  const question =
    /можно\s+ли|могу\s+ли|нужно\s+ли|надо\s+ли|обязательн|разрешен|допустим|\b(?:can i|may i|do i (?:have|need) to|is it (?:allowed|required)|must i)\b/u
  if (!question.test(text)) return undefined
  if (
    /зачет|экзамен|аттестац|\b(?:exam|assessment|credit test)\b/u.test(text) &&
    /приход|присутств|явк|посещ|являт|явит|идти|прийти|\b(?:attend|attendance|come|show up|be present)\b/u.test(
      text,
    )
  )
    return 'attendance'
  if (
    /отчет|лабораторн|задани|работ[уыае]|\b(?:report|assignment|lab work|coursework)\b/u.test(
      text,
    ) &&
    /отправ|загруз|сда[тч]|представ|прикреп|\b(?:submit|submission|upload|hand in|send)\b/u.test(
      text,
    ) &&
    /защит|срок|закры|дедлайн|\b(?:defend|defen[cs]e|deadline|clos(?:e|es|ing))\b/u.test(
      text,
    )
  )
    return 'submission'
  return undefined
}

type AcademicPolicy = NonNullable<ReturnType<typeof academicPolicyIntent>>

export function academicGuidance(
  policy: AcademicPolicy,
  language: 'ru' | 'en',
) {
  if (policy === 'attendance')
    return language === 'en'
      ? 'Ask the instructor or the person responsible for the course whether you need to attend. If a grade is already in the student portal, that entry alone does not confirm you can skip the assessment.'
      : 'Уточни у преподавателя или ответственного за дисциплину, нужно ли присутствовать. Если оценка уже стоит в личном кабинете, сама запись не подтверждает, что аттестацию можно пропустить.'
  return language === 'en'
    ? 'Ask your instructor whether you can submit the work by the deadline and defend it later. The submission deadline alone does not confirm the defence arrangements.'
    : 'Уточни у преподавателя, можно ли отправить работу в срок и защитить её позже. Дедлайн отправки сам по себе не подтверждает, когда разрешено защищать работу.'
}

function comparisonQueries(query: string) {
  const text = normalize(query)
    .trim()
    .replace(/[?!]+$/u, '')
  const match =
    /^(?:чем\s+)?(.+?)\s+отлича\p{L}*\s+от\s+(.+)$/u.exec(text) ??
    /^(?:(?:в чем\s+)?разница между|сравни)\s+(.+)\s+и\s+(.+)$/u.exec(text) ??
    /^(?:what(?:'s| is) the difference between|compare)\s+(.+)\s+(?:and|with|vs\.?)\s+(.+)$/u.exec(
      text,
    )
  return match?.[1] && match[2] ? [match[1], match[2]] : undefined
}

const englishDocumentPurposes = new Map([
  [
    'enrollment-certificate',
    'Confirms your current status as an enrolled student.',
  ],
  [
    'study-certificate',
    'Lists the courses you took during your period of study.',
  ],
])

function compareKnowledge(
  rows: Parameters<typeof rankKnowledge>[0],
  queries: string[],
  language: 'ru' | 'en',
) {
  const matches = queries.map((query) => rankKnowledge(rows, query)[0])
  const [first, second] = matches
  if (!first || !second || first.id === second.id) return undefined
  const ground = groundKnowledge([first, second], language)
  if (!ground) return undefined
  return {
    ...ground,
    text: [
      language === 'en'
        ? 'The official guides describe different purposes:'
        : 'У этих документов разное назначение:',
      ...[first, second].map(
        (document) =>
          '- **' +
          document.title +
          '** — ' +
          (language === 'en'
            ? (englishDocumentPurposes.get(document.id) ?? document.summary)
            : document.summary),
      ),
      reviewNotice([first, second], language, new Date()),
    ]
      .filter(Boolean)
      .join('\n'),
  }
}

export function internationalKnowledgeIntent(query: string) {
  const text = normalize(query)
  const internationalStudent =
    /иностранн.{0,30}(?:студент|обучающ)|\binternational students?\b/u.test(text)
  const categories = [
    [/(?:миграционн.{0,16}(?:учет|регистраци|карт)|\bmigration (?:registration|card)\b)/u, 'registration'],
    [/(?:медосмотр|медсправк|медицинск.{0,14}(?:освидетельств|справк|документ)|\bmedical (?:examination|certificates?|documents?)\b)/u, 'medical'],
    [/(?:\bhealth insurance\b|\bmedical insurance\b|(?:медицинск.{0,15}страхов|полис|дмс))/u, 'insurance'],
    [/(?:^|[^\p{L}])виз[аеуыой]*(?=$|[^\p{L}])|\b(?:student )?visas?\b/u, 'documents'],
  ] as const
  const matches = categories.filter(([pattern]) => pattern.test(text))
  if (matches.length > 1) return 'clarify'
  if (matches[0]) return matches[0][1]
  if (!internationalStudent) return undefined
  if (/общежити|\b(?:dormitory|dorm|housing|accommodation)\b/u.test(text)) return 'housing'
  if (/адаптац|тьютор|\b(?:orientation|tutor)\b/u.test(text)) return 'adaptation'
  if (/к кому|контакт|\b(?:contact|support)\b/u.test(text)) return 'contacts'
  if (/документ|срок|\b(?:documents?|deadline|expiry)\b/u.test(text)) return 'clarify'
  return undefined
}

export function internationalClarification(language: 'ru' | 'en') {
  return language === 'en'
    ? 'Which procedure are you dealing with: registration, a visa, a medical examination, insurance or dormitory paperwork? Say whether it is a first application, a renewal or a change of circumstances. Use general details and leave out document numbers and scans. Confirm personal requirements and deadlines with the university office.'
    : 'Уточни, о какой процедуре речь: миграционный учёт, виза, медосмотр, страхование или документы для общежития. Это первое оформление, продление или изменение обстоятельств? Опиши ситуацию в общих словах, без номеров документов и сканов. Индивидуальные требования и сроки подтверди в университете.'
}

export function internationalFollowUp(query: string, id: string | undefined) {
  const category = id?.startsWith('international-')
    ? readInternationalCategory(id.slice('international-'.length))
    : undefined
  const text = normalize(query).trim().replace(/[?.!]+$/u, '')
  return category && /^(?:а\s+)?(?:до какого (?:числа|срока)|когда (?:мне )?(?:подать|обновить|продлить)|какой срок|что если (?:я )?просрочил[аи]?|when (?:should|must|do) i (?:apply|submit|renew|extend)(?: it)?)$/u.test(text)
    ? id
    : undefined
}

function groundInternational(query: string, referenceId: string | undefined, language: 'ru' | 'en') {
  const text = normalize(query)
  const reference = referenceId?.startsWith('international-')
    ? readInternationalCategory(referenceId.slice('international-'.length))
    : undefined
  const category = internationalKnowledgeIntent(query) ?? reference
  if (!category) return undefined
  const needsDetails = category === 'clarify' ||
    /(?:когда|сколько|срок|обязательн|нужно ли|можно ли|просроч|без (?:паспорта|визы|полиса)|\b(?:when|how (?:long|many days)|deadline|expiry|expir(?:es|ed)|must i|do i (?:need|have) to|am i eligible|can i)\b)/u.test(text)
  const clarification = internationalClarification(language)
  if (category === 'clarify') {
    return { text: clarification, metadata: { blocks: [], sources: [], context: {} } }
  }
  const guide = internationalGuides[category]
  const translation = guide[language]
  const doc = {
    id: 'international-' + category,
    title: international[language][category],
    category: 'international',
    summary: translation.summary,
    steps: [...translation.steps],
    notes: [],
    source: { title: translation.source, url: guide.url, verifiedOn: guide.verifiedOn },
  }
  const ground = groundKnowledge([doc], language)
  if (!ground) return undefined
  const href = '/more/international/' + category
  return {
    text: [
      needsDetails
        ? clarification
        : language === 'en'
          ? translation.summary + ' See the checklist and the university source in the card.'
          : translation.summary + ' Чек-лист и источник — в карточке.',
      reviewNotice([doc], language, new Date()),
    ].filter(Boolean).join('\n\n'),
    metadata: {
      ...ground.metadata,
      blocks: ground.metadata.blocks.map((block) => ({ ...block, href })),
    },
  }
}

export function asksUniversityKnowledge(query: string) {
  const text = normalize(query)
  return Boolean(internationalKnowledgeIntent(query) || academicPolicyIntent(query)) || ambiguousStudyCertificate(query) || knowledgeQuery(query) !== query || /\b(?:enrol(?:l)?ment certificate|proof of enrol(?:l)?ment|student id card|academic leave|student portal|university dormitory)\b/u.test(text) || topic.test(text) || /(?:подтвер|доказ).*(?:студент|обуч)/u.test(text)
}

function reviewNotice(docs: readonly Pick<ReturnType<typeof rankKnowledge>[number], 'source'>[], language: 'ru' | 'en', now: Date) {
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
  const best = docs.slice(0, 2).map((document) => {
    const english = language === 'en' ? englishKnowledgeEntry(document.id, document.source.verifiedOn) : undefined
    return english ? { ...document, title: english.title, ...english.answer } : document
  })
  const first = best[0]
  if (!first) return undefined

  return {
    text: [
      language === 'en'
        ? best.length === 1
          ? englishKnowledgeEntry(first.id, first.source.verifiedOn)
            ? first.summary + ' See the card for the official source.'
            : 'I found a verified university guide. See the card for the original instructions and official source.'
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
    const guide = groundInternational(query, reference?.id, language)
    if (guide) {
      signal.throwIfAborted()
      return guide
    }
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
      const catalog = rows.filter((row) => row !== null)
      const policy = academicPolicyIntent(query)
      if (policy) {
        // The general regulations index is a starting point, not evidence for a course rule.
        const regulations = catalog.find(({ id }) => id === 'study-regulations')
        const document = regulations && verifiedDocument(regulations)
        const source = document ? groundKnowledge([document], language) : undefined
        return source && {
          ...source,
          text: academicGuidance(policy, language) +
            (language === 'en' ? ' The card links to the university regulations index.' : ' В карточке — каталог нормативных документов университета.'),
        }
      }
      const comparison = comparisonQueries(query)
      if (comparison) return compareKnowledge(catalog, comparison, language)
      if (ambiguousStudyCertificate(query)) {
        const cards = catalog.filter(({ id }) =>
          id === 'enrollment-certificate' || id === 'study-certificate',
        ).flatMap((row) => {
          const item = verifiedDocument(row)
          return item ? [item] : []
        })
        const ground = groundKnowledge(cards, language)
        if (ground && cards.length === 2) return {
          ...ground,
          text: language === 'en'
            ? 'Do you need proof that you are currently enrolled, or a list of the courses you have taken? The university provides a separate certificate for each purpose.'
            : 'Что нужно подтвердить: текущий статус студента или список прослушанных дисциплин? Для этого университет выдаёт разные справки.',
        }
      }
      const ranked = rankKnowledge(catalog, query)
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
