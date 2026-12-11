import { validCalendarDate } from './data-validation.ts'
const moscow = 'Europe/Moscow'
const dayKey = new Intl.DateTimeFormat('sv-SE', {
  timeZone: moscow,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})
const dateLabel = new Intl.DateTimeFormat('ru-RU', {
  timeZone: moscow,
  weekday: 'long',
  day: 'numeric',
  month: 'long',
})
const hour = new Intl.DateTimeFormat('en-GB', {
  timeZone: moscow,
  hour: '2-digit',
  hourCycle: 'h23',
})
const clock = new Intl.DateTimeFormat('ru-RU', {
  timeZone: moscow,
  hour: '2-digit',
  minute: '2-digit',
})

export function moscowDay(date = new Date()) {
  return dayKey.format(date)
}

const englishDateLabel = new Intl.DateTimeFormat('en-GB', { timeZone: moscow, weekday: 'long', day: 'numeric', month: 'long' })

export function moscowDateLabel(date: Date, language: 'ru' | 'en' = 'ru') {
  return (language === 'en' ? englishDateLabel : dateLabel).format(date)
}

export function greetStudent(date: Date, language: 'ru' | 'en' = 'ru') {
  const time = Number(hour.format(date))
  if (language === 'en') {
    if (time < 12) return 'Good morning'
    if (time < 18) return 'Good afternoon'
    return 'Good evening'
  }
  if (time < 6) return 'Доброй ночи'
  if (time < 12) return 'Доброе утро'
  if (time < 18) return 'Добрый день'
  return 'Добрый вечер'
}

export function moscowClock(instant: string) {
  return clock.format(new Date(instant))
}

export function calendarDateLabel(day: string, language: 'ru' | 'en' = 'ru') {
  if (!validCalendarDate(day)) return day
  return new Intl.DateTimeFormat(language === 'en' ? 'en-GB' : 'ru-RU', {
    dateStyle: 'medium',
    timeZone: 'UTC',
  }).format(new Date(day))
}
