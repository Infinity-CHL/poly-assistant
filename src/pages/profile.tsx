import { useTranslation } from 'react-i18next'
import { AchievementCollection, ProfileBadgePicker } from '@/widgets/achievement-collection'
import {
  AvatarEditor,
  ProfileForm,
  useProfileSubgroups,
} from '@/widgets/profile'
import { useQuery } from '@tanstack/react-query'
import { scheduleQueries } from '@/entities/schedule'
import { useAuth } from '@/features/auth'
import { normalizeProfileName } from '@/shared/lib/profile-name'
import { Badge, Card } from '@/shared/ui/surfaces'
import { AccountSignOut } from '@/widgets/account-sign-out'

export default function ProfilePage() {
  const { t } = useTranslation()
  const auth = useAuth()
  const badgesEnabled = import.meta.env.VITE_PIONEER_ENABLED === 'true'
  const groupId = auth.profile?.group_id ?? ''
  const groups = useQuery({
    ...scheduleQueries.groups(auth.user?.id ?? ''),
    enabled: Boolean(auth.user && groupId),
    staleTime: 60_000,
    select: (items) => items.find(({ id }) => id === groupId),
  })
  const subgroups = useProfileSubgroups(groupId)
  const subgroup = subgroups.data?.find(
    ({ id }) => id === auth.profile?.subgroup_id,
  )
  return (
    <div className="mx-auto grid max-w-3xl gap-4">
      <Card className="flex min-w-0 flex-col items-center gap-4 text-center sm:items-start sm:flex-row sm:text-start">
        <AvatarEditor key={auth.user?.id} />
        <div className="min-w-0 w-full flex-1">
          <div className="flex min-w-0 flex-wrap items-center justify-center gap-1 sm:justify-start">
            <h2 className="min-w-0 text-h2 font-semibold wrap-anywhere">
              {normalizeProfileName(auth.profile?.display_name ?? '') ?? t('profileStudent')}
            </h2>
            {badgesEnabled && auth.user && (
              <ProfileBadgePicker key={auth.user.id} owner={auth.user.id} />
            )}
          </div>
          <p className="mt-1 text-sm text-muted-foreground wrap-anywhere">
            {auth.user?.email}
          </p>
          <div className="mt-3 flex flex-wrap justify-center gap-2 sm:justify-start">
            <Badge tone="brand">
              {groups.data
                ? t('profileGroup', { code: groups.data.code })
                : groups.isFetching
                  ? t('profileGroupLoading')
                  : t(groupId ? 'profileGroupUnavailable' : 'profileGroupMissing')}
            </Badge>
            <Badge>
              {subgroup
                ? t('profileSubgroup', { code: subgroup.code })
                : auth.profile?.subgroup_id
                  ? t('profileSubgroupUnavailable')
                  : t('profileNoSubgroup')}
            </Badge>
          </div>
        </div>
      </Card>
      <Card>
        <h2 className="mb-4 text-h3 font-semibold">{t('profilePersonalData')}</h2>
        <ProfileForm key={auth.user?.id} />
      </Card>
      {badgesEnabled && auth.user && (
        <AchievementCollection key={auth.user.id} owner={auth.user.id} />
      )}
      <div className="grid"><AccountSignOut /></div>
    </div>
  )
}
