import { useTranslation } from 'react-i18next'
import { useRef, useState, useEffect } from 'react'
import { useIsMutating, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { version } from '../../package.json'
import { useAuth } from '@/features/auth'
import { localizedRelease, useReleaseReceipts, useReleases } from '@/entities/release'
import { compareReleaseVersions } from '@/shared/lib/release-version'
import { updateBlocked, useAppUpdateBlocked } from '@/shared/lib/update-safety'
import { activateWaitingWorker, untilAborted } from '@/shared/lib/pwa-activation'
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
  const { t: releaseT, i18n } = useTranslation('releaseUi')
  const owner = useAuth().user?.id
  const { latest, releases } = useReleases()
  const receipts = useReleaseReceipts(owner)
  const unsafe = useAppUpdateBlocked()
  const mutating = useIsMutating()
  const cache = useQueryClient()
  const [updating, setUpdating] = useState(false)
  const requested = useRef(false)
  const readyInOtherTab = useRef(false)
  useRegisterSW({
    onNeedReload() {
      readyInOtherTab.current = true
    },
  })
  useEffect(() => {
    let previous = navigator.serviceWorker?.controller
    const controllerChanged = () => {
      const current = navigator.serviceWorker?.controller
      if (previous && current && previous !== current)
        readyInOtherTab.current = true
      previous = current
    }
    navigator.serviceWorker?.addEventListener(
      'controllerchange',
      controllerChanged,
    )
    return () =>
      navigator.serviceWorker?.removeEventListener(
        'controllerchange',
        controllerChanged,
      )
  }, [])
  const [later, setLater] = useState(loadPostponement)
  const [closedNotes, setClosedNotes] = useState('')
  const [error, setError] = useState<'deferred' | 'failed' | ''>('')
  const installed = releases.find(
    (item) => item.version === version && item.sha,
  )
  const wait = unsafe || mutating > 0
  const showNotes = Boolean(
    owner &&
    installed &&
    (installed.notes.features.length || installed.notes.improvements.length) &&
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
    if (updateBlocked() || cache.isMutating() || requested.current) return
    requested.current = true
    setUpdating(true)
    setError('')
    try {
      const signal = AbortSignal.timeout(25_000)
      const marker = await liveBuild(signal)
      if (marker?.sha !== latest.sha || marker?.version !== latest.version)
        throw new Error('revision mismatch')
      if (updateBlocked() || cache.isMutating()) return
      const worker = navigator.serviceWorker
      const registration = worker ? await untilAborted(worker.getRegistration(), signal) : undefined
      if (updateBlocked() || cache.isMutating()) return
      if (registration && worker) {
        await activateWaitingWorker(
          worker,
          registration,
          signal,
          readyInOtherTab.current,
          () => !updateBlocked() && !cache.isMutating(),
        )
        readyInOtherTab.current = true
      }
      if (updateBlocked() || cache.isMutating()) {
        setError('deferred')
        return
      }
      window.location.reload()
    } catch {
      setError(updateBlocked() || cache.isMutating() ? 'deferred' : 'failed')
    } finally {
      requested.current = false
      setUpdating(false)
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
          ? releaseT('latest') + ' ' + latest.version + '.'
          : ''}
      </p>
      {available && (
        <aside
          className="pwa-update rounded-lg border border-border bg-surface p-3 shadow-sm"
          aria-label={releaseT("update")}
        >
          <p className="text-sm font-semibold">{releaseT('newRelease')}{' '}{latest.version}
          </p>
          <p className="mt-1 text-sm text-muted-foreground wrap-anywhere">
            {localizedRelease(latest, i18n.resolvedLanguage).summary}
          </p>
          {(wait || error) && (
            <p role="status" className="mt-1 text-xs text-muted-foreground">
              {wait
                ? releaseT("updateBlocked")
                : error === 'deferred' ? releaseT('updateDeferred') : releaseT('updateFailed')}
            </p>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            <Button
              className="px-3"
              disabled={wait || updating}
              onClick={() => void update()}
            >
              {updating ? releaseT("updating") : releaseT("updateApp")}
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
            >{releaseT("later")}</Button>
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
          <h2 id="what-is-new" className="mb-2 text-h3 font-semibold">{releaseT('whatNew')}{' '}{version}
          </h2>
          <ReleaseNotes release={installed} />
          <Button className="mt-3" onClick={dismissNotes}>{releaseT("understood")}</Button>
        </MotionDialog>
      )}
    </>
  )
}
