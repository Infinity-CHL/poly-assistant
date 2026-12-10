import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router'
import { useAuth } from '@/features/auth'
import { validCalendarDate } from '@/shared/lib/data-validation'
import { EmptyState } from '@/shared/ui/states'
import { ScheduleView } from '@/widgets/schedule'

export default function SchedulePage() {
  const { t } = useTranslation()
  const { user, profile } = useAuth()
  const [params] = useSearchParams()
  const date = params.get('date')
  const initialDate = validCalendarDate(date) ? date : undefined
  return (
    <>
      {user && profile?.group_id ? (
        <ScheduleView
          key={profile.group_id + initialDate}
          viewerId={user.id}
          selection={{
            groupId: profile.group_id,
            subgroupId: profile.subgroup_id ?? undefined,
          }}
          initialDate={initialDate}
        />
      ) : (
        <EmptyState
          icon="schedule"
          title={t('chooseGroup')}
          description={t('chooseGroupHint')}
        />
      )}
    </>
  )
}
