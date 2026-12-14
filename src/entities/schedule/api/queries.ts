import { addCalendarDays, isoWeekday } from '@/shared/lib/moscow-date'
import { queryOptions } from '@tanstack/react-query'
import { getSupabaseClient } from '@/shared/api/supabase'
import {
  createScheduleReader,
  type ScheduleMode,
  type ScheduleSelection,
} from './reader'

function reader(signal?: AbortSignal) {
  const client = getSupabaseClient()
  if (!client) throw new Error('Supabase не настроен')
  return createScheduleReader(client, signal)
}

export const scheduleQueries = {
  groups: (viewerId: string) =>
    queryOptions({
      queryKey: ['schedule', viewerId, 'groups'],
      staleTime: 5 * 60_000,
      queryFn: () => reader().groups(),
    }),

  day: (viewerId: string, selection: ScheduleSelection, date: string) =>
    queryOptions({
      queryKey: ['schedule', viewerId, 'day', selection, date],
      staleTime: 60_000,
      queryFn: ({ signal }) => reader(signal).day(selection, date),
    }),

  week: (viewerId: string, selection: ScheduleSelection, date: string) => {
    const monday = addCalendarDays(date, 1 - isoWeekday(date))
    return queryOptions({
      queryKey: ['schedule', viewerId, 'week', selection, monday],
      staleTime: 60_000,
      queryFn: ({ signal }) => reader(signal).week(selection, monday),
    })
  },

  month: (
    viewerId: string,
    selection: ScheduleSelection,
    start: string,
    end: string,
  ) =>
    queryOptions({
      queryKey: ['schedule', viewerId, 'month', selection, start, end],
      staleTime: 60_000,
      queryFn: ({ signal }) => reader(signal).between(selection, start, end),
    }),

  next: (viewerId: string, selection: ScheduleSelection) =>
    queryOptions({
      queryKey: ['schedule', viewerId, 'next', selection],
      queryFn: ({ signal }) => reader(signal).next(selection),
    }),

  session: (
    viewerId: string,
    selection: ScheduleSelection,
    start: string,
    end: string,
  ) =>
    queryOptions({
      queryKey: ['schedule', viewerId, 'session', selection, start, end],
      staleTime: 60_000,
      queryFn: ({ signal }) => reader(signal).session(selection, start, end),
    }),

  roomOccurrences: (viewerId: string, selection: ScheduleSelection, digits: string) =>
    queryOptions({
      queryKey: ['schedule', viewerId, 'rooms', selection, digits],
      staleTime: 60_000,
      queryFn: ({ signal }) => reader(signal).roomOccurrences(selection, digits),
    }),

  subgroupNames: (ids: string[]) =>
    queryOptions({
      queryKey: ['schedule', 'subgroup-names', ids],
      queryFn: () => reader().subgroupNames(ids),
    }),
  coverageRange: (
    viewerId: string,
    groupId: string,
    start: string,
    end: string,
    mode?: ScheduleMode,
  ) =>
    queryOptions({
      queryKey: ['schedule', viewerId, 'coverage-range', groupId, start, end, mode],
      queryFn: ({ signal }) => reader(signal).coverageRange(groupId, start, end, mode),
    }),
  lastSync: (viewerId: string, groupId: string, mode: ScheduleMode) =>
    queryOptions({
      queryKey: ['schedule', viewerId, 'last-sync', groupId, mode],
      queryFn: () => reader().lastSync(groupId, mode),
    }),
}
