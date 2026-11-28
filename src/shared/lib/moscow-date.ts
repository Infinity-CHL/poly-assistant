const dayMs = 86_400_000
const moscowOffset = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Moscow',
  timeZoneName: 'longOffset',
})

export function parseCalendarDate(date: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date))
    throw new RangeError('Некорректная дата')
  const time = Date.parse(date + 'T00:00:00Z')
  if (
    !Number.isFinite(time) ||
    new Date(time).toISOString().slice(0, 10) !== date
  ) {
    throw new RangeError('Некорректная дата')
  }
  return time
}

export function addCalendarDays(date: string, days: number): string {
  return new Date(parseCalendarDate(date) + days * dayMs)
    .toISOString()
    .slice(0, 10)
}

export function isoWeekday(date: string): number {
  return new Date(parseCalendarDate(date)).getUTCDay() || 7
}

export function moscowInstant(date: string, clock = '00:00'): string {
  const midnight = parseCalendarDate(date)
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(clock))
    throw new RangeError('Некорректное время')
  const localTime =
    midnight +
    (Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3))) * 60_000

  function offsetAt(time: number) {
    const zone = moscowOffset
      .formatToParts(time)
      .find((part) => part.type === 'timeZoneName')?.value
    const offset = /^GMT([+-])(\d{2}):(\d{2})$/.exec(zone ?? '')
    if (!offset)
      throw new RangeError('Не удалось определить смещение Europe/Moscow')
    return (
      (offset[1] === '-' ? -1 : 1) *
      (Number(offset[2]) * 60 + Number(offset[3])) *
      60_000
    )
  }

  const offset = offsetAt(localTime)
  const instant = localTime - offset
  if (offsetAt(instant) !== offset)
    throw new RangeError('Смещение времени неоднозначно')
  return new Date(instant).toISOString()
}
