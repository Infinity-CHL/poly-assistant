import { queryOptions } from '@tanstack/react-query'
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
    if (buildings.error) throw buildings.error
    if (rooms.error) throw rooms.error
    return { buildings: buildings.data, rooms: rooms.data }
  },
})
