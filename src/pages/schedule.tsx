import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router'
import { useAuth } from '@/features/auth'
import { validCalendarDate } from '@/shared/lib/data-validation'
import { scheduleDateParam } from '@/shared/lib/calendar-navigation'
import { EmptyState } from '@/shared/ui/states'
import { ScheduleView } from '@/widgets/schedule'

export default function SchedulePage() {
  const { t } = useTranslation()
  const { user, profile } = useAuth()
  const [params, setParams] = useSearchParams()
  const date = params.get('date')
  const selectedDate = validCalendarDate(date) ? date : undefined
  return (
    <>
      {user?.is_anonymous && <p className="mb-3 text-sm text-muted-foreground">{t('guestDemoSchedule')}</p>}
      {user && profile?.group_id ? (
        <ScheduleView
          key={user.id + ':' + profile.group_id}
          viewerId={user.id}
          selection={{
            groupId: profile.group_id,
            subgroupId: profile.subgroup_id ?? undefined,
          }}
          date={selectedDate}
          onDateChange={(day) => {
            const nextDate = scheduleDateParam(day)
            if (nextDate === params.get('date')) return
            const next = new URLSearchParams(params)
            if (nextDate === null) next.delete('date')
            else next.set('date', nextDate)
            setParams(next)
          }}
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
