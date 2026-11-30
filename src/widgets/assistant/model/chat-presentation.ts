import { addCalendarDays } from '../../../shared/lib/moscow-date.ts'
import { moscowDay } from '../../../shared/lib/student-date.ts'

const labels = [
  'Сегодня',
  'Вчера',
  'Предыдущие 7 дней',
  'Более ранние',
] as const

export function groupChatHistory<T extends { updated_at: string }>(
  chats: readonly T[],
  now: Date,
) {
  const today = moscowDay(now)
  const yesterday = addCalendarDays(today, -1)
  const cutoff = addCalendarDays(today, -7)
  const groups: [T[], T[], T[], T[]] = [[], [], [], []]
  for (const chat of chats) {
    const updated = new Date(chat.updated_at)
    const day = Number.isFinite(updated.getTime()) ? moscowDay(updated) : ''
    const index =
      day === today
        ? 0
        : day === yesterday
          ? 1
          : day >= cutoff && day < yesterday
            ? 2
            : 3
    groups[index].push(chat)
  }
  return labels.flatMap((label, index) => {
    const items = groups[index]
    return items?.length ? [{ label, items }] : []
  })
}

export function shouldSubmitChatMessage(
  key: string,
  shift: boolean,
  composing: boolean,
  desktop: boolean,
) {
  return desktop && key === 'Enter' && !shift && !composing
}

export function isNearLatest({
  scrollTop,
  scrollHeight,
  clientHeight,
}: Pick<HTMLElement, 'scrollTop' | 'scrollHeight' | 'clientHeight'>) {
  return scrollHeight - scrollTop - clientHeight <= 64
}
