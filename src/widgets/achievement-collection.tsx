import { useId, useRef, useState } from 'react'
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
import { Button, IconButton } from '@/shared/ui/button'
import { AdaptivePanel } from '@/shared/ui/adaptive-panel'
import { Icon } from '@/shared/ui/icon'
import { useBlockAppUpdate } from '@/shared/lib/update-safety'
import { Badge, Card } from '@/shared/ui/surfaces'
import { ErrorState, LoadingState } from '@/shared/ui/states'

export function AchievementCollection({ owner }: { owner: string }) {
  const { t } = useTranslation('achievements')
  const { locale } = useLanguage()
  const query = useQuery(achievementCollectionQuery(owner))
  const [openedAt] = useState(Date.now)
  const pioneer = !query.isError && query.data?.find(
    (award) => award.edition_id === pioneerEdition,
  )
  const number = new Intl.NumberFormat(locale, {
    minimumIntegerDigits: 3,
    useGrouping: false,
  })
  return (
    <Card>
      <h2 className="text-h3 font-semibold">{t('collection')}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{t('collectionHint')}</p>
      {query.isPending && <LoadingState label={t('loading')} />}
      {query.isError && (
        <ErrorState
          message={t('loadError')}
          retry={() => void query.refetch()}
        />
      )}
      {query.isSuccess && !pioneer && (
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
          </div>
        </div>
      )}
    </Card>
  )
}

// Only the profile header can change the displayed badge. Other surfaces remain read-only.
export function ProfileBadgePicker({ owner }: { owner: string }) {
  const { t } = useTranslation('achievements')
  const cache = useQueryClient()
  const awards = useQuery(achievementCollectionQuery(owner))
  const selection = useQuery(profileBadgeQuery(owner))
  const select = useMutation({
    mutationFn: selectProfileBadge,
    onSuccess: () =>
      cache.invalidateQueries({ queryKey: profileBadgeQuery(owner).queryKey, exact: true }),
  })
  const anchor = useRef<HTMLButtonElement>(null)
  const id = useId()
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<string | null | undefined>(undefined)
  const current = selection.data?.edition_id ?? null
  const value = draft === undefined ? current : draft
  useBlockAppUpdate(select.isPending || (open && value !== current))
  const pioneer = !awards.isError && awards.data?.find(
    (award) => award.edition_id === pioneerEdition,
  )
  if (!pioneer) return null

  return (
    <>
      <IconButton
        ref={anchor}
        aria-label={t('chooseBadge')}
        aria-description={selection.isSuccess && current === pioneerEdition ? 'Poly Pioneer' : undefined}
        title={t('chooseBadge')}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-disabled={select.isPending || undefined}
        onClick={() => {
          if (select.isPending) return
          select.reset()
          setDraft(undefined)
          setOpen(true)
        }}
        className="text-2xl"
      >
        {selection.isSuccess && current === pioneerEdition ? (
          <PioneerBadge inline />
        ) : (
          <Icon name="pen" className="text-accent-foreground" />
        )}
      </IconButton>
      <AdaptivePanel id={id} open={open} onClose={() => setOpen(false)} title={t('chooseBadge')} anchor={anchor}>
        {open && (
          <div className="grid min-w-0 gap-3">
            <p className="text-sm text-muted-foreground">{t('badgePickerHint')}</p>
            {selection.isPending && <LoadingState label={t('loading')} />}
            {selection.isError && (
              <ErrorState message={t('loadSelectionError')} retry={() => void selection.refetch()} />
            )}
            {selection.isSuccess && (
              <>
                <div role="group" aria-label={t('chooseBadge')} className="grid gap-2">
                  <Button variant={value === pioneerEdition ? 'secondary' : 'outline'}
                    className="w-full justify-between rounded-lg text-start" aria-pressed={value === pioneerEdition}
                    disabled={select.isPending} onClick={() => setDraft(pioneerEdition)}>
                    <PioneerBadge compact />
                    <span className="min-w-0 flex-1 wrap-anywhere">Poly Pioneer</span>
                    {value === pioneerEdition && <Icon name="check" />}
                  </Button>
                  <Button variant={value === null ? 'secondary' : 'outline'}
                    className="w-full justify-between rounded-lg text-start" aria-pressed={value === null}
                    disabled={select.isPending} onClick={() => setDraft(null)}>
                    <Icon name="eyeClosed" />
                    <span className="min-w-0 flex-1 wrap-anywhere">{t('hideBadge')}</span>
                    {value === null && <Icon name="check" />}
                  </Button>
                </div>
                {select.isError && <ErrorState message={t('badgeError')} />}
                <Button className="w-full" loading={select.isPending}
                  disabled={value === current || (value !== null && value !== pioneerEdition)}
                  onClick={() => select.mutate(value, { onSuccess: () => setOpen(false) })}>
                  {t('applyBadge')}
                </Button>
              </>
            )}
          </div>
        )}
      </AdaptivePanel>
    </>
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
