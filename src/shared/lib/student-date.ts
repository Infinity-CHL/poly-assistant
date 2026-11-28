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

export function moscowDateLabel(date: Date) {
  return dateLabel.format(date)
}

export function greetStudent(date: Date) {
  const time = Number(hour.format(date))
  if (time < 6) return 'Доброй ночи'
  if (time < 12) return 'Доброе утро'
  if (time < 18) return 'Добрый день'
  return 'Добрый вечер'
}

export function moscowClock(instant: string) {
  return clock.format(new Date(instant))
}
