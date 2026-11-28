import { readFile } from 'node:fs/promises'
import { parseCalendarDate } from '../../src/shared/lib/moscow-date.ts'
import {
  categories,
  KnowledgeError,
  type Card,
  type Category,
  type Dataset,
  type Source,
} from './contract.ts'

function requireValue(value: unknown, path: string): asserts value {
  if (!value) throw new KnowledgeError(path)
}

function record(value: unknown, path: string, fields: string[]) {
  requireValue(
    value && typeof value === 'object' && !Array.isArray(value),
    path,
  )
  const item = value as Record<string, unknown>
  requireValue(
    Object.keys(item).length === fields.length &&
      fields.every((key) => Object.hasOwn(item, key)),
    path + '.fields',
  )
  return item
}

function string(value: unknown, path: string, max = 300) {
  requireValue(
    typeof value === 'string' &&
      value.trim() === value &&
      value.length > 0 &&
      value.length <= max &&
      !/[<>]/.test(value) &&
      ![...value].some((char) => char.charCodeAt(0) < 32),
    path,
  )
  return value
}

function items(value: unknown, path: string, min: number, max: number) {
  requireValue(
    Array.isArray(value) && value.length >= min && value.length <= max,
    path,
  )
  return value as unknown[]
}

function strings(
  value: unknown,
  path: string,
  min: number,
  max: number,
  length = 300,
) {
  const result = items(value, path, min, max).map((item) =>
    string(item, path, length),
  )
  requireValue(
    new Set(result.map((item) => item.normalize('NFC').toLocaleLowerCase('ru')))
      .size === result.length,
    path + '.duplicate',
  )
  return result
}

function id(value: unknown, path: string) {
  const result = string(value, path, 80)
  requireValue(/^[a-z0-9]+(-[a-z0-9]+)*$/.test(result), path)
  return result
}

function date(value: unknown, path: string) {
  const result = string(value, path, 10)
  try {
    parseCalendarDate(result)
  } catch {
    throw new KnowledgeError(path)
  }
  return result
}

function url(value: unknown, path: string) {
  const result = string(value, path, 600)
  let parsed: URL
  try {
    parsed = new URL(result)
  } catch {
    throw new KnowledgeError(path)
  }
  const domains = [
    'mospolytech.ru',
    'help.mospolytech.ru',
    'online.mospolytech.ru',
    'mpunav.ru',
  ]
  requireValue(
    parsed.protocol === 'https:' &&
      domains.includes(parsed.hostname) &&
      !parsed.username &&
      !parsed.password &&
      !parsed.port &&
      !parsed.hash &&
      (!parsed.search ||
        (parsed.hostname === 'mpunav.ru' && parsed.search === '?lang=ru')) &&
      parsed.href === result,
    path,
  )
  return result
}

function unique<T>(list: T[], key: (item: T) => string, label: string) {
  requireValue(
    new Set(list.map(key)).size === list.length,
    label + '.duplicate',
  )
}

function source(value: unknown, path: string): Source {
  const x = record(value, path, [
    'id',
    'title',
    'url',
    'publisher',
    'purpose',
    'checkedOn',
    'availability',
    'reusePolicy',
  ])
  requireValue(
    x.availability === 'available' || x.availability === 'unavailable',
    path + '.availability',
  )
  return {
    id: id(x.id, path + '.id'),
    title: string(x.title, path + '.title', 240),
    url: url(x.url, path + '.url'),
    publisher: string(x.publisher, path + '.publisher'),
    purpose: string(x.purpose, path + '.purpose'),
    checkedOn: date(x.checkedOn, path + '.checkedOn'),
    availability: x.availability,
    reusePolicy: string(x.reusePolicy, path + '.reusePolicy', 500),
  }
}

function card(
  value: unknown,
  path: string,
  sources: Map<string, Source>,
): Card {
  const x = record(value, path, [
    'id',
    'title',
    'question',
    'answer',
    'category',
    'keywords',
    'alternativeQuestions',
    'sourceId',
    'sourceSection',
    'checkedOn',
    'sourceUpdatedOn',
    'kind',
    'publication',
    'reviewNote',
  ])
  const cardId = id(x.id, path + '.id')
  requireValue(
    typeof x.category === 'string' && Object.hasOwn(categories, x.category),
    path + '.category',
  )
  const sourceId = id(x.sourceId, path + '.sourceId')
  const linked = sources.get(sourceId)
  requireValue(linked, path + '.sourceId')
  const checkedOn = date(x.checkedOn, path + '.checkedOn')
  requireValue(checkedOn <= linked.checkedOn, path + '.checkedOn')
  const sourceUpdatedOn =
    x.sourceUpdatedOn === null
      ? null
      : date(x.sourceUpdatedOn, path + '.sourceUpdatedOn')
  requireValue(
    !sourceUpdatedOn || sourceUpdatedOn <= checkedOn,
    path + '.sourceUpdatedOn',
  )
  const answer = record(x.answer, path + '.answer', [
    'summary',
    'steps',
    'notes',
  ])
  const result = {
    id: cardId,
    title: string(x.title, path + '.title', 240),
    question: string(x.question, path + '.question'),
    answer: {
      summary: string(answer.summary, path + '.answer.summary', 600),
      steps: strings(answer.steps, path + '.answer.steps', 1, 6, 400),
      notes: strings(answer.notes, path + '.answer.notes', 0, 4, 400),
    },
    category: x.category as Category,
    keywords: strings(x.keywords, path + '.keywords', 1, 12, 80),
    alternativeQuestions: strings(
      x.alternativeQuestions,
      path + '.alternativeQuestions',
      1,
      8,
    ),
    sourceId,
    sourceSection: string(x.sourceSection, path + '.sourceSection'),
    checkedOn,
    sourceUpdatedOn,
  }
  if (x.kind === 'verified') {
    requireValue(
      x.publication === 'eligible' &&
        x.reviewNote === null &&
        linked.availability === 'available' &&
        !cardId.startsWith('demo-'),
      path + '.publication',
    )
    return {
      ...result,
      kind: x.kind,
      publication: x.publication,
      reviewNote: null,
    }
  }
  requireValue(
    (x.kind === 'draft' || x.kind === 'demo') &&
      x.publication === 'withheld' &&
      cardId.startsWith('demo-') === (x.kind === 'demo'),
    path + '.publication',
  )
  return {
    ...result,
    kind: x.kind,
    publication: x.publication,
    reviewNote: string(x.reviewNote, path + '.reviewNote', 600),
  }
}

export function validateDataset(
  rawSources: unknown,
  rawDocuments: unknown,
): Dataset {
  const sources = items(rawSources, 'sources', 1, 500).map((item, i) =>
    source(item, 'sources[' + i + ']'),
  )
  unique(sources, (item) => item.id, 'sources.id')
  unique(sources, (item) => item.url, 'sources.url')
  const byId = new Map(sources.map((item) => [item.id, item]))
  const documents = items(rawDocuments, 'documents', 1, 1000).map((item, i) =>
    card(item, 'documents[' + i + ']', byId),
  )
  unique(documents, (item) => item.id, 'documents.id')
  return { sources, documents }
}

export async function loadDataset(
  directory: URL | string = new URL(
    '../../docs/knowledge-base/',
    import.meta.url,
  ),
) {
  const read = async (name: string): Promise<unknown> => {
    try {
      const path =
        typeof directory === 'string'
          ? directory + '/' + name
          : new URL(name, directory)
      return JSON.parse(await readFile(path, 'utf8'))
    } catch {
      throw new KnowledgeError('invalid_dataset_file:' + name)
    }
  }
  return validateDataset(
    await read('sources.json'),
    await read('documents.json'),
  )
}
