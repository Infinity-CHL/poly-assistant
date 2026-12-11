const pattern = /^(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})$/

export function isReleaseVersion(value: unknown): value is string {
  return typeof value === 'string' && pattern.test(value)
}

export function compareReleaseVersions(a: string, b: string) {
  const first = a.split('.').map(Number)
  const second = b.split('.').map(Number)
  return (
    first[0]! - second[0]! || first[1]! - second[1]! || first[2]! - second[2]!
  )
}

// GitHub Release uses a full title, while the history already shows version and Beta.
export function releaseDisplayName(
  title: string,
  version: string,
  beta: boolean,
) {
  const prefix = 'v' + version + (beta ? ' Beta' : '') + ' — '
  return title.startsWith(prefix) && title.slice(prefix.length).trim()
    ? title.slice(prefix.length)
    : title
}

export const releaseNoteKinds = ['features', 'improvements', 'fixes'] as const
export type ReleaseNotes = Record<(typeof releaseNoteKinds)[number], string[]>

export function parseReleaseNotes(value: unknown): ReleaseNotes | null {
  if (!value || typeof value !== 'object') return null
  const notes = value as Record<string, unknown>
  const valid = (items: unknown): items is string[] =>
    Array.isArray(items) &&
    items.length <= 20 &&
    items.every(
      (entry) =>
        typeof entry === 'string' && entry.length > 0 && entry.length <= 280,
    )
  if (
    !valid(notes.features) ||
    !valid(notes.improvements) ||
    !valid(notes.fixes)
  )
    return null
  return {
    features: notes.features,
    improvements: notes.improvements,
    fixes: notes.fixes,
  }
}
