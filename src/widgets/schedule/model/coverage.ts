type Slice = {
  period_start: string
  period_end: string
  last_synced_at: string
  last_changed_at?: string
}

export function summarizeCoverage(
  slices: readonly Slice[],
  start: string,
  end: string,
) {
  let coveredThrough = start
  let gap = false
  for (const slice of [...slices].sort((a, b) =>
    a.period_start.localeCompare(b.period_start),
  )) {
    if (slice.period_start > coveredThrough) gap = true
    if (slice.period_end > coveredThrough) coveredThrough = slice.period_end
  }
  return {
    complete: !gap && coveredThrough >= end,
    latestChange: slices
      .map((slice) => slice.last_changed_at)
      .filter((value): value is string => Boolean(value))
      .sort((a, b) => Date.parse(b) - Date.parse(a))[0],
    oldestSync: slices
      .map((slice) => slice.last_synced_at)
      .sort((a, b) => Date.parse(a) - Date.parse(b))[0],
  }
}
