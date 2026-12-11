export const internationalTaskTemplates = [
  'registration',
  'medical',
  'insurance',
  'documents',
  'housing',
  'document-renewal',
  'document-expiry',
] as const
export type InternationalTaskTemplate =
  (typeof internationalTaskTemplates)[number]

export function readInternationalTaskTemplate(
  value: string | null,
): InternationalTaskTemplate | undefined {
  return internationalTaskTemplates.find((template) => template === value)
}
