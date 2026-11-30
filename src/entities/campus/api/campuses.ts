import { queryOptions } from '@tanstack/react-query'
import { dataApiError } from '@/shared/api/query-errors'
import { requireSupabaseClient } from '@/shared/api/supabase'

export const campusQuery = queryOptions({
  queryKey: ['campus-directory'],
  staleTime: 300_000,
  async queryFn({ signal }) {
    const client = requireSupabaseClient()
    const [buildings, rooms] = await Promise.all([
      client
        .from('buildings')
        .select('id,code,name,address')
        .order('name')
        .abortSignal(signal),
      client
        .from('rooms')
        .select('id,building_id,code')
        .order('code')
        .abortSignal(signal),
    ])
    if (buildings.error) throw dataApiError(buildings.error, buildings.status)
    if (rooms.error) throw dataApiError(rooms.error, rooms.status)
    return { buildings: buildings.data, rooms: rooms.data }
  },
})
