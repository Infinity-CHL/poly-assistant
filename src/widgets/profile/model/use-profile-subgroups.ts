import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/features/auth'
import { getSupabaseClient } from '@/shared/api/supabase'

export function useProfileSubgroups(group: string) {
  const { user } = useAuth()
  const client = getSupabaseClient()
  return useQuery({
    queryKey: ['profile-subgroups', user?.id, group],
    enabled: Boolean(client && group && user),
    queryFn: async ({ signal }) => {
      const { data, error } = await client!
        .from('academic_subgroups')
        .select('id,code')
        .eq('group_id', group)
        .order('code')
        .abortSignal(signal)
      if (error) throw error
      return data
    },
  })
}
