export interface Campus {
  code: string
  name: string
  address: string
  id?: string
}
export const verifiedCampuses: readonly Campus[] = [
  {
    code: 'bs',
    name: 'Большая Семёновская',
    address: 'Москва, ул. Большая Семёновская, 38',
  },
  {
    code: 'av',
    name: 'Автозаводская',
    address: 'Москва, ул. Автозаводская, 16',
  },
  {
    code: 'pk',
    name: 'Павла Корчагина',
    address: 'Москва, ул. Павла Корчагина, 22',
  },
  {
    code: 'pr',
    name: 'Прянишникова',
    address: 'Москва, ул. Прянишникова, 2А',
  },
  {
    code: 'mh',
    name: 'Михалковская',
    address: 'Москва, ул. Михалковская, 7',
  },
  {
    code: 'ss',
    name: 'Садовая-Спасская',
    address: 'Москва, ул. Садовая-Спасская, 6',
  },
  {
    code: 'lv',
    name: 'Лефортовский вал',
    address: 'Москва, ул. Лефортовский вал, 26',
  },
  {
    code: 'db',
    name: '1-я Дубровская',
    address: 'Москва, ул. 1-я Дубровская, 16а',
  },
]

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

export function campusLocation(address: string, route = false) {
  const url = new URL(
    route
      ? 'https://www.google.com/maps/dir/'
      : 'https://www.google.com/maps/search/',
  )
  url.searchParams.set('api', '1')
  url.searchParams.set(route ? 'destination' : 'query', address)
  return url.href
}
