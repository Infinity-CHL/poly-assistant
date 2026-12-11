export const internationalCategories = [
  'registration',
  'medical',
  'insurance',
  'documents',
  'housing',
  'adaptation',
  'contacts',
] as const

export type InternationalCategory = (typeof internationalCategories)[number]

export function readInternationalCategory(value: string | null | undefined) {
  return internationalCategories.find((category) => category === value)
}

export function isInternationalGuideHref(value: string) {
  const base = '/more/international/'
  return value.startsWith(base) && Boolean(readInternationalCategory(value.slice(base.length)))
}
