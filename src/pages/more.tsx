import { Link } from 'react-router'
import { routes } from '@/shared/config/routes'
import { Icon, type IconName } from '@/shared/ui/icon'
import { PageHeader } from '@/shared/ui/page-heading'

const shortcuts: {
  to: string
  title: string
  icon: IconName
  color: string
}[] = [
  {
    to: routes.documents,
    title: 'Документы',
    icon: 'documents',
    color: 'bg-documents-surface text-documents-foreground',
  },
  {
    to: routes.navigation,
    title: 'Навигация',
    icon: 'navigation',
    color: 'bg-navigation-surface text-navigation-foreground',
  },
  {
    to: routes.notifications,
    title: 'Уведомления',
    icon: 'notifications',
    color: 'bg-schedule-surface text-schedule-foreground',
  },
  {
    to: routes.profile,
    title: 'Профиль',
    icon: 'profile',
    color: 'bg-assistant-surface text-accent-foreground',
  },
  {
    to: routes.settings,
    title: 'Настройки',
    icon: 'settings',
    color: 'bg-muted text-muted-foreground',
  },
]

export default function MorePage() {
  return (
    <>
      <PageHeader title="Ещё" />
      <ul className="grid max-w-xl gap-2">
        {shortcuts.map(({ to, title, icon, color }) => (
          <li key={to}>
            <Link
              to={to}
              className="flex min-h-16 items-center gap-3 rounded-lg border border-border bg-surface px-3 font-semibold transition-colors hover:bg-muted"
            >
              <span
                className={
                  'grid size-10 shrink-0 place-items-center rounded-md ' + color
                }
              >
                <Icon name={icon} variant="bold-duotone" />
              </span>
              <span className="grow">{title}</span>
              <Icon name="right" className="text-muted-foreground" />
            </Link>
          </li>
        ))}
      </ul>
    </>
  )
}
