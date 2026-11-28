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
  title: string | null
  question: string | null
  keywords: string[] | null
  alternative_questions: string[] | null
}

export function matchesDocument(document: SearchableDocument, query: string) {
  const index = words(
    [
      document.title,
      document.question,
      ...(document.keywords ?? []),
      ...(document.alternative_questions ?? []),
    ]
      .filter(Boolean)
      .join(' '),
  )
  const terms = words(query.slice(0, 120))
  return (
    terms.length > 0 &&
    terms.every((term) => index.some((word) => word.includes(term)))
  )
}
