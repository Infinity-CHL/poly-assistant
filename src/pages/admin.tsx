import { PioneerStats } from '@/widgets/achievement-collection'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/features/auth'
import {
  adminDashboardQuery,
  assignmentLogQuery,
  type StaffRole,
} from '@/entities/staff'
import { AdminGroupDrafts } from '@/widgets/staff/admin-group-drafts'
import { FeedbackInbox } from '@/widgets/staff/feedback-inbox'
import { StaffOperations } from '@/widgets/staff/operations'
import { ProductMetrics } from '@/widgets/staff/product-metrics'
import { CuratorAssignments } from '@/widgets/staff/curator-assignments'
import { moscowDateLabel, moscowClock } from '@/shared/lib/student-date'
import { isAccessError } from '@/shared/api/query-errors'
import { Button } from '@/shared/ui/button'
import { Input } from '@/shared/ui/fields'
import { Card } from '@/shared/ui/surfaces'
import { ErrorState, LoadingState } from '@/shared/ui/states'

const roles = {
  all: 'Все роли',
  student: 'Студент',
  curator: 'Куратор',
  admin: 'Администратор',
} as const

export default function AdminPage() {
  const owner = useAuth().user?.id ?? ''
  const [filter, setFilter] = useState<{
    search: string
    role: 'all' | StaffRole
    page: number
  }>({
    search: '',
    role: 'all',
    page: 0,
  })
  const dashboard = useQuery({
    ...adminDashboardQuery(owner, filter.search, filter.role, filter.page),
    enabled: Boolean(owner),
  })
  const [managed, setManaged] = useState<{
    id: string
    name: string | null
  } | null>(null)
  const accessDenied = isAccessError(dashboard.error)
  const data = dashboard.isError ? undefined : dashboard.data
  const log = useQuery({
    ...assignmentLogQuery(owner),
    enabled: Boolean(data && owner),
  })

  return (
    <>
      <h1 className="text-h1 font-semibold wrap-anywhere">Администрирование</h1>
      {dashboard.isPending && <LoadingState label="Загрузка панели…" />}
      {dashboard.isError &&
        (accessDenied ? (
          <ErrorState message="Для этого раздела нужны права администратора." />
        ) : (
          <ErrorState
            message="Не удалось загрузить панель."
            retry={() => void dashboard.refetch()}
          />
        ))}
      {data && (
        <dl className="grid grid-cols-2 gap-2 md:grid-cols-4">
          {(
            [
              ['Профили', data.users],
              ['Группы', data.groups],
              ['Кампусы', data.campuses],
              ['Документы', data.documents],
            ] as const
          ).map(([label, total]) => (
            <Card key={label} className="min-w-0 wrap-anywhere">
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className="text-h2 font-semibold wrap-anywhere">{total}</dd>
            </Card>
          ))}
        </dl>
      )}
      {import.meta.env.VITE_PIONEER_ENABLED === 'true' && data && (
        <PioneerStats owner={owner} />
      )}
      {!accessDenied && (
        <section aria-labelledby="accounts-heading" className="space-y-3">
          <h2
            id="accounts-heading"
            className="text-h2 font-semibold wrap-anywhere"
          >
            Пользователи
          </h2>
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault()
              const search = String(
                new FormData(event.currentTarget).get('search') ?? '',
              ).trim()
              setFilter((previous) => ({ ...previous, search, page: 0 }))
            }}
          >
            <label className="grid min-w-0 flex-1 basis-48 gap-1 text-sm">
              Имя или группа
              <Input type="search" name="search" maxLength={80} />
            </label>
            <Button type="submit">Найти</Button>
          </form>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Роль">
            {(Object.keys(roles) as (keyof typeof roles)[]).map((role) => (
              <Button
                key={role}
                variant={filter.role === role ? 'secondary' : 'outline'}
                aria-pressed={filter.role === role}
                onClick={() =>
                  setFilter((previous) => ({ ...previous, role, page: 0 }))
                }
              >
                {roles[role]}
              </Button>
            ))}
          </div>
          {data &&
            (data.accounts.length > 0 ? (
              <ul className="grid gap-2">
                {data.accounts.map((account) => (
                  <li key={account.id}>
                    <Card className="flex min-w-0 flex-wrap items-center justify-between gap-2 wrap-anywhere">
                      <div className="min-w-0">
                        <p className="font-semibold">
                          {account.name || 'Имя не указано'}
                        </p>
                        {account.group && (
                          <p className="text-sm text-muted-foreground">
                            {account.group}
                          </p>
                        )}
                      </div>
                      <p className="text-sm">{roles[account.role]}</p>
                      {account.role !== 'admin' && (
                        <Button
                          variant="ghost"
                          onClick={() => setManaged(account)}
                        >
                          Назначения
                        </Button>
                      )}
                    </Card>
                  </li>
                ))}
              </ul>
            ) : (
              <p role="status">Пользователи не найдены.</p>
            ))}
          {data && (filter.page > 0 || data.hasMore) && (
            <nav
              className="flex flex-wrap items-center gap-2"
              aria-label="Страницы пользователей"
            >
              <Button
                variant="outline"
                disabled={filter.page === 0}
                onClick={() =>
                  setFilter((previous) => ({
                    ...previous,
                    page: previous.page - 1,
                  }))
                }
              >
                Назад
              </Button>
              <span>Страница {filter.page + 1}</span>
              <Button
                variant="outline"
                disabled={!data.hasMore}
                onClick={() =>
                  setFilter((previous) => ({
                    ...previous,
                    page: previous.page + 1,
                  }))
                }
              >
                Дальше
              </Button>
            </nav>
          )}
        </section>
      )}
      {!accessDenied && managed && (
        <CuratorAssignments
          key={managed.id}
          owner={owner}
          account={managed}
          onClose={() => setManaged(null)}
        />
      )}
      {data && import.meta.env.VITE_PRODUCT_MEASUREMENT_ENABLED === 'true' && (
        <ProductMetrics owner={owner} />
      )}
      {data && import.meta.env.VITE_GROUP_DRAFTS_ENABLED === 'true' && (
        <AdminGroupDrafts owner={owner} />
      )}
      {data && import.meta.env.VITE_PRODUCT_FEEDBACK_ENABLED === 'true' && (
        <FeedbackInbox owner={owner} />
      )}
      {data && <StaffOperations owner={owner} />}
      {data && (
        <section aria-labelledby="staff-actions" className="space-y-2">
          <h2
            id="staff-actions"
            className="text-h2 font-semibold wrap-anywhere"
          >
            Журнал назначений
          </h2>
          {log.isPending && <LoadingState />}
          {log.isError && (
            <ErrorState
              message="Не удалось загрузить журнал."
              retry={() => void log.refetch()}
            />
          )}
          {log.data?.length === 0 && <p>Действий пока нет.</p>}
          {!!log.data?.length && (
            <ul className="space-y-2">
              {log.data.map((item) => (
                <li key={item.id} className="wrap-anywhere">
                  <span>
                    {item.assigned ? 'Назначение' : 'Отзыв назначения'} ·{' '}
                    {item.curator ?? 'Пользователь'}{' '}
                    {item.group_code && '· ' + item.group_code}
                  </span>
                  <time
                    dateTime={item.happened_at}
                    className="block text-sm text-muted-foreground"
                  >
                    {moscowDateLabel(new Date(item.happened_at))},{' '}
                    {moscowClock(item.happened_at)}
                  </time>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </>
  )
}
