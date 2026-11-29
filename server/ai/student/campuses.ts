import {
  campusCodeForRoom,
  campusLocation,
  verifiedCampuses,
  type Campus,
} from '../../../src/entities/campus/model/campus.ts'
import { universityLinks } from '../../../src/shared/lib/university-links.ts'
import type { AssistantMetadata } from '../../../src/shared/lib/assistant-response.ts'

const normalize = (value: string) =>
  value.normalize('NFKC').toLowerCase().replaceAll('ё', 'е')
const words = (value: string) => normalize(value).match(/[\p{L}\d]+/gu) ?? []
const filler = new Set(
  'где находится находятся расположение расположен расположена как добраться дойти до на по в у это этот есть покажи найди дай скажи какой какого какие учебные учебного корпус корпуса корпусе корпусов адрес название московского политеха политех политехе москва улица улицу ул дом кампус кампуса кампусе кампусов кампусы вход входа этаж этажа аудитория аудитории маршрут на карте ли мне пожалуйста'.split(
    ' ',
  ),
)
const codes: Record<string, string> = {
  ав: 'av',
  нд: 'bs',
  пк: 'pk',
  сс: 'ss',
  пр: 'pr',
  мх: 'mh',
  лв: 'lv',
  дб: 'db',
}
const stem = (word: string) =>
  word.length < 5
    ? word
    : word.replace(
        /(?:ского|скому|ской|ская|ской|скую|ского|ого|ому|ая|ой|ую|ую|ый|ий|ей|ого|а|е|у|ы|и)$/u,
        '',
      )

export type CampusIntent = {
  name: 'find_campus' | 'get_campus_details'
  query: string
  all: boolean
  travelTime?: boolean
}

export function findCampuses(
  value: string,
  campuses: readonly Campus[] = verifiedCampuses,
) {
  const direct = campusCodeForRoom(value) ?? codes[normalize(value).trim()]
  if (direct) return campuses.filter(({ code }) => code === direct)
  const parts = words(value).filter((word) => !filler.has(word))
  if (!parts.length) return []
  const designation =
    campusCodeForRoom(parts.join(' ')) ??
    (parts.length === 1 ? codes[parts[0] ?? ''] : undefined)
  if (designation) return campuses.filter(({ code }) => code === designation)
  return campuses.filter((campus) => {
    const fields = words(campus.name + ' ' + campus.address + ' ' + campus.code)
    return parts.every((part) =>
      fields.some(
        (field) =>
          field === part ||
          (/^\d+$/.test(part) &&
            field.startsWith(part) &&
            /^\p{L}$/u.test(field.slice(part.length))) ||
          (part.length >= 3 &&
            !/^\d+$/.test(part) &&
            stem(field).startsWith(stem(part))),
      ),
    )
  })
}

export function campusIntent(text: string): CampusIntent | undefined {
  const hasName = Boolean(findCampuses(text).length)
  const relevant =
    /корпус|кампус/u.test(text) ||
    (/где|адрес|добраться|маршрут|найди|покажи/u.test(text) && hasName)
  if (!relevant) return undefined
  if (/расписани|следующ.{0,12}пар/u.test(text)) return undefined
  const all =
    /какие.{0,18}(?:корпуса|кампусы)|список.{0,15}(?:корпусов|кампусов)|все\s+(?:учебные\s+)?корпуса/u.test(
      text,
    )
  return {
    name:
      all || /найди|поиск/u.test(text) ? 'find_campus' : 'get_campus_details',
    query: text,
    all,
  }
}

export function campusAnswer(intent: CampusIntent) {
  const campuses = intent.all ? verifiedCampuses : findCampuses(intent.query)
  const broad = !words(intent.query).some((word) => !filler.has(word))
  if (!campuses.length)
    return {
      text: broad
        ? 'Уточни, какой корпус нужен. Можно указать улицу или обозначение корпуса.'
        : 'В справочнике не нашлось такого корпуса. Уточни название, адрес или обозначение.',
    }
  if (campuses.length > 1 && !intent.all)
    return {
      text:
        'Подходят несколько корпусов: ' +
        campuses.map(({ name }) => name).join(', ') +
        '. Какой из них нужен?',
    }
  const metadata: AssistantMetadata = {
    blocks: campuses.map((campus) => ({
      type: 'campus',
      title: campus.name,
      summary: campus.address,
      href: '/navigation',
      mapHref: campusLocation(campus.address),
      routeHref: campusLocation(campus.address, true),
    })),
    sources: [
      {
        title: 'Адреса и контакты Московского Политеха',
        url: universityLinks.campusAddresses,
      },
    ],
    context: {
      topic: 'campus',
      tool: intent.name,
      campus: campuses.length === 1 ? campuses[0]?.code : undefined,
    },
  }
  const campus = campuses[0]
  const guidance = intent.travelTime
    ? ' Время в пути зависит от точки отправления и маршрута.'
    : /вход|этаж|аудитори/u.test(intent.query)
      ? ' Вход, этаж и внутренний маршрут по этим данным не подтверждены.'
      : ''
  return {
    text: intent.all
      ? 'В справочнике есть ' +
        campuses.length +
        ' учебных площадок. Адреса и маршруты — в карточках.'
      : campus?.name +
        ' — ' +
        campus?.address +
        '. Маршрут можно построить из карточки.' +
        guidance,
    metadata,
  }
}
