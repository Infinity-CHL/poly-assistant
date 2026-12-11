import { dataApiError } from '../../../shared/api/query-errors.ts'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/shared/api/database.types'
import {
  addCalendarDays,
  isoWeekday,
  moscowInstant,
} from '../../../shared/lib/moscow-date.ts'

type Client = SupabaseClient<Database>
export type ScheduleEntry =
  Database['public']['Views']['schedule_calendar']['Row']
export type ScheduleMode = 'regular' | 'session'

export interface ScheduleSelection {
  groupId: string
  subgroupId?: string
}

function lessons(client: Client, selection: ScheduleSelection) {
  const query = client
    .from('schedule_calendar')
    .select()
    .eq('group_id', selection.groupId)
  if (selection.subgroupId) {
    if (
      !/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(selection.subgroupId)
    ) {
      throw new TypeError('Некорректный идентификатор подгруппы')
    }
    return query.or(
      'audience.neq.subgroups,subgroup_ids.cs.{' + selection.subgroupId + '}',
    )
  }
  return query
}

export function createScheduleReader(client: Client, signal?: AbortSignal) {
  async function between(
    selection: ScheduleSelection,
    start: string,
    end: string,
    session = false,
  ) {
    const from = moscowInstant(start)
    const until = moscowInstant(end)
    if (from >= until) throw new RangeError('Некорректный период расписания')

    const pageSize = 250
    const all: ScheduleEntry[] = []
    for (let offset = 0; ; offset += pageSize) {
      const query = lessons(client, selection)
        .gte('starts_at', from)
        .lt('starts_at', until)
      if (session) query.eq('in_session', true)
      if (signal) query.abortSignal(signal)
      const { data, error, status } = await query
        .order('starts_at')
        .order('id')
        .range(offset, offset + pageSize - 1)
      if (error) throw dataApiError(error, status)
      all.push(...data)
      if (data.length < pageSize) return all
    }
  }

  return {
    between,
    async groups() {
      const { data, error, status } = await client
        .from('academic_groups')
        .select('id,code')
        .not('code', 'like', 'FIXTURE-%')
        .not('code', 'like', 'DEMO-%')
        .order('code')
      if (error) throw dataApiError(error, status)
      return data
    },

    day(selection: ScheduleSelection, date: string) {
      return between(selection, date, addCalendarDays(date, 1))
    },

    week(selection: ScheduleSelection, date: string) {
      const monday = addCalendarDays(date, 1 - isoWeekday(date))
      return between(selection, monday, addCalendarDays(monday, 7))
    },

    async next(selection: ScheduleSelection, from = new Date()) {
      const query = lessons(client, selection)
      if (signal) query.abortSignal(signal)
      const { data, error, status } = await query
        .eq('status', 'scheduled')
        .gte('starts_at', from.toISOString())
        .order('starts_at')
        .order('id')
        .limit(1)
        .maybeSingle()
      if (error) throw dataApiError(error, status)
      return data
    },

    session(
      selection: ScheduleSelection,
      periodStart: string,
      periodEnd: string,
    ) {
      return between(selection, periodStart, periodEnd, true)
    },

    async roomOccurrences(selection: ScheduleSelection, digits: string) {
      if (!/^\d{3,6}$/.test(digits)) return []
      const rows: Pick<ScheduleEntry, 'room_id' | 'location_label' | 'locations'>[] = []
      const pageSize = 250
      for (let offset = 0; ; offset += pageSize) {
        const query = lessons(client, selection)
          .ilike('location_label', '%' + digits + '%')
          .eq('status', 'scheduled')
          .order('id')
          .range(offset, offset + pageSize - 1)
        if (signal) query.abortSignal(signal)
        const { data, error, status } = await query
        if (error) throw dataApiError(error, status)
        rows.push(...data)
        if (data.length < pageSize) return rows
      }
    },

    async subgroupNames(ids: string[]) {
      const { data, error, status } = await client
        .from('academic_subgroups')
        .select('id,code')
        .in('id', ids)
      if (error) throw dataApiError(error, status)
      return data
    },

    async coverageRange(groupId: string, start: string, end: string, mode?: ScheduleMode) {
      const query = client
        .from('schedule_sync_scopes')
        .select('period_start,period_end,last_synced_at,last_changed_at')
        .eq('group_id', groupId)
        .lt('period_start', end)
        .gt('period_end', start)
      if (mode) query.eq('mode', mode)
      if (signal) query.abortSignal(signal)
      const { data, error, status } = await query
      if (error) throw dataApiError(error, status)
      return data
    },

    async coverage(groupId: string, date: string) {
      const { data, error, status } = await client
        .from('schedule_sync_scopes')
        .select('last_synced_at')
        .eq('group_id', groupId)
        .lte('period_start', date)
        .gt('period_end', date)
        .order('last_synced_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      if (error) throw dataApiError(error, status)
      return data
    },

    async lastSync(groupId: string, mode: ScheduleMode) {
      const { data, error, status } = await client
        .from('schedule_sync_scopes')
        .select('last_synced_at,last_changed_at,period_start,period_end')
        .eq('group_id', groupId)
        .eq('mode', mode)
        .order('last_synced_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      if (error) throw dataApiError(error, status)
      return data
    },
  }
}
