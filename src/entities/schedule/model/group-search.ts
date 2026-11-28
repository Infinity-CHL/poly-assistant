function normalizedCode(value: string) {
  return value
    .normalize('NFKC')
    .toLocaleLowerCase('ru')
    .replace(/[‐‑‒–—−]/g, '-')
    .replace(/\s+/g, '')
}

export function matchesGroup(code: string, search: string) {
  return normalizedCode(code).includes(normalizedCode(search))
}
