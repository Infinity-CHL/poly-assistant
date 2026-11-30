type TimedLesson = {
  starts_at: string | null
  ends_at: string | null
  status: string | null
}

export function lessonGaps(rows: readonly TimedLesson[]) {
  const times = rows
    .flatMap((row) => {
      const start = Date.parse(row.starts_at ?? '')
      const end = Date.parse(row.ends_at ?? '')
      return row.status === 'scheduled' && end > start ? [{ start, end }] : []
    })
    .sort((a, b) => a.start - b.start)
  const gaps: { start: string; end: string }[] = []
  let previous: number | undefined
  for (const { start, end } of times) {
    if (previous !== undefined && start > previous)
      gaps.push({
        start: new Date(previous).toISOString(),
        end: new Date(start).toISOString(),
      })
    previous = Math.max(previous ?? end, end)
  }
  return gaps
}

export function lessonTiming(
  lesson: TimedLesson,
  now: number,
  nearest: boolean,
) {
  if (lesson.status !== 'scheduled') return
  const start = Date.parse(lesson.starts_at ?? '')
  if (start <= now && now < Date.parse(lesson.ends_at ?? '')) return 'Сейчас'
  if (nearest && start > now) return 'Ближайшее'
}
