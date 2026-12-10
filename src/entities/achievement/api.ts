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

export function pioneerCongratulationsQuery(owner: string) {
  return queryOptions({
    queryKey: ['pioneer-congratulations', owner],
    retry: false,
    refetchInterval: 60_000,
    queryFn: async ({ signal }) => {
      const { data, error } = await requireSupabaseClient()
        .from('achievement_awards')
        .select('serial')
        .eq('owner_id', owner)
        .eq('edition_id', pioneerEdition)
        .is('celebrated_at', null)
        .abortSignal(signal)
        .maybeSingle()
      if (error) throw error
      if (data === null) return null
      if (
        Array.isArray(data) ||
        typeof data?.serial !== 'number' ||
        !Number.isSafeInteger(data.serial) ||
        data.serial < 1 ||
        data.serial > pioneerCapacity
      )
        throw new Error('Invalid Pioneer award')
      return { serial: data.serial }
    },
  })
}

export async function acknowledgePioneer() {
  const { data, error } = await requireSupabaseClient().rpc(
    'acknowledge_poly_pioneer',
  )
  if (error || !data) throw error ?? new Error('Award unavailable')
}

export function profileBadgeQuery(owner: string) {
  return queryOptions({
    queryKey: ['profile-badge', owner],
    enabled: Boolean(owner && import.meta.env.VITE_PIONEER_ENABLED === 'true'),
    retry: false,
    queryFn: async ({ signal }) => {
      const { data, error } = await requireSupabaseClient()
        .from('achievement_awards')
        .select('edition_id,serial')
        .eq('owner_id', owner)
        .eq('displayed', true)
        .abortSignal(signal)
        .maybeSingle()
      if (error) throw error
      return data
    },
  })
}
export async function selectProfileBadge(edition: string | null) {
  const { data, error } = await requireSupabaseClient().rpc(
    'select_profile_badge',
    { p_edition: edition },
  )
  if (error || !data) throw error ?? new Error('Badge unavailable')
}
