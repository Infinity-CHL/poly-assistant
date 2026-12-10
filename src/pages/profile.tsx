import { ProfileBadge } from '@/entities/achievement'
import { AchievementCollection } from '@/widgets/achievement-collection'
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

export default function ProfilePage() {
  const auth = useAuth()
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
      <Card className="flex min-w-0 flex-wrap items-center gap-x-6 gap-y-4">
        <AvatarEditor key={auth.user?.id} />
        <div className="min-w-0 flex-1 basis-44">
          <h2 className="text-h2 font-semibold wrap-anywhere">
            {normalizeProfileName(auth.profile?.display_name ?? '') ??
              'Студент'}
            <ProfileBadge owner={auth.user?.id} />
          </h2>
          <p className="mt-1 text-sm text-muted-foreground wrap-anywhere">
            {auth.user?.email}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Badge tone="brand">
              {groups.data
                ? 'Группа ' + groups.data.code
                : groups.isFetching
                  ? 'Загружаем группу…'
                  : 'Группа недоступна'}
            </Badge>
            <Badge>
              {subgroup
                ? 'Подгруппа ' + subgroup.code
                : auth.profile?.subgroup_id
                  ? 'Подгруппа недоступна'
                  : 'Без подгруппы'}
            </Badge>
          </div>
        </div>
      </Card>
      <Card>
        <h2 className="mb-4 text-h3 font-semibold">Личные данные</h2>
        <ProfileForm key={auth.user?.id} />
      </Card>
      {import.meta.env.VITE_PIONEER_ENABLED === 'true' && auth.user && (
        <AchievementCollection key={auth.user.id} owner={auth.user.id} />
      )}
    </div>
  )
}
