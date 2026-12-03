import { useRef, useState } from 'react'
import { useIsMutating, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { version } from '../../package.json'
import { useAuth } from '@/features/auth'
import { useReleaseReceipts, useReleases } from '@/entities/release'
import { compareReleaseVersions } from '@/shared/lib/release-version'
import { updateBlocked, useAppUpdateBlocked } from '@/shared/lib/update-safety'
import { Button } from '@/shared/ui/button'
import { MotionDialog } from '@/shared/ui/motion-dialog'
import { ReleaseNotes } from '@/widgets/release-updates'

const laterKey = 'poly:postponed-update'
function loadPostponement() {
  try {
    return sessionStorage.getItem(laterKey) ?? ''
  } catch {
    return ''
  }
}
async function liveBuild(signal?: AbortSignal) {
  const timeout = AbortSignal.timeout(8_000)
  const response = await fetch('/release-build.json', {
    cache: 'no-store',
    redirect: 'error',
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  })
  return response.ok
    ? ((await response.json()) as { sha?: string; version?: string })
    : null
}

export function PwaUpdate() {
  const owner = useAuth().user?.id
  const { latest, releases } = useReleases()
  const receipts = useReleaseReceipts(owner)
  const unsafe = useAppUpdateBlocked()
  const mutating = useIsMutating()
  const cache = useQueryClient()
  const [updating, setUpdating] = useState(false)
  const requested = useRef(false)
  const timer = useRef<number | undefined>(undefined)
  const readyInOtherTab = useRef(false)
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onNeedReload() {
      if (!requested.current) {
        readyInOtherTab.current = true
        return
      }
      window.clearTimeout(timer.current)
      requested.current = false
      if (!updateBlocked() && !cache.isMutating()) window.location.reload()
      else {
        readyInOtherTab.current = true
        setUpdating(false)
      }
    },
  })
  const [later, setLater] = useState(loadPostponement)
  const [closedNotes, setClosedNotes] = useState('')
  const [error, setError] = useState('')
  const installed = releases.find(
    (item) => item.version === version && item.sha,
  )
  const wait = unsafe || mutating > 0
  const showNotes = Boolean(
    owner &&
    installed &&
    receipts.ready &&
    !receipts.seen?.includes(version) &&
    closedNotes !== owner + ':' + version &&
    !wait,
  )
  const newer = Boolean(
    latest.sha && compareReleaseVersions(latest.version, version) > 0,
  )
  const live = useQuery({
    queryKey: ['release-build', latest.sha],
    enabled: newer,
    refetchInterval: 5 * 60_000,
    retry: false,
    queryFn: ({ signal }) => liveBuild(signal),
  })
  const available =
    newer &&
    !live.isError &&
    live.data?.sha === latest.sha &&
    live.data?.version === latest.version &&
    later !== latest.version

  async function update() {
    if (updateBlocked() || mutating || updating) return
    setUpdating(true)
    setError('')
    try {
      const marker = await liveBuild()
      if (marker?.sha !== latest.sha || marker?.version !== latest.version)
        throw new Error('revision mismatch')
      if (updateBlocked() || cache.isMutating()) {
        setUpdating(false)
        return
      }
      const registration = await navigator.serviceWorker?.getRegistration()
      if (updateBlocked() || cache.isMutating()) {
        setUpdating(false)
        return
      }
      if (!registration || readyInOtherTab.current) {
        window.location.reload()
        return
      }
      if (!registration.waiting || !needRefresh) {
        await registration.update()
        setUpdating(false)
        setError('Обновление загружается. Попробуй через несколько секунд.')
        return
      }
      requested.current = true
      timer.current = window.setTimeout(() => {
        requested.current = false
        setUpdating(false)
        setError('Не удалось завершить обновление. Попробуй ещё раз.')
      }, 12_000)
      await updateServiceWorker()
    } catch {
      requested.current = false
      window.clearTimeout(timer.current)
      setUpdating(false)
      setError('Не удалось обновить приложение. Попробуй ещё раз.')
    }
  }

  const dismissNotes = () => {
    if (!owner) return
    setClosedNotes(owner + ':' + version)
    receipts.markRead(version)
  }

  return (
    <>
      <p aria-live="polite" aria-atomic="true" className="sr-only">
        {available
          ? 'Доступно обновление приложения ' + latest.version + '.'
          : ''}
      </p>
      {available && (
        <aside
          className="pwa-update rounded-lg border border-border bg-surface p-3 shadow-sm"
          aria-label="Обновление приложения"
        >
          <p className="text-sm font-semibold">
            Поли стала ещё лучше! · {latest.version}
          </p>
          <p className="mt-1 text-sm text-muted-foreground wrap-anywhere">
            {latest.summary}
          </p>
          {(wait || error) && (
            <p role="status" className="mt-1 text-xs text-muted-foreground">
              {wait
                ? 'Заверши текущие действия или сохрани черновик, чтобы обновиться.'
                : error}
            </p>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            <Button
              className="px-3"
              disabled={wait || updating}
              onClick={() => void update()}
            >
              {updating ? 'Обновление…' : 'Обновить приложение'}
            </Button>
            <Button
              className="px-3"
              disabled={updating}
              variant="ghost"
              onClick={() => {
                setLater(latest.version)
                try {
                  sessionStorage.setItem(laterKey, latest.version)
                } catch {
                  /* Optional storage. */
                }
              }}
            >
              Позже
            </Button>
          </div>
        </aside>
      )}
      {installed && (
        <MotionDialog
          open={showNotes}
          onDismiss={dismissNotes}
          aria-labelledby="what-is-new"
          className="fixed inset-0 m-auto max-h-[85dvh] w-[calc(100%-1rem)] max-w-md overflow-auto rounded-xl border border-border bg-surface p-4 text-foreground backdrop:bg-black/45"
        >
          <h2 id="what-is-new" className="mb-2 text-h3 font-semibold">
            Что нового · {version}
          </h2>
          <ReleaseNotes release={installed} />
          <Button className="mt-3" onClick={dismissNotes}>
            Понятно
          </Button>
        </MotionDialog>
      )}
    </>
  )
}
