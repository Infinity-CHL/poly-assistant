const lessonTypes = new Map([
  ['лекция', 'Lecture'],
  ['лабораторная работа', 'Lab'],
  ['лабораторное занятие', 'Lab'],
  ['практическое занятие', 'Practical class'],
  ['семинар', 'Seminar'],
  ['консультация', 'Consultation'],
  ['экзамен', 'Exam'],
  ['зачет', 'Pass/fail assessment'],
  ['диф. зачет', 'Graded assessment'],
])
const onlineLabels = new Set(['дистанционно', 'онлайн'])

const normalize = (value: string) => value.trim().toLowerCase().replaceAll('ё', 'е')

export function lessonTypeLabel(value: string | null, language: 'ru' | 'en') {
  return value && language === 'en' ? (lessonTypes.get(normalize(value)) ?? value) : value
}

export function lessonLocationLabel(value: string | null, language: 'ru' | 'en') {
  return value && language === 'en' && onlineLabels.has(normalize(value)) ? 'Online' : value
}
