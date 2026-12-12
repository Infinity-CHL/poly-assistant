import { universityCampuses } from '../../../shared/lib/campus-directory.ts'

export interface Campus {
  code: string
  name: string
  address: string
  id?: string
}
export const verifiedCampuses: readonly Campus[] = universityCampuses

export function campusMatches(value: string, query: string) {
  const normalize = (text: string) =>
    text
      .normalize('NFKC')
      .toLocaleLowerCase('ru')
      .replaceAll('ё', 'е')
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim()
  const target = normalize(value)
  return normalize(query)
    .split(' ')
    .every((word) => target.includes(word))
}

// Campus prefixes published in the university's first-year student guide.
const campusesByPrefix: Record<string, string> = {
  нд: 'bs',
  ав: 'av',
  пк: 'pk',
  сс: 'ss',
  пр: 'pr',
  а: 'bs',
  б: 'bs',
  в: 'bs',
  н: 'bs',
  м: 'mh',
  д: 'db',
}

export function campusCodeForRoom(label: string) {
  const prefix = /^\s*([а-яё]+)[-\s]*\d/iu
    .exec(label)?.[1]
    ?.toLocaleLowerCase('ru')
  return prefix ? campusesByPrefix[prefix] : undefined
}

export { yandexMapsLink as campusLocation } from '../../../shared/lib/yandex-maps.ts'
