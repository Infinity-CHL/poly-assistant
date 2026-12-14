import { useTranslation } from 'react-i18next'
import { useLanguage } from '@/shared/i18n'
import { useRef } from 'react'
import { useQuery } from '@tanstack/react-query'
import { assistantApiOrigin } from '@/shared/config/assistant-api'
import {
  scheduleImportModes,
  type GroupScheduleStatus,
  type ScheduleModeStatus,
} from '@/shared/lib/schedule-import'
import { universityLinks } from '@/shared/lib/university-links'
import { Button } from '@/shared/ui/button'

const origin = assistantApiOrigin(import.meta.env.VITE_ASSISTANT_API_URL) ?? ''
const statuses = new Set([
  'loading',
  'available',
  'stale',
  'unavailable',
  'missing',
])
const syncDateFormat = (locale: string) =>
  new Intl.DateTimeFormat(locale, {
    timeZone: 'Europe/Moscow',
    dateStyle: 'short',
    timeStyle: 'short',
  })
const captions = { regular: 'scheduleImportRegular', session: 'scheduleImportSession' } as const
const messages = {
  loading: 'scheduleImportLoading',
  available: 'scheduleImportAvailable',
  stale: 'scheduleImportStale',
  unavailable: 'scheduleImportUnavailable',
  missing: 'scheduleImportMissing',
} as const

function isModeStatus(value: unknown): value is ScheduleModeStatus {
  return Boolean(
    value &&
    typeof value === 'object' &&
    'status' in value &&
    typeof value.status === 'string' &&
    statuses.has(value.status) &&
    (!('syncedAt' in value) ||
      (typeof value.syncedAt === 'string' &&
        Number.isFinite(Date.parse(value.syncedAt)))) &&
    (!('changedAt' in value) ||
      (typeof value.changedAt === 'string' &&
        Number.isFinite(Date.parse(value.changedAt)))) &&
    (!('sourceUnavailable' in value) ||
      typeof value.sourceUnavailable === 'boolean'),
  )
}

async function requestStatus(
  groupId: string,
  token: string,
  refresh: boolean,
  signal: AbortSignal,
) {
  const response = await fetch(origin + '/api/schedule/import', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + token,
    },
    body: JSON.stringify({ groupId, refresh }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(100_000)]),
    cache: 'no-store',
    redirect: 'error',
    credentials: 'omit',
  })
  if (!response.ok) {
    const problem: unknown = await response.json().catch(() => null)
    if (
      response.status === 503 &&
      problem &&
      typeof problem === 'object' &&
      'code' in problem &&
      problem.code === 'missing_configuration'
    )
      return null
    throw new Error('Не удалось проверить расписание.')
  }
  const result: unknown = await response.json()
  if (
    !result ||
    typeof result !== 'object' ||
    !('regular' in result) ||
    !('session' in result) ||
    !isModeStatus(result.regular) ||
    !isModeStatus(result.session)
  )
    throw new Error('Не удалось проверить расписание.')
  return { regular: result.regular, session: result.session }
}

export function GroupScheduleImport({
  viewer,
  groupId,
  token,
  visible,
  showSourceLinks = true,
}: {
  viewer?: string
  groupId?: string | null
  token?: string
  visible: boolean
  showSourceLinks?: boolean
}) {
  const { t } = useTranslation()
  const { language, locale } = useLanguage()
  const syncDate = syncDateFormat(locale)
  const scope = viewer + ':' + groupId
  const manual = useRef<string | null>(null)
  const key = ['schedule-import', viewer, groupId] as const
  const query = useQuery<GroupScheduleStatus | null>({
    queryKey: key,
    enabled: Boolean(viewer && groupId && token),
    staleTime: 5 * 60_000,
    refetchOnReconnect: true,
    retry: false,
    refetchInterval: ({ state }) =>
      !state.error &&
      scheduleImportModes.some(
        (mode) => state.data?.[mode].status === 'loading',
      )
        ? 3_000
        : state.data && !state.error
          ? 5 * 60_000
          : false,
    refetchIntervalInBackground: false,
    async queryFn({ signal, client }) {
      if (!viewer || !groupId || !token) return null
      const refresh = manual.current === scope
      manual.current = null
      const previous = client.getQueryData<GroupScheduleStatus | null>(key)
      const result = await requestStatus(groupId, token, refresh, signal)
      signal.throwIfAborted()
      if (
        result &&
        scheduleImportModes.some(
          (mode) =>
            result[mode].syncedAt &&
            result[mode].syncedAt !== previous?.[mode].syncedAt,
        )
      ) {
        void client.invalidateQueries({
          queryKey: ['schedule', viewer],
          predicate: ({ queryKey }) =>
            queryKey.some(
              (part) =>
                part === groupId ||
                (part !== null &&
                  typeof part === 'object' &&
                  'groupId' in part &&
                  part.groupId === groupId),
            ),
        })
      }
      return result
    },
  })

  if (!visible || !viewer || !groupId || !token) return null
  const data = query.data
  const checking =
    query.isFetching ||
    Boolean(
      query.data &&
      scheduleImportModes.some(
        (mode) => query.data?.[mode].status === 'loading',
      ),
    )
  const retry =
    query.isError ||
    Boolean(
      query.data &&
      scheduleImportModes.some(
        (mode) =>
          query.data?.[mode].status !== 'available' ||
          query.data?.[mode].sourceUnavailable,
      ),
    )

  return (
    <aside
      aria-label={t('scheduleImportLabel')}
      className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-border bg-surface px-3 py-2 text-sm text-muted-foreground"
    >
      <div role="status" className="min-w-0 flex-1">
        {query.data === null && (
          <p>
            {t('scheduleImportDisabled')}{' '}
            <a className="underline" href={universityLinks.schedule}>
              {t('scheduleImportOfficial')}
            </a>
            .
          </p>
        )}
        {data &&
          scheduleImportModes.some(
            (mode) =>
              ['unavailable', 'missing', 'stale'].includes(data[mode].status) ||
              data[mode].sourceUnavailable,
          ) && (
            <p>
              {t('scheduleImportMissingHint')}
            </p>
          )}
        {!query.data && query.isFetching && <p>{t('scheduleImportFetching')}</p>}
        {query.isError && (
          <p>
            {t('scheduleImportFailed')}
            {showSourceLinks && (
              <>
                {' '}
                <a className="underline" href={universityLinks.schedule}>
                  {t('homeOfficial')}
                </a>
              </>
            )}
          </p>
        )}
        {data &&
          scheduleImportModes.map((mode) => {
            const { status, syncedAt, changedAt, sourceUnavailable } =
              data[mode]
            return (
              <p key={mode}>
                {t(captions[mode])} · {t(messages[status])}
                {sourceUnavailable && status !== 'unavailable'
                  ? ', ' + t('scheduleImportUnavailable')
                  : ''}
                {changedAt && (
                  <span>
                    {' '}
                    · {language === 'en' ? 'updated' : 'обновлено'}{' '}
                    {syncDate.format(new Date(changedAt))}{' '}
                    {language === 'en' ? 'MSK' : 'МСК'}
                  </span>
                )}
                {syncedAt && (
                  <span>
                    {' '}
                    · {language === 'en' ? 'checked' : 'проверено'}{' '}
                    {syncDate.format(new Date(syncedAt))}{' '}
                    {language === 'en' ? 'MSK' : 'МСК'}
                  </span>
                )}
                {showSourceLinks &&
                  status !== 'available' &&
                  status !== 'loading' && (
                    <>
                      {' · '}
                      <a
                        className="underline"
                        href={
                          universityLinks.schedule +
                          (mode === 'session' ? 'session' : '')
                        }
                      >
                        {t('scheduleImportLink')}
                      </a>
                    </>
                  )}
              </p>
            )
          })}
      </div>
      {(retry || data) && (
        <Button
          variant="outline"
          disabled={checking && !query.isError}
          onClick={() => {
            manual.current = scope
            void query.refetch()
          }}
        >
          {t(retry ? 'scheduleImportRetry' : 'scheduleImportCheck')}
        </Button>
      )}
    </aside>
  )
}
