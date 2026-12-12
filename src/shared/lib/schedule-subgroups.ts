type Audience = 'group' | 'subgroups' | 'unknown' | null
type TaggedLesson = {
  audience: Audience
  subject_name: string | null
  location_label: string | null
  subgroup_ids: string[] | null
}

const normalizeLabel = (label: string) => label.replaceAll('№', '#').normalize('NFKC')

export function subgroupNumber(code: string): '1' | '2' | undefined {
  const number = /^(?:(?:п\s*\/\s*г|подгруппа|subgroup)\s*)?(?:#\s*)?([12])$/iu.exec(normalizeLabel(code).trim())?.[1]
  return number === '1' || number === '2' ? number : undefined
}

export function lessonSubgroupNumbers(row: Pick<TaggedLesson, 'subject_name' | 'location_label'>) {
  const tagged = /(?:^|[^\p{L}\d])(?:п\s*\/\s*г|подгрупп[аы]?|subgroups?)\s*(?:#\s*)?(\d+(?:\s*[/,&+–—-]\s*\d+)*)(?![\p{L}\d])/giu
  return [...new Set([row.subject_name, row.location_label].flatMap((text) =>
    [...normalizeLabel(text ?? '').matchAll(tagged)].flatMap((match) => match[1]?.match(/\d+/g) ?? []),
  ))]
}

export function normalizeLessonAudience<T extends TaggedLesson>(
  row: T,
  catalog: readonly { id: string; code: string }[],
): T {
  const numbers = lessonSubgroupNumbers(row)
  if (!numbers.length) return row
  const named = catalog.filter((entry) => numbers.some((number) => number === subgroupNumber(entry.code)))
  const structured = row.subgroup_ids ?? []
  const mapped = named.length === numbers.length &&
    numbers.every((number) => named.filter(({ code }) => subgroupNumber(code) === number).length === 1)
  const inconsistent = row.audience === 'group' || (structured.length > 0 && mapped &&
    (structured.length !== named.length || !named.every(({ id }) => structured.includes(id))))
  if (inconsistent || numbers.length > 1 || !numbers.every((number) => number === '1' || number === '2'))
    return { ...row, audience: 'unknown', subgroup_ids: [] }
  if ((row.audience === 'unknown' || row.audience === null) && !structured.length && mapped)
    return { ...row, audience: 'subgroups', subgroup_ids: named.map(({ id }) => id) }
  return row
}

export function isLessonForSubgroup(row: Pick<TaggedLesson, 'audience' | 'subgroup_ids'>, chosen?: string) {
  return !chosen || row.audience !== 'subgroups' || !row.subgroup_ids?.length || row.subgroup_ids.includes(chosen)
}
