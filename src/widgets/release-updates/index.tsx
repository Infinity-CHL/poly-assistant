import { useTranslation } from 'react-i18next'
import { useLanguage } from '@/shared/i18n'
import { version } from '../../../package.json'
import {
  useReleaseReceipts,
  useReleases,
  type AppRelease,
} from '@/entities/release'
import { Button } from '@/shared/ui/button'
import { Badge, Card } from '@/shared/ui/surfaces'
import {
  releaseDisplayName,
  releaseNoteKinds,
} from '@/shared/lib/release-version'

const labels = {
  features: 'releaseFeatures',
  improvements: 'releaseImprovements',
  fixes: 'releaseFixes',
} as const
const releaseDate = (locale: string) => new Intl.DateTimeFormat(locale, {
  dateStyle: 'medium',
  timeZone: 'Europe/Moscow',
})

export function ReleaseNotes({ release }: { release: AppRelease }) {
  const { t } = useTranslation('releaseUi')
  return (
    <div className="space-y-2 text-sm wrap-anywhere">
      <p>{release.summary}</p>
      {releaseNoteKinds.map(
        (kind) =>
          release.notes[kind].length > 0 && (
            <section key={kind}>
              <h3 className="font-semibold">{t(labels[kind])}</h3>
              <ul className="list-disc space-y-1 ps-4">
                {release.notes[kind].map((line, index) => (
                  <li key={index}>{line}</li>
                ))}
              </ul>
            </section>
          ),
      )}
    </div>
  )
}

export function ReleaseHistory() {
  const { t } = useTranslation('releaseUi')
  const { locale } = useLanguage()
  const format = releaseDate(locale)
  const { releases, latest, unavailable } = useReleases()
  return (
    <section aria-label={t('releaseHistory')}>
      <h2 className="mb-2 text-h3 font-semibold">{t('releaseHistory')}</h2>
      <p className="mb-2 text-sm">
        {t('releaseRunning', { version })}
        {' · '}{unavailable ? t('releaseCheckFailed') : t('releaseLatest', { version: latest.version })}
      </p>
      <ul className="grid gap-2">
        {releases.map((release) => (
          <li key={release.version}>
            <details className="motion-disclosure rounded-lg border border-border p-3">
              <summary className="cursor-pointer wrap-anywhere">
                <strong>
                  {releaseDisplayName(release.title, release.version, release.beta)}
                  {' · '}{release.version}
                </strong>{' '}
                {release.beta && <Badge tone="brand">Beta</Badge>}
                {release.published_at && (
                  <time
                    dateTime={release.published_at}
                    className="block text-xs text-muted-foreground"
                  >
                    {format.format(new Date(release.published_at))}
                  </time>
                )}
              </summary>
              <div className="mt-2">
                <ReleaseNotes release={release} />
              </div>
            </details>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function ReleaseInbox({
  releases,
  receipts,
}: {
  releases: AppRelease[]
  receipts: ReturnType<typeof useReleaseReceipts>
}) {
  const { t } = useTranslation('releaseUi')
  if (!releases.length) return null
  return (
    <ul aria-label={t('releaseInbox')} className="mb-3 grid max-w-3xl gap-2">
      {releases.map((release) => {
        const unread =
          receipts.ready && !receipts.seen?.includes(release.version)
        return (
          <li key={release.version}>
            <Card className="space-y-2">
              <h2 className="font-semibold wrap-anywhere">
                {t('newRelease')} {release.version}{' '}
                {unread && <Badge tone="brand">{t('releaseNew')}</Badge>}
              </h2>
              <ReleaseNotes release={release} />
              {unread && (
                <Button
                  variant="ghost"
                  onClick={() => receipts.markRead(release.version)}
                >
                  {t('releaseRead')}
                </Button>
              )}
            </Card>
          </li>
        )
      })}
      {receipts.error && (
        <li role="alert" className="text-sm text-destructive">
          {t('releaseReadFailed')}
        </li>
      )}
    </ul>
  )
}
