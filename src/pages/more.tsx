import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { version } from '../../package.json'
import { scheduleQueries } from '@/entities/schedule'
import { useAuth } from '@/features/auth'
import { routes, settingsSections } from '@/shared/config/routes'
import { readableQueryData } from '@/shared/api/query-errors'
import { Icon, type IconName } from '@/shared/ui/icon'
import { Badge } from '@/shared/ui/surfaces'
import { ProfileAvatar } from '@/entities/profile'

type MenuItem = { to: string; title: string; icon: IconName }
type MenuGroup = { id: string; title: string; items: MenuItem[] }

const university: MenuGroup = {
  id: 'university',
  title: 'Университет',
  items: [
    { to: routes.documents, title: 'Документы и справки', icon: 'documents' },
    { to: routes.navigation, title: 'Кампусы', icon: 'navigation' },
    { to: routes.notifications, title: 'Уведомления', icon: 'notifications' },
  ],
}

const personalization: MenuGroup = {
  id: 'personalization',
  title: 'Персонализация',
  items: [{ to: routes.settings, title: 'Настройки', icon: 'settings' }],
}

const about: MenuGroup = {
  id: 'about-poly',
  title: 'О Поли',
  items: [
    {
      to: routes.settings + '#' + settingsSections.about,
      title: 'О приложении',
      icon: 'info',
    },
    {
      to: routes.settings + '#' + settingsSections.install,
      title: 'Установка приложения',
      icon: 'monitor',
    },
    {
      to: routes.settings + '#' + settingsSections.privacy,
      title: 'Конфиденциальность',
      icon: 'profile',
    },
    {
      to: routes.settings + '#' + settingsSections.feedback,
      title: 'Обратная связь и сотрудничество',
      icon: 'feedback',
    },
  ],
}

function MoreMenu({ id, title, items }: MenuGroup) {
  const labelId = 'more-' + id
  return (
    <section aria-labelledby={labelId} className="min-w-0">
      <h2
        id={labelId}
        className="mb-2 px-1 text-sm font-semibold text-muted-foreground"
      >
        {title}
      </h2>
      <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
        {items.map(({ to, title, icon }) => (
          <li key={to}>
            <Link
              to={to}
              className="flex min-h-14 items-center gap-3 rounded-md px-3 py-2 text-sm font-semibold hover:bg-muted"
            >
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground">
                <Icon name={icon} />
              </span>
              <span className="min-w-0 flex-1 wrap-anywhere">{title}</span>
              <Icon name="right" className="size-4 text-muted-foreground" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

export default function MorePage() {
  const { user, profile } = useAuth()
  const userId = user?.id ?? ''
  const groupId = profile?.group_id
  const name = profile?.display_name?.trim() || 'Студент'
  const group = useQuery({
    ...scheduleQueries.groups(userId),
    enabled: Boolean(userId && groupId),
    select: (groups) => groups.find(({ id }) => id === groupId),
    staleTime: 60_000,
  })
  const code = readableQueryData(group)?.code
  const groupLabel = code
    ? 'Группа ' + code
    : !groupId
      ? 'Группа не выбрана'
      : group.isPending
        ? 'Загружаем группу…'
        : 'Группа недоступна'

  return (
    <div className="mx-auto grid max-w-3xl gap-5">
      <Link
        to={routes.profile}
        className="flex min-h-20 min-w-0 items-center gap-3 rounded-xl border border-border bg-surface px-3 py-3 hover:bg-muted sm:px-4"
      >
        <ProfileAvatar
          owner={user?.id}
          path={profile?.avatar_path}
          name={name}
          className="size-11 text-base"
        />
        <span className="min-w-0 flex-1">
          <span className="sr-only">Профиль</span>
          <span className="block font-semibold wrap-anywhere">{name}</span>
          <span className="block text-sm text-muted-foreground wrap-anywhere">
            {groupLabel}
          </span>
        </span>
        <Icon name="right" className="size-4 text-muted-foreground" />
      </Link>
      <div className="grid min-w-0 items-start gap-5 sm:grid-cols-2">
        <div className="grid min-w-0 gap-5">
          <MoreMenu {...university} />
          <MoreMenu {...personalization} />
        </div>
        <MoreMenu {...about} />
      </div>
      <footer className="flex items-center gap-2 px-1 text-xs text-muted-foreground">
        <span>Версия {version}</span>
        <Badge tone="brand">Beta</Badge>
      </footer>
    </div>
  )
}
