import { useTranslation } from 'react-i18next'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import {
  campusLocation,
  campusMatches,
  campusQuery,
  roomSearchDigits,
  scheduleRoomMatches,
  verifiedCampuses,
} from '@/entities/campus'
import { useAuth } from '@/features/auth'
import { scheduleQueries } from '@/entities/schedule'
import { queryErrorMessage, readableQueryData } from '@/shared/api/query-errors'
import { readText } from '@/shared/lib/data-validation'
import { universityLinks } from '@/shared/lib/university-links'
import { SearchInput } from '@/shared/ui/fields'
import { Icon } from '@/shared/ui/icon'
import { PageHeader } from '@/shared/ui/page-heading'
import { Badge, Card } from '@/shared/ui/surfaces'
import { Skeleton, SkeletonStatus } from '@/shared/ui/skeleton'
import { EmptyState, ErrorState } from '@/shared/ui/states'

const mapLink =
  'inline-flex min-h-11 items-center gap-1 rounded-md text-sm font-semibold text-accent-foreground underline underline-offset-4'

export default function NavigationPage() {
  const { t, i18n } = useTranslation()
  const [params] = useSearchParams()
  const campusCode = readText(params.get('campus'), 32)
  const [search, setSearch] = useState(
    () => readText(params.get('q'), 200) ?? '',
  )
  const directory = useQuery(campusQuery)
  const catalog = readableQueryData(directory)
  const known = catalog?.buildings.length ? catalog.buildings : verifiedCampuses
  const rooms = catalog?.rooms ?? []
  const { user, profile } = useAuth()
  const digits = roomSearchDigits(search)
  const selection = {
    groupId: profile?.group_id ?? '',
    subgroupId: profile?.subgroup_id ?? undefined,
  }
  const lookupEnabled = Boolean(user && selection.groupId && digits)
  const lookup = useQuery({
    ...scheduleQueries.roomOccurrences(user?.id ?? '', selection, digits ?? ''),
    enabled: lookupEnabled,
  })
  const scheduleMatches = scheduleRoomMatches(
    search,
    readableQueryData(lookup) ?? [],
    rooms,
    known,
  )
  const loading = directory.isPending || (lookupEnabled && lookup.isPending)
  const results = digits
    ? known.filter(({ code }) => scheduleMatches.has(code))
    : known.filter(
        (campus) =>
          (search.trim() || !campusCode || campusCode === campus.code) &&
          (campusMatches(
            campus.name + ' ' + campus.address + ' ' + campus.code,
            search,
          ) ||
            rooms.some(
              (room) =>
                room.building_id === campus.id &&
                campusMatches(room.code, search),
            )),
      )
  return (
    <>
      <PageHeader title={t('campusHeading')} />
      <label className="mb-4 grid max-w-md gap-1">
        {t('campusSearch')}
        <SearchInput
          value={search}
          maxLength={200}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('campusExample')}
        />
      </label>
      {campusCode && !search.trim() && (
        <Link to="/navigation" className={mapLink}>
          {t('campusAll')}
        </Link>
      )}
      {loading && (
        <SkeletonStatus
          label={t('campusLoading')}
          className="grid gap-3 sm:grid-cols-2"
        >
          {Array.from(
            {
              length:
                campusCode && !search.trim() ? 1 : verifiedCampuses.length,
            },
            (_, index) => (
              <Card key={index}>
                <div className="flex items-start gap-3">
                  <Skeleton className="size-11 shrink-0" />
                  <div className="min-w-0 grow space-y-1">
                    <Skeleton className="h-6 w-36" />
                    <Skeleton className="h-5 w-4/5" />
                  </div>
                </div>
                <div className="mt-2 flex min-h-11 flex-wrap items-center gap-x-4">
                  <Skeleton className="w-20" />
                  <Skeleton className="w-36" />
                </div>
              </Card>
            ),
          )}
        </SkeletonStatus>
      )}
      {directory.isError && (
        <ErrorState
          message={queryErrorMessage(
            directory.error,
            t('campusError'),
            Boolean(catalog),
            i18n.resolvedLanguage === 'en' ? 'en' : 'ru',
          )}
          retry={() => void directory.refetch()}
        />
      )}
      {lookupEnabled && lookup.isError && (
        <ErrorState
          message={queryErrorMessage(
            lookup.error,
            t('campusError'),
            Boolean(lookup.data),
            i18n.resolvedLanguage === 'en' ? 'en' : 'ru',
          )}
          retry={() => void lookup.refetch()}
        />
      )}
      {!loading && !results.length && !(lookupEnabled && lookup.isError) && (
        <EmptyState
          icon="navigation"
          title={t('campusEmpty')}
          description={t('campusEmptyHint')}
        />
      )}
      <ul className="grid gap-3 sm:grid-cols-2">
        {!loading &&
          results.map((campus) => {
            const route = campusLocation(campus.address, true)
            return (
            <li key={campus.code} className="motion-reveal">
              <Card>
                <div className="flex items-start gap-3">
                  <span className="grid size-11 shrink-0 place-items-center rounded-md bg-navigation-surface text-navigation-foreground">
                    <Icon name="navigation" variant="bold-duotone" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-h3 font-semibold wrap-anywhere">
                      {campus.name}
                    </h2>
                    <p className="text-sm text-muted-foreground wrap-anywhere">
                      {campus.address}
                    </p>
                  </div>
                </div>
                {digits &&
                  [...(scheduleMatches.get(campus.code) ?? [])].map((room) => (
                    <Badge key={room} className="mt-2 mr-1">
                      {room}
                    </Badge>
                  ))}
                {!digits &&
                  search.trim() &&
                  rooms
                    .filter(
                      (room) =>
                        room.building_id === campus.id &&
                        campusMatches(room.code, search),
                    )
                    .map((room) => (
                      <Badge key={room.id} className="mt-2 mr-1">
                        {room.code}
                      </Badge>
                    ))}
                <div className="mt-2 flex flex-wrap gap-x-4">
                  <a className={mapLink} href={campusLocation(campus.address)}>
                    {t('mapAction')} <Icon name="external" className="size-4" />
                  </a>
                  {route && <a
                    className={mapLink}
                    href={route}
                  >
                    {t('routeAction')}{' '}
                    <Icon name="external" className="size-4" />
                  </a>}
                </div>
              </Card>
            </li>
            )
          })}
      </ul>
      <section
        data-winter-cap
        className="mt-6 rounded-xl bg-navigation-surface p-4 text-navigation-foreground sm:p-6"
      >
        <h2 className="text-h3 font-semibold">{t('campusContacts')}</h2>
        <div className="mt-2 flex flex-wrap gap-x-4">
          <a
            href={universityLinks.campusMap}
            className="inline-flex min-h-11 items-center gap-1 font-semibold underline"
          >
            {t('campusFinder')} <Icon name="external" className="size-4" />
          </a>
          <a
            href={universityLinks.campusAddresses}
            className="inline-flex min-h-11 items-center font-semibold underline"
          >
            {t('universityContacts')}
          </a>
          <a
            href="tel:+74952230523"
            className="inline-flex min-h-11 items-center font-semibold underline"
          >
            +7 495 223-05-23
          </a>
        </div>
      </section>
    </>
  )
}
