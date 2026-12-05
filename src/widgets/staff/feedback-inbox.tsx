import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { adminFeedbackQuery, reviewFeedback } from '@/entities/feedback'
import { Button } from '@/shared/ui/button'
import { moscowDateLabel } from '@/shared/lib/student-date'
import { Card } from '@/shared/ui/surfaces'
import { ErrorState, LoadingState } from '@/shared/ui/states'

export function FeedbackInbox({ owner }: { owner: string }) {
  const query = adminFeedbackQuery(owner)
  const { data, isPending, isError, refetch } = useQuery(query)
  const cache = useQueryClient()
  const review = useMutation({
    mutationFn: reviewFeedback,
    onSuccess: () => cache.invalidateQueries({ queryKey: query.queryKey }),
  })
  return (
    <section aria-labelledby="feedback-inbox" className="space-y-3">
      <h2 id="feedback-inbox" className="text-h2 font-semibold wrap-anywhere">
        Обратная связь
      </h2>
      {isPending && <LoadingState />}
      {isError && (
        <ErrorState message="Отзывы недоступны." retry={() => void refetch()} />
      )}
      {review.isError && (
        <ErrorState message="Не удалось отметить обращение." />
      )}
      {data && !isError && (
        <>
          <p>
            Получено за 90 дней {data.received}.{' '}
            {data.average !== null && (
              <>
                Средняя оценка {data.average.toLocaleString('ru-RU')} из 5 по{' '}
                {data.rated} оценкам.
              </>
            )}
          </p>
          {!data.items.length && <p>Обращений пока нет.</p>}
          <ul className="grid gap-2">
            {data.items.map((item) => (
              <li key={item.id}>
                <Card className="space-y-1 wrap-anywhere">
                  <h3 className="font-semibold">
                    {item.label}
                    {item.rating !== null && ' · ' + item.rating + '/5'}
                  </h3>
                  <time
                    dateTime={item.createdAt}
                    className="text-sm text-muted-foreground"
                  >
                    {moscowDateLabel(new Date(item.createdAt))}
                  </time>
                  {item.comment && (
                    <p className="whitespace-pre-wrap">{item.comment}</p>
                  )}
                  {item.reviewed ? (
                    <p className="text-sm text-success">Рассмотрено</p>
                  ) : (
                    <Button
                      variant="ghost"
                      disabled={review.isPending}
                      onClick={() => review.mutate(item.id)}
                    >
                      Отметить рассмотренным
                    </Button>
                  )}
                </Card>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}
