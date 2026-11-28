import { useSearchParams } from 'react-router'
import { useAuth } from '@/features/auth'
import { parseCalendarDate } from '@/shared/lib/moscow-date'
import { PageHeader } from '@/shared/ui/page-heading'
import { EmptyState } from '@/shared/ui/states'
import { ScheduleView } from '@/widgets/schedule'

export default function SchedulePage() {
  const { user, profile } = useAuth()
  const [params] = useSearchParams()
  const date = params.get('date')
  let initialDate: string | undefined
  if (date)
    try {
      parseCalendarDate(date)
      initialDate = date
    } catch {
      /* Invalid links fall back to today. */
    }
  return (
    <>
      <PageHeader title="Пары" />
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
          title="Выбери учебную группу"
          description="Пары появятся после настройки профиля."
        />
      )}
    </>
  )
}
