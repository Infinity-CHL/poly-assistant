import { requireSupabaseClient } from '@/shared/api/supabase'
import { dataApiError } from '@/shared/api/query-errors'
import { validCalendarDate } from '@/shared/lib/data-validation'

export const productMetricLabels = {
  registered: 'Зарегистрированные профили',
  dailyActive: 'Активные сегодня',
  weeklyActive: 'Активные за 7 дней',
  monthlyActive: 'Активные за 30 дней',
  activeGroups: 'Активные группы',
  scheduleUsers: 'Пользователи расписания',
  taskUsers: 'Пользователи задач',
  documentUsers: 'Пользователи документов',
  aiAttempts: 'Запросы к ИИ',
  aiAnswers: 'Ответы ИИ с итоговым статусом',
  aiCompleted: 'Успешные ответы ИИ',
  aiErrors: 'Ошибки ответов ИИ',
} as const

const keys = Object.keys(
  productMetricLabels,
) as (keyof typeof productMetricLabels)[]
function count(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0)
    throw new Error('Invalid metric value')
  return value
}

export function productMetricsQuery(owner: string) {
  return {
    queryKey: ['staff-product-metrics', owner],
    gcTime: 0,
    retry: false,
    async queryFn({ signal }: { signal: AbortSignal }) {
      const result = await requireSupabaseClient()
        .rpc('get_admin_product_metrics')
        .abortSignal(signal)
      if (result.error) throw dataApiError(result.error, result.status)
      const metrics = result.data
      if (
        !metrics ||
        typeof metrics !== 'object' ||
        Array.isArray(metrics) ||
        !Array.isArray(metrics.registrations) ||
        metrics.registrations.length > 30
      )
        throw new Error('Invalid product metrics')
      return {
        apiAverageMs:
          metrics.apiAverageMs === null ? null : count(metrics.apiAverageMs),
        counters: keys.map((key) => ({
          key,
          label: productMetricLabels[key],
          value: count(metrics[key]),
        })),
        registrations: metrics.registrations.map((row) => {
          if (
            !row ||
            typeof row !== 'object' ||
            Array.isArray(row) ||
            !validCalendarDate(row.day)
          )
            throw new Error('Invalid registration metric')
          return { day: row.day, count: count(row.count) }
        }),
      }
    },
  }
}
