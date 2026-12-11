import { useTranslation } from 'react-i18next'
import { useQuery } from '@tanstack/react-query'
import { tasksQuery } from '@/entities/task'
import { useAuth } from '@/features/auth'
import { readableQueryData } from '@/shared/api/query-errors'
import { routes } from '@/shared/config/routes'
import { validTimestamp } from '@/shared/lib/data-validation'
import { isDocumentExpiryTask } from '@/shared/lib/document-expiry-task'
import { moscowDay } from '@/shared/lib/student-date'
import { ButtonLink } from '@/shared/ui/button'
import { Icon } from '@/shared/ui/icon'
import { Skeleton, SkeletonStatus } from '@/shared/ui/skeleton'
import { ErrorState } from '@/shared/ui/states'
import { Card } from '@/shared/ui/surfaces'

export function InternationalDocuments() {
  const { t, i18n } = useTranslation(['international', 'common'])
  const owner = useAuth().user?.id ?? ''
  const query = useQuery({ ...tasksQuery(owner), enabled: Boolean(owner) })
  const documents = readableQueryData(query)?.filter(
    (task) => isDocumentExpiryTask(task) && validTimestamp(task.due_at),
  )
  const format = new Intl.DateTimeFormat(i18n.resolvedLanguage, {
    dateStyle: 'medium',
    timeZone: 'Europe/Moscow',
  })
  return (
    <Card className="grid gap-3">
      <h2 className="text-h3 font-semibold">{t('myDocuments')}</h2>
      {query.isPending && (
        <SkeletonStatus label={t('loadingPage', { ns: 'common' })}>
          <Skeleton className="w-40" />
        </SkeletonStatus>
      )}
      {query.isError && (
        <ErrorState
          message={t('taskLoadFailed', { ns: 'common' })}
          retry={() => void query.refetch()}
        />
      )}
      {documents?.length ? (
        <ul className="grid gap-2">
          {documents.map((task) => {
            const date = new Date(task.due_at ?? '')
            return (
              <li
                key={task.id}
                className="flex flex-wrap justify-between gap-2 text-sm wrap-anywhere"
              >
                <span className="font-medium">{task.title}</span>
                <time dateTime={moscowDay(date)}>{format.format(date)}</time>
              </li>
            )
          })}
        </ul>
      ) : (
        documents && (
          <p className="text-sm text-muted-foreground">
            {t('myDocumentsEmpty')}
          </p>
        )
      )}
      <ButtonLink
        variant="outline"
        className="justify-self-start"
        to={routes.tasks + '?template=document-expiry'}
      >
        <Icon name="schedule" /> {t('trackDocument')}
      </ButtonLink>
    </Card>
  )
}
