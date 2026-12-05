import { requireSupabaseClient } from '@/shared/api/supabase'
import { dataApiError } from '@/shared/api/query-errors'
import { readUuid } from '@/shared/lib/data-validation'

export const staffRoles = ['student', 'curator', 'admin'] as const
export type StaffRole = (typeof staffRoles)[number]

function readRole(value: unknown): StaffRole {
  if (value === 'student' || value === 'curator' || value === 'admin')
    return value
  throw new Error('Invalid staff role')
}

function object(value: unknown): Record<string, unknown> {
  if (value && typeof value === 'object' && !Array.isArray(value))
    return value as Record<string, unknown>
  throw new Error('Invalid staff response')
}

function count(value: unknown) {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0)
    return value
  throw new Error('Invalid staff count')
}

export function readAdminDashboard(value: unknown) {
  const overview = object(value)
  if (
    typeof overview.hasMore !== 'boolean' ||
    !Array.isArray(overview.accounts) ||
    overview.accounts.length > 20
  )
    throw new Error('Invalid staff response')
  return {
    users: count(overview.users),
    groups: count(overview.groups),
    campuses: count(overview.campuses),
    documents: count(overview.documents),
    hasMore: overview.hasMore,
    accounts: overview.accounts.map((record: unknown) => {
      const row = object(record)
      const id = readUuid(row.id)
      if (
        !id ||
        (row.display_name !== null && typeof row.display_name !== 'string') ||
        (row.group_code !== null && typeof row.group_code !== 'string')
      )
        throw new Error('Invalid account row')
      return {
        id,
        name: row.display_name,
        group: row.group_code,
        role: readRole(row.role),
      }
    }),
  }
}

export function adminDashboardQuery(
  owner: string,
  search: string,
  role: 'all' | StaffRole,
  page: number,
) {
  return {
    queryKey: ['admin-dashboard', owner, search, role, page],
    gcTime: 0,
    retry: false,
    async queryFn({ signal }: { signal: AbortSignal }) {
      const result = await requireSupabaseClient()
        .rpc('get_admin_dashboard', {
          p_query: search,
          p_role: role,
          p_page: page,
        })
        .abortSignal(signal)
      if (result.error) throw dataApiError(result.error, result.status)
      return readAdminDashboard(result.data)
    },
  }
}
