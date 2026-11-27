import { Suspense } from 'react'
import {
  Bell,
  Bot,
  CalendarDays,
  ClipboardList,
  FileText,
  House,
  MapPin,
  UserRound,
} from 'lucide-react'
import { Link, NavLink, Outlet } from 'react-router'
import { routes } from '@/shared/config/routes'
import { cn } from '@/shared/lib/utils'

const links = [
  { to: routes.home, label: 'Главная', icon: House },
  { to: routes.assistant, label: 'Ассистент', icon: Bot },
  { to: routes.schedule, label: 'Расписание', icon: CalendarDays },
  { to: routes.tasks, label: 'Задачи', icon: ClipboardList },
  { to: routes.navigation, label: 'Навигация', icon: MapPin },
  { to: routes.documents, label: 'Документы', icon: FileText },
  { to: routes.notifications, label: 'Уведомления', icon: Bell },
  { to: routes.profile, label: 'Профиль', icon: UserRound },
]

export function AppLayout() {
  return (
    <div className="app-layout">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:z-30 focus:bg-background focus:p-3"
      >
        К содержимому
      </a>
      <header className="app-header border-b border-border bg-background py-3 font-semibold">
        <Link to={routes.home}>Poly Assistant</Link>
      </header>
      <nav
        className="app-nav border-border bg-background"
        aria-label="Основная навигация"
      >
        <ul className="grid grid-cols-4 gap-1 md:grid-cols-1">
          {links.map(({ to, label, icon: Icon }) => (
            <li key={to} className="min-w-0">
              <NavLink
                to={to}
                end={to === routes.home}
                className={({ isActive }) =>
                  cn(
                    'flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-md py-1 text-center text-[0.6875rem] leading-tight wrap-anywhere hover:bg-accent focus-visible:outline-2 md:flex-row md:justify-start md:gap-2 md:px-3 md:text-sm',
                    isActive && 'bg-accent font-semibold',
                  )
                }
              >
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                <span>{label}</span>
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <main id="main-content" tabIndex={-1} className="app-main min-w-0 py-6">
        <Suspense fallback={<p role="status">Загрузка страницы…</p>}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  )
}
