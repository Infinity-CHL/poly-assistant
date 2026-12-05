import { queryOptions } from '@tanstack/react-query'
import { requireSupabaseClient } from '@/shared/api/supabase'

export const pioneerEdition = 'poly-pioneer-2026'
export const pioneerCapacity = 100

export function achievementCollectionQuery(owner: string) {
  return queryOptions({
    queryKey: ['achievement-collection', owner],
    queryFn: async ({ signal }) => {
      const { data, error } = await requireSupabaseClient()
        .from('achievement_awards')
        .select('edition_id, serial, awarded_at')
        .eq('owner_id', owner)
        .order('awarded_at')
        .abortSignal(signal)
      if (error) throw error
      return data
    },
  })
}

export function pioneerStatsQuery(owner: string) {
  return queryOptions({
    queryKey: ['pioneer-stats', owner],
    queryFn: async ({ signal }) => {
      const { data, error } = await requireSupabaseClient()
        .rpc('get_pioneer_stats')
        .abortSignal(signal)
      if (error) throw error
      if (data && typeof data === 'object' && !Array.isArray(data)) {
        const { issued, capacity } = data
        if (
          typeof issued === 'number' &&
          Number.isSafeInteger(issued) &&
          typeof capacity === 'number' &&
          capacity === pioneerCapacity &&
          issued >= 0 &&
          issued <= capacity
        )
          return { issued, capacity }
      }
      throw new Error('Invalid collection statistics')
    },
  })
}
