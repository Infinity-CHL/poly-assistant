import { requireSupabaseClient } from '@/shared/api/supabase'
import { dataApiError } from '@/shared/api/query-errors'
import {
  readText,
  readUuid,
  validTimestamp,
} from '@/shared/lib/data-validation'

function record(input: unknown): Record<string, unknown> {
  if (input && typeof input === 'object' && !Array.isArray(input))
    return input as Record<string, unknown>
  throw new Error('Invalid curator response')
}

function readGroup(input: unknown) {
  const group = record(input)
  const id = readUuid(group.id)
  const code = readText(group.code, 40)
  if (!id || !code) throw new Error('Invalid curator group')
  return { id, code }
}

function readLesson(input: unknown) {
  const row = record(input)
  const id = readUuid(row.id)
  const title = readText(row.subject_name, 240)
  if (
    !id ||
    !title ||
    !validTimestamp(row.starts_at) ||
    !validTimestamp(row.ends_at)
  )
    throw new Error('Invalid curator lesson')
  return {
    id,
    title,
    start: row.starts_at,
    end: row.ends_at,
    type: readText(row.lesson_type, 80),
    place: readText(row.location_label, 240),
    cancelled: row.status === 'cancelled',
  }
}

export function curatorGroupsQuery(owner: string) {
  return {
    queryKey: ['curator-groups', owner],
    gcTime: 0,
    retry: false,
    async queryFn({ signal }: { signal: AbortSignal }) {
      const result = await requireSupabaseClient()
        .rpc('get_curator_groups')
        .abortSignal(signal)
      if (result.error) throw dataApiError(result.error, result.status)
      if (!Array.isArray(result.data) || result.data.length > 200)
        throw new Error('Invalid curator group list')
      return result.data.map(readGroup)
    },
  }
}

export function curatorGroupDayQuery(
  owner: string,
  group: string,
  day: string,
) {
  return {
    queryKey: ['curator-day', owner, group, day],
    gcTime: 0,
    retry: false,
    async queryFn({ signal }: { signal: AbortSignal }) {
      const result = await requireSupabaseClient()
        .rpc('get_curator_group_day', { p_group: group, p_day: day })
        .abortSignal(signal)
      if (result.error) throw dataApiError(result.error, result.status)
      const data = record(result.data)
      if (
        !Array.isArray(data.students) ||
        data.students.length > 150 ||
        !Array.isArray(data.lessons) ||
        data.lessons.length > 100 ||
        typeof data.covered !== 'boolean' ||
        typeof data.rosterSize !== 'number' ||
        !Number.isSafeInteger(data.rosterSize) ||
        data.rosterSize < 0
      )
        throw new Error('Invalid curator group view')
      return {
        covered: data.covered,
        rosterSize: data.rosterSize,
        students: data.students.map((name: unknown) => readText(name, 120)),
        lessons: data.lessons.map(readLesson),
      }
    },
  }
}
