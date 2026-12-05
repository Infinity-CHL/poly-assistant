import { useEffect, useRef } from 'react'
import { getSupabaseClient } from '@/shared/api/supabase'
import { routes } from '@/shared/config/routes'
import { moscowDay } from '@/shared/lib/student-date'

const surfaces = new Map([
  [routes.home, 'home'],
  [routes.schedule, 'schedule'],
  [routes.tasks, 'tasks'],
  [routes.documents, 'documents'],
] as const)

export function useProductActivity(
  owner: string | undefined,
  pathname: string,
) {
  const logged = useRef({ key: '', surfaces: new Set<string>() })
  useEffect(() => {
    if (import.meta.env.VITE_PRODUCT_MEASUREMENT_ENABLED !== 'true' || !owner)
      return
    const surface = [...surfaces].find(([path]) => path === pathname)?.[1]
    const client = getSupabaseClient()
    if (!surface || !client) return
    const key = owner + '/' + moscowDay()
    if (logged.current.key !== key)
      logged.current = { key, surfaces: new Set() }
    const seen = logged.current.surfaces
    if (seen.has(surface)) return
    seen.add(surface)
    void (async () => {
      try {
        const { error } = await client.rpc('record_product_activity', {
          p_surface: surface,
        })
        if (error) seen.delete(surface)
      } catch {
        seen.delete(surface)
      }
    })()
  }, [owner, pathname])
}
