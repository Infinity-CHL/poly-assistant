export const categories = {
  academic: 'Учебный процесс',
  documents: 'Документы и справки',
  dormitory: 'Общежития',
  navigation: 'Корпуса и навигация',
  technical_support: 'Техническая поддержка',
  university_services: 'Подразделения университета',
  regulations: 'Правила университета',
  faq: 'Вопросы первокурсников',
} as const

export type Category = keyof typeof categories

export interface Source {
  id: string
  title: string
  url: string
  publisher: string
  purpose: string
  checkedOn: string
  availability: 'available' | 'unavailable'
  reusePolicy: string
}

export interface Answer {
  summary: string
  steps: string[]
  notes: string[]
}

interface CardContent {
  id: string
  title: string
  question: string
  answer: Answer
  category: Category
  keywords: string[]
  alternativeQuestions: string[]
  sourceId: string
  sourceSection: string
  checkedOn: string
  sourceUpdatedOn: string | null
}

export type Card = CardContent &
  (
    | { kind: 'verified'; publication: 'eligible'; reviewNote: null }
    | { kind: 'draft' | 'demo'; publication: 'withheld'; reviewNote: string }
  )

export interface Dataset {
  sources: Source[]
  documents: Card[]
}

export class KnowledgeError extends Error {
  constructor(code: string) {
    super(code)
    this.name = 'KnowledgeError'
  }
}
