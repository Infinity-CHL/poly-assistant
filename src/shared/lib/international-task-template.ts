export const internationalTaskTemplates = ['registration', 'medical', 'documents', 'housing'] as const
export type InternationalTaskTemplate = (typeof internationalTaskTemplates)[number]

export function readInternationalTaskTemplate(value: string | null): InternationalTaskTemplate | undefined {
  return internationalTaskTemplates.find((template) => template === value)
}
