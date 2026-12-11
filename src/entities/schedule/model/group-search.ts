function normalizedCode(value: string) {
  return value
    .normalize('NFKC')
    .toLocaleLowerCase('ru')
    .replace(/[\s\p{Pd}−]+/gu, '')
}

export function matchesGroup(code: string, search: string) {
  return normalizedCode(code).includes(normalizedCode(search))
}

export function filterGroups<T extends { code: string }>(groups: readonly T[], search: string) {
  const key = normalizedCode(search)
  const exact = groups.filter(({ code }) => normalizedCode(code) === key)
  return exact.length ? exact : groups.filter(({ code }) => matchesGroup(code, key))
}
