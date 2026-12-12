import { englishKnowledgeEntry } from './english-catalog.ts'
function words(value: string) {
  return (
    value
      .normalize('NFKC')
      .toLocaleLowerCase('ru')
      .replaceAll('ё', 'е')
      .match(/[\p{L}\p{N}]+/gu) ?? []
  )
}
type SearchableDocument = {
  id?: string | null
  verified_on?: string | null
  title: string | null
  question: string | null
  keywords: string[] | null
  alternative_questions: string[] | null
}

export function isInsuranceSearch(query: string) {
  const terms = words(query)
  return terms.some((term) => term === 'insurance' || term === 'дмс' || term.startsWith('страхов'))
}

export function matchesDocument(document: SearchableDocument, query: string) {
  const english = englishKnowledgeEntry(document.id, document.verified_on)
  const index = words(
    [
      document.title,
      document.question,
      ...(document.keywords ?? []),
      ...(document.alternative_questions ?? []),
      english?.title, english?.question, english?.keywords,
    ]
      .filter(Boolean)
      .join(' '),
  )
  const aliases: Record<string, string> = {
    adress: 'address', campuses: 'campus', addresses: 'address',
    кампус: 'корпус', кампусы: 'корпус', корпуса: 'корпус',
    общежитие: 'общежит', общежития: 'общежит',
  }
  const terms = words(query.slice(0, 120)).map((term) => Object.hasOwn(aliases, term) ? aliases[term]! : term)
  return (
    terms.length > 0 &&
    terms.every((term) => index.some((word) => word.includes(term)))
  )
}
