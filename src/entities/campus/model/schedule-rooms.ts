import { campusCodeForRoom } from './campus.ts'

const key = (value: string) =>
  value
    .normalize('NFKC')
    .toLocaleLowerCase('ru')
    .replace(/[\s\p{Pd}−]+/gu, '')

export function roomSearchDigits(search: string) {
  return /^(?:[а-яa-z]{1,6})?(\d{3,6})[а-яa-z]?$/iu.exec(key(search))?.[1]
}

type Place = { label: string; roomId: string | null }

function place(value: unknown): Place[] {
  if (
    !value ||
    typeof value !== 'object' ||
    !('label' in value) ||
    typeof value.label !== 'string'
  )
    return []
  return [
    {
      label: value.label,
      roomId:
        'roomId' in value && typeof value.roomId === 'string'
          ? value.roomId
          : null,
    },
  ]
}

export function scheduleRoomMatches(
  search: string,
  lessons: readonly {
    locations?: unknown
    room_id?: string | null
    location_label?: string | null
  }[],
  rooms: readonly { id: string; code: string; building_id: string }[],
  buildings: readonly { id?: string; code: string }[],
) {
  const found = new Map<string, Set<string>>()
  const wanted = key(search)
  const digitsOnly = /^\d{3,6}[а-яa-z]?$/iu.test(wanted)
  for (const lesson of lessons) {
    const places = Array.isArray(lesson.locations)
      ? lesson.locations.flatMap(place)
      : []
    const labels = places.length
      ? places
      : (lesson.location_label ?? '').split(',').map((label) => ({
          label,
          roomId: (lesson.location_label ?? '').includes(',')
            ? null
            : (lesson.room_id ?? null),
        }))
    for (const { label, roomId } of labels) {
      // Identify the code from the published location. Ignore qualifiers such as subgroup labels.
      const sourceCode =
        /^\s*(?:ауд\.?\s+|аудитория\s+)?((?:[а-яa-z]{1,6}[\s-]*)?\d{3,6}[а-яa-z]?)(?=$|[\s,.;(])/iu.exec(
          label,
        )?.[1]
      const room = roomId ? rooms.find(({ id }) => id === roomId) : undefined
      const matches = [sourceCode, room?.code].some((code) => {
        if (!code) return false
        const normalized = key(code)
        return (
          wanted === normalized ||
          (digitsOnly && wanted === normalized.replace(/^[а-яa-z]+/iu, ''))
        )
      })
      if (!matches) continue
      const campus = room
        ? buildings.find(({ id }) => id === room.building_id)?.code
        : sourceCode && campusCodeForRoom(sourceCode)
      if (!campus) continue
      const display = sourceCode ?? room?.code
      if (!display) continue
      const entries = found.get(campus) ?? new Set<string>()
      entries.add(display.toLocaleUpperCase('ru'))
      found.set(campus, entries)
    }
  }
  return found
}
