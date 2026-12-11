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
  'где находится находятся расположение расположен расположена как добраться дойти до на по в у это этот есть покажи найди дай скажи какой какого какие учебные учебного корпус корпуса корпусе корпусов адрес название московского политеха политех политехе москва улица улицу ул дом кампус кампуса кампусе кампусов кампусы вход входа этаж этажа аудитория аудитории маршрут на карте ли мне пожалуйста where is what which how do i get to the a show find list all campuses campus buildings building room classroom floor address entrance directions route in at'.split(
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
  roomLookup?: boolean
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

// Do not treat a preposition before a bare room number as a building prefix.
function roomLabels(query: string) {
  const pattern =
    /(?:^|[^\p{L}\p{N}])((?:[а-яa-z]{1,6}-?|(?:нд|ав|пк|сс|пр)\s+)?\d{2,6}[а-яa-z]?)(?=$|[^\p{L}\p{N}])/gu
  return [
    ...new Set(
      Array.from(normalize(query).matchAll(pattern), (match) =>
        (match[1] ?? '').replace(/[-\s]+/gu, ''),
      ),
    ),
  ]
}

export function campusIntent(query: string): CampusIntent | undefined {
  const text = normalize(query).trim()
  const labels = roomLabels(text)
  const roomMention = /аудитори|\b(?:room|classroom)\b/u.test(text)
  const locationQuestion = /где|в каком\s+(?:корпусе|здании)|как\s+(?:понять|узнать|проверить|найти)|\b(?:where|which (?:building|campus)|how (?:can|do) i (?:find|locate))\b/u.test(text)
  if (roomMention && labels.length && locationQuestion) {
    return { name: 'get_campus_details', query: text, all: false, roomLookup: true }
  }
  if (/расписани|следующ.{0,12}пар/u.test(text)) return undefined
  if (/\b(?:room|classroom|floor)\b/u.test(text) && /^(?:where|which|what|how|find|show|room)/u.test(text)) return { name: 'get_campus_details', query: text, all: false, roomLookup: true }
  if (/\b(?:campus|campuses|buildings?)\b/u.test(text) && /^(?:where|which|what|how|show|list|find|campus)/u.test(text)) {
    const all = /\b(?:list|all|which|what)\b/u.test(text) && /\b(?:campuses|buildings)\b/u.test(text)
    return { name: all ? 'find_campus' : 'get_campus_details', query: text, all, travelTime: /\bhow long\b/u.test(text) }
  }
  const navigation =
    /^(?:а\s+)?(?:как\s+(?:пройти|дойти|добраться|доехать|попасть|найти)|где|на\s+каком\s+этаже|покажи|найди|построй\s+маршрут|маршрут|аудитори)/u
  if (
    navigation.test(text) &&
    (/аудитори/u.test(text) || labels.some((label) => campusCodeForRoom(label)))
  ) {
    return {
      name: 'get_campus_details',
      query: text,
      all: false,
      roomLookup: true,
    }
  }
  const hasName = Boolean(findCampuses(text).length)
  const relevant =
    /корпус|кампус/u.test(text) ||
    (/где|адрес|добраться|маршрут|найди|покажи/u.test(text) && hasName)
  if (!relevant) return undefined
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

export function campusAnswer(intent: CampusIntent, language: 'ru' | 'en' = 'ru') {
  const labels = intent.roomLookup ? roomLabels(intent.query) : []
  const roomCode =
    labels.length === 1 ? campusCodeForRoom(labels[0] ?? '') : undefined
  if (intent.roomLookup && !roomCode)
    return {
      text: (language === 'en' ? "Could you specify the building, the full room code (such as ПК610), or the subject for the room in question? The room number alone does not confirm the address." : 'Уточни корпус, полное обозначение нужной аудитории (например, ПК610) или дисциплину. По одному номеру аудитории нельзя подтвердить адрес.'),
    }
  const campuses = intent.roomLookup
    ? verifiedCampuses.filter(({ code }) => code === roomCode)
    : intent.all
      ? verifiedCampuses
      : findCampuses(intent.query)
  const broad = !words(intent.query).some((word) => !filler.has(word))
  if (!campuses.length)
    return {
      text: broad
        ? (language === 'en' ? "Which building do you mean? Enter its street name or code." : 'Уточни, какой корпус нужен. Можно указать улицу или обозначение корпуса.')
        : (language === 'en' ? "I couldn’t find that building. Check its name, address or code." : 'В справочнике не нашлось такого корпуса. Уточни название, адрес или обозначение.'),
    }
  if (campuses.length > 1 && !intent.all)
    return {
      text:
        (language === 'en' ? "Several buildings match: " : 'Подходят несколько корпусов: ') +
        campuses.map(({ name }) => name).join(', ') +
        (language === 'en' ? ". Which one do you mean?" : '. Какой из них нужен?'),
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
        title: (language === 'en' ? "Moscow Polytech addresses and contacts" : 'Адреса и контакты Московского Политеха'),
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
    ? (language === 'en' ? " Travel time depends on where you start and the route you take." : ' Время в пути зависит от точки отправления и маршрута.')
    : intent.roomLookup
      ? (language === 'en' ? " These records do not confirm the room, entrance, floor or indoor route." : ' Наличие аудитории, вход, этаж и внутренний маршрут по этим данным не подтверждены.')
      : /вход|этаж|аудитори/u.test(intent.query)
        ? (language === 'en' ? " These records do not confirm the entrance, floor or indoor route." : ' Вход, этаж и внутренний маршрут по этим данным не подтверждены.')
        : ''
  return {
    text: intent.all
      ? (language === 'en' ? "The directory lists " : 'В справочнике есть ') +
        campuses.length +
        (language === 'en' ? " campus locations. See the cards for addresses and routes." : ' учебных площадок. Адреса и маршруты — в карточках.')
      : (intent.roomLookup ? (language === 'en' ? "Building from the room code: " : 'По обозначению аудитории: ') : '') +
        campus?.name +
        ' — ' +
        campus?.address +
        (intent.roomLookup
          ? (language === 'en' ? ". Open the card for directions to the building." : '. Маршрут до здания можно построить из карточки.')
          : (language === 'en' ? ". Open the card for directions." : '. Маршрут можно построить из карточки.')) +
        guidance,
    metadata,
  }
}
