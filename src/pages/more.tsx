import { ProfileBadge } from '@/entities/achievement'
import { useTranslation } from 'react-i18next'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { version } from '../../package.json'
import { curatorAssignmentsQuery, curatorGroupsQuery } from '@/entities/staff'
import { scheduleQueries } from '@/entities/schedule'
import { useAuth } from '@/features/auth'
import { normalizeProfileName } from '@/shared/lib/profile-name'
import { routes, settingsSections } from '@/shared/config/routes'
import { isAccessError, readableQueryData } from '@/shared/api/query-errors'
import { Icon } from '@/shared/ui/icon'
import { Badge } from '@/shared/ui/surfaces'
import { ProfileAvatar } from '@/entities/profile'
import { SettingsGroup, SettingsRow } from '@/shared/ui/settings-menu'

export default function MorePage() {
  const { t } = useTranslation()
  const { user, profile } = useAuth()
  const userId = user?.id ?? ''
  const groupId = profile?.group_id
  const guest = user?.is_anonymous === true
  const name = guest ? t('guestStudent') : (normalizeProfileName(profile?.display_name ?? '') ?? t('profileStudent'))
  const group = useQuery({
    ...scheduleQueries.groups(userId),
    enabled: !guest && Boolean(userId && groupId),
    select: (groups) => groups.find(({ id }) => id === groupId),
    staleTime: 60_000,
  })
  const staffEnabled = !guest && import.meta.env.VITE_STAFF_CONSOLE_ENABLED === 'true'
  const admin = useQuery({
    ...curatorAssignmentsQuery(userId, userId),
    enabled: staffEnabled && Boolean(userId),
  })
  const curator = useQuery({
    ...curatorGroupsQuery(userId),
    enabled: staffEnabled && Boolean(userId) && isAccessError(admin.error),
  })
  const staffPage =
    staffEnabled && userId
      ? admin.isSuccess
        ? routes.admin
        : curator.isSuccess
          ? routes.curator
          : null
      : null
  const code = readableQueryData(group)?.code
  const groupLabel = guest ? t('guestMode') : code
    ? t('profileGroup', { code })
    : !groupId
      ? t('profileGroupMissing')
      : group.isPending
        ? t('profileGroupLoading')
        : t('profileGroupUnavailable')

  return (
    <div className="mx-auto grid max-w-3xl gap-5">
      <Link
        to={routes.profile}
        data-winter-cap
        className="flex min-h-20 min-w-0 items-center gap-3 rounded-xl border border-border bg-surface px-3 py-3 hover:bg-muted sm:px-4"
      >
        <ProfileAvatar
          owner={user?.id}
          path={profile?.avatar_path}
          name={name}
          className="size-11 text-base"
        />
        <span className="min-w-0 flex-1">
          <span className="sr-only">{t('profile')}</span>
          <span className="block font-semibold wrap-anywhere">
            {name}
            <ProfileBadge owner={user?.id} />
          </span>
          <span className="block text-sm text-muted-foreground wrap-anywhere">
            {groupLabel}
          </span>
        </span>
        <Icon name="right" className="size-4 text-muted-foreground" />
      </Link>
      <div className="grid min-w-0 items-start gap-5 sm:grid-cols-2">
        <SettingsGroup title={t('universitySection')}>
          <SettingsRow
            to={routes.internationalApp}
            title={t('support')}
            icon="info"
          />
          <SettingsRow
            to={routes.documents}
            title={t('documents')}
            icon="documents"
          />
          <SettingsRow
            to={routes.navigation}
            title={t('campuses')}
            icon="navigation"
          />
          <SettingsRow
            to={routes.notifications}
            title={t('notifications')}
            icon="notifications"
          />
        </SettingsGroup>
        <SettingsGroup title={t('appSection')}>
          <SettingsRow to={routes.settings} title={t('settings')} icon="settings" />
          <SettingsRow
            to={routes.settings + '#' + settingsSections.feedback}
            title={t('feedbackSection')}
            icon="feedback"
          />
          <SettingsRow
            to={routes.settings + '#' + settingsSections.about}
            title={t('welcomeTitle')}
            icon="info"
          />
        </SettingsGroup>
      </div>
      {staffPage && (
        <SettingsGroup title={t('staffSection')}>
          <SettingsRow
            to={staffPage}
            title={
              staffPage === routes.admin
                ? t('adminTitle')
                : t('curatorTitle')
            }
            icon="settings"
          />
        </SettingsGroup>
      )}
      <footer className="flex items-center gap-2 px-1 text-xs text-muted-foreground">
        <span>{t('versionLabel')} {version}</span>
        <Badge tone="brand">Beta</Badge>
      </footer>
    </div>
  )
}
