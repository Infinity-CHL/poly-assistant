import { useAuth } from '@/features/auth'
import { Link, Navigate, Outlet } from 'react-router'
import { routes } from '@/shared/config/routes'
import { Icon } from '@/shared/ui/icon'

export function StaffLayout() {
  if (useAuth().user?.is_anonymous) return <Navigate to={routes.more} replace />
  return (
    <div className="app-content mx-auto min-w-0 max-w-5xl px-4 py-[max(1rem,env(safe-area-inset-top))] sm:px-8">
      <Link
        to={routes.home}
        className="inline-flex min-h-11 items-center gap-2 rounded-md text-sm font-semibold text-accent-foreground"
      >
        <Icon name="left" /> Главная
      </Link>
      <main className="min-w-0 space-y-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <Outlet />
      </main>
    </div>
  )
}
