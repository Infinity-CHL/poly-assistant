import { useQuery } from '@tanstack/react-query'
import { productMetricsQuery } from '@/entities/staff'
import { Card } from '@/shared/ui/surfaces'
import { ErrorState, LoadingState } from '@/shared/ui/states'

export function ProductMetrics({ owner }: { owner: string }) {
  const result = useQuery(productMetricsQuery(owner))
  const data = result.isError ? null : result.data
  const completed =
    data?.counters.find(({ key }) => key === 'aiCompleted')?.value ?? 0
  const failed =
    data?.counters.find(({ key }) => key === 'aiErrors')?.value ?? 0
  const total =
    data?.counters.find(({ key }) => key === 'aiAnswers')?.value ?? 0
  return (
    <section aria-labelledby="product-metrics" className="space-y-2">
      <h2 id="product-metrics" className="text-h2 font-semibold wrap-anywhere">
        Метрики использования
      </h2>
      <p className="text-sm text-muted-foreground">
        Учтённые события за 30 дней по московскому времени.
      </p>
      {result.isPending && <LoadingState />}
      {result.isError && (
        <ErrorState
          message="Метрики недоступны."
          retry={() => void result.refetch()}
        />
      )}
      {data && (
        <>
          <dl className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {data.counters.map(({ key, label, value }) => (
              <Card key={key} className="wrap-anywhere">
                <dt>{label}</dt>
                <dd className="text-h3 font-semibold wrap-anywhere">{value}</dd>
              </Card>
            ))}
          </dl>
          {data.apiAverageMs !== null && (
            <p>Среднее время HTTP-запроса чата {data.apiAverageMs} мс.</p>
          )}
          {total > 0 && (
            <p>
              Успешные ответы {Math.round((completed / total) * 100)}%, ошибки{' '}
              {Math.round((failed / total) * 100)}%.
            </p>
          )}
          {data.registrations.length > 0 && (
            <details className="rounded-lg border border-border p-3">
              <summary className="cursor-pointer">Регистрации по дням</summary>
              <ul className="grid gap-1 pt-2">
                {data.registrations.map(({ day, count }) => (
                  <li key={day}>
                    <time dateTime={day}>
                      {day.split('-').reverse().join('.')}
                    </time>{' '}
                    · {count}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </section>
  )
}
