import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import {
  achievementCollectionQuery,
  profileBadgeQuery,
  selectProfileBadge,
  PioneerBadge,
  pioneerCapacity,
  pioneerEdition,
  pioneerStatsQuery,
} from '@/entities/achievement'
import { useLanguage } from '@/shared/i18n'
import { Button } from '@/shared/ui/button'
import { Badge, Card } from '@/shared/ui/surfaces'
import { ErrorState, LoadingState } from '@/shared/ui/states'

export function AchievementCollection({ owner }: { owner: string }) {
  const { t } = useTranslation('achievements')
  const { locale } = useLanguage()
  const query = useQuery(achievementCollectionQuery(owner))
  const client = useQueryClient()
  const selection = useQuery(profileBadgeQuery(owner))
  const select = useMutation({
    mutationFn: selectProfileBadge,
    onSuccess: () =>
      client.invalidateQueries({ queryKey: profileBadgeQuery(owner).queryKey }),
  })
  const [openedAt] = useState(Date.now)
  const pioneer = query.data?.find(
    (award) => award.edition_id === pioneerEdition,
  )
  const number = new Intl.NumberFormat(locale, {
    minimumIntegerDigits: 3,
    useGrouping: false,
  })
  return (
    <Card>
      <h2 className="text-h3 font-semibold">{t('collection')}</h2>
      {query.isPending && <LoadingState label={t('loading')} />}
      {query.isError && !query.data && (
        <ErrorState
          message={t('loadError')}
          retry={() => void query.refetch()}
        />
      )}
      {query.data && !pioneer && (
        <p className="mt-2 text-sm text-muted-foreground">{t('noAwards')}</p>
      )}
      {pioneer && (
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <PioneerBadge
            recent={
              Math.abs(openedAt - Date.parse(pioneer.awarded_at)) < 5 * 60_000
            }
          />
          <div className="min-w-0 space-y-1">
            <h3 className="font-semibold">Poly Pioneer</h3>
            <Badge tone="brand">{t('legendary')}</Badge>
            <p className="text-sm">
              {t('numbered', {
                serial: number.format(pioneer.serial),
                capacity: pioneerCapacity,
              })}
            </p>
            <p className="text-sm text-muted-foreground">{t('description')}</p>
            {selection.isSuccess && (
              <Button
                variant="outline"
                loading={select.isPending}
                onClick={() =>
                  select.mutate(
                    selection.data?.edition_id === pioneerEdition
                      ? null
                      : pioneerEdition,
                  )
                }
              >
                {t(
                  selection.data?.edition_id === pioneerEdition
                    ? 'hideBadge'
                    : 'showBadge',
                )}
              </Button>
            )}
            {select.isError && (
              <p role="alert" className="text-sm text-destructive">
                {t('badgeError')}
              </p>
            )}
          </div>
        </div>
      )}
    </Card>
  )
}

export function PioneerStats({ owner }: { owner: string }) {
  const { t } = useTranslation('achievements')
  const query = useQuery(pioneerStatsQuery(owner))
  return (
    <Card className="flex flex-wrap items-center gap-3">
      <PioneerBadge compact />
      <div>
        <h2 className="font-semibold">Poly Pioneer</h2>
        {query.isPending && <LoadingState label={t('loading')} />}
        {query.isError && (
          <ErrorState
            message={t('statsError')}
            retry={() => void query.refetch()}
          />
        )}
        {query.data && <p>{t('issued', query.data)}</p>}
      </div>
    </Card>
  )
}
