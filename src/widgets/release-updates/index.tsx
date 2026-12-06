import { version } from '../../../package.json'
import {
  useReleaseReceipts,
  useReleases,
  type AppRelease,
} from '@/entities/release'
import { Button } from '@/shared/ui/button'
import { Badge, Card } from '@/shared/ui/surfaces'
import { releaseNoteKinds } from '@/shared/lib/release-version'

const labels = {
  features: 'Новые возможности',
  improvements: 'Улучшения',
  fixes: 'Исправления',
}
const format = new Intl.DateTimeFormat('ru-RU', {
  dateStyle: 'medium',
  timeZone: 'Europe/Moscow',
})

export function ReleaseNotes({ release }: { release: AppRelease }) {
  return (
    <div className="space-y-2 text-sm wrap-anywhere">
      <p>{release.summary}</p>
      {releaseNoteKinds.map(
        (kind) =>
          release.notes[kind].length > 0 && (
            <section key={kind}>
              <h3 className="font-semibold">{labels[kind]}</h3>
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
  const { releases, latest, unavailable } = useReleases()
  return (
    <section aria-label="История обновлений">
      <h2 className="mb-2 text-h3 font-semibold">История обновлений</h2>
      <p className="mb-2 text-sm">
        Установленная версия: {version}
        {unavailable
          ? ' · Не удалось проверить обновления'
          : ' · Последняя опубликованная: ' + latest.version}
      </p>
      <ul className="grid gap-2">
        {releases.map((release) => (
          <li key={release.version}>
            <details className="motion-disclosure rounded-lg border border-border p-3">
              <summary className="cursor-pointer wrap-anywhere">
                <strong>
                  {release.title} · {release.version}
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
  owner,
  releases,
}: {
  owner: string
  releases: AppRelease[]
}) {
  const receipts = useReleaseReceipts(owner)
  if (!releases.length) return null
  return (
    <ul aria-label="Обновления Поли" className="mb-3 grid max-w-3xl gap-2">
      {releases.map((release) => {
        const unread =
          receipts.ready && !receipts.seen?.includes(release.version)
        return (
          <li key={release.version}>
            <Card className="space-y-2">
              <h2 className="font-semibold wrap-anywhere">
                Поли стала ещё лучше! · {release.version}{' '}
                {unread && <Badge tone="brand">Новое</Badge>}
              </h2>
              <ReleaseNotes release={release} />
              {unread && (
                <Button
                  variant="ghost"
                  onClick={() => receipts.markRead(release.version)}
                >
                  Прочитано
                </Button>
              )}
            </Card>
          </li>
        )
      })}
      {receipts.error && (
        <li role="alert" className="text-sm text-destructive">
          Не удалось отметить обновление прочитанным.
        </li>
      )}
    </ul>
  )
}
