import { useTranslation } from 'react-i18next'
import { useBlockAppUpdate } from '@/shared/lib/update-safety'
import { useEffect, useId, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { avatarKey, ProfileAvatar, updateAvatar } from '@/entities/profile'
import { useAuth } from '@/features/auth'
import { Button, IconButton } from '@/shared/ui/button'
import { Icon } from '@/shared/ui/icon'
import { MotionDialog } from '@/shared/ui/motion-dialog'
import {
  AvatarInputError,
  compressAvatar,
  cropSquare,
  initialCrop,
  validateAvatar,
  validAvatarDimensions,
} from '../model/avatar-crop'

type AvatarError = AvatarInputError['key'] | 'avatarFileUnreadable' | 'avatarSaveFailed'

export function AvatarEditor() {
  const { t } = useTranslation()
  const { user, profile } = useAuth()
  const cache = useQueryClient()
  const owner = user?.id
  const path = profile?.avatar_path ?? null
  const [open, setOpen] = useState(false)
  const [image, setImage] = useState<HTMLImageElement>()
  const [crop, setCrop] = useState(initialCrop)
  const [busy, setBusy] = useState(false)
  useBlockAppUpdate(open || busy)
  const [error, setError] = useState<AvatarError | ''>('')
  const [invalidFile, setInvalidFile] = useState(false)
  const errorId = useId()
  const [notice, setNotice] = useState<'avatarCleanupFailed' | 'avatarRemoved' | 'avatarSaved' | ''>('')
  const [confirmRemoval, setConfirmRemoval] = useState(false)
  const urls = useRef<string | undefined>(undefined)
  const alive = useRef(true)
  const locked = useRef(false)
  const drag = useRef<{ id: number; x: number; y: number }>(null)

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      if (urls.current) URL.revokeObjectURL(urls.current)
    }
  }, [])

  function clearImage() {
    if (urls.current) URL.revokeObjectURL(urls.current)
    urls.current = undefined
    setImage(undefined)
  }

  function dismiss() {
    if (locked.current) return
    clearImage()
    setConfirmRemoval(false)
    setOpen(false)
  }

  async function choose(file: File) {
    if (locked.current) return
    locked.current = true
    setBusy(true)
    setError('')
    setInvalidFile(false)
    let url: string | undefined
    try {
      await validateAvatar(file)
      url = URL.createObjectURL(file)
      const photo = new Image()
      photo.src = url
      await photo.decode()
      if (!alive.current) return
      if (!validAvatarDimensions(photo.naturalWidth, photo.naturalHeight))
        throw new AvatarInputError('avatarFileDimensions')
      clearImage()
      urls.current = url
      setImage(photo)
      setCrop(initialCrop)
      setConfirmRemoval(false)
    } catch (problem) {
      if (alive.current) {
        setInvalidFile(true)
        setError(
          problem instanceof AvatarInputError ? problem.key : 'avatarFileUnreadable',
        )
      }
    } finally {
      if (url && urls.current !== url) URL.revokeObjectURL(url)
      locked.current = false
      if (alive.current) setBusy(false)
    }
  }

  async function save(remove: boolean) {
    if (!owner || !profile || locked.current || (!remove && !image)) return
    locked.current = true
    setBusy(true)
    setError('')
    setInvalidFile(false)
    const key = ['profile', owner]
    try {
      const photo = remove ? null : await compressAvatar(image!, crop)
      if (!alive.current) return
      const result = await updateAvatar(owner, path, photo)
      if (!alive.current || !cache.getQueryData(key)) return
      await cache.cancelQueries({ queryKey: key, exact: true })
      if (!alive.current || !cache.getQueryData(key)) return
      if (photo) cache.setQueryData(avatarKey(owner, result.path), photo)
      cache.setQueryData<typeof profile>(key, (previous) =>
        previous ? { ...previous, avatar_path: result.path } : undefined,
      )
      if (path)
        cache.removeQueries({ queryKey: avatarKey(owner, path), exact: true })
      setNotice(
        result.cleanupFailed
          ? 'avatarCleanupFailed'
          : remove
            ? 'avatarRemoved'
            : 'avatarSaved',
      )
      locked.current = false
      dismiss()
    } catch {
      if (alive.current)
        setError(
          'avatarSaveFailed',
        )
    } finally {
      locked.current = false
      if (alive.current) setBusy(false)
    }
  }

  const square =
    image && cropSquare(image.naturalWidth, image.naturalHeight, crop)
  function shift(dx: number, dy: number, edge: number) {
    if (!image || !square) return
    setCrop((value) => {
      const current = cropSquare(image.naturalWidth, image.naturalHeight, value)
      return {
        ...value,
        x: Math.max(
          0,
          Math.min(
            1,
            (current.x + current.size / 2 - (dx / edge) * current.size) /
              image.naturalWidth,
          ),
        ),
        y: Math.max(
          0,
          Math.min(
            1,
            (current.y + current.size / 2 - (dy / edge) * current.size) /
              image.naturalHeight,
          ),
        ),
      }
    })
  }

  return (
    <div className="shrink-0">
      <div className="relative w-fit">
        <ProfileAvatar
          owner={owner}
          path={path}
          name={profile?.display_name}
          className="size-24 text-2xl sm:size-28"
        />
        <IconButton
          aria-label={t('avatarEdit')}
          variant="secondary"
          className="absolute -right-1 -bottom-1 border border-border"
          onClick={() => {
            setError('')
            setNotice('')
            setOpen(true)
          }}
        >
          <Icon name="pen" />
        </IconButton>
      </div>
      {notice && (
        <p
          className="mt-2 max-w-36 text-xs text-muted-foreground"
          role="status"
        >
          {notice && t(notice)}
        </p>
      )}
      <MotionDialog
        open={open}
        onDismiss={dismiss}
        aria-labelledby="avatar-title"
        className="profile-modal"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 id="avatar-title" className="text-h3 font-semibold">
            {t('avatarTitle')}
          </h2>
          <IconButton aria-label={t('close')} onClick={dismiss} disabled={busy}>
            <Icon name="close" />
          </IconButton>
        </div>
        <label className="grid gap-1 text-sm font-medium">
          {t('avatarChoose')}
          <input
            type="file"
            aria-invalid={(invalidFile && Boolean(error)) || undefined}
            aria-describedby={invalidFile && error ? errorId : undefined}
            accept="image/jpeg,image/png,image/webp"
            disabled={busy}
            className="block min-h-11 w-full min-w-0 rounded-md border border-control-border p-2 text-sm"
            onChange={(event) => {
              const file = event.currentTarget.files?.[0]
              event.currentTarget.value = ''
              if (file) void choose(file)
            }}
          />
        </label>
        {image && square && (
          <>
            <div
              role="group"
              aria-label={t('avatarCrop')}
              tabIndex={0}
              className="relative mx-auto mt-3 aspect-square w-full max-w-64 touch-none overflow-hidden rounded-lg border border-border"
              onPointerDown={(event) => {
                if (!event.isPrimary || event.button !== 0 || busy) return
                event.currentTarget.setPointerCapture(event.pointerId)
                drag.current = {
                  id: event.pointerId,
                  x: event.clientX,
                  y: event.clientY,
                }
              }}
              onPointerMove={(event) => {
                const start = drag.current
                if (start?.id !== event.pointerId) return
                shift(
                  event.clientX - start.x,
                  event.clientY - start.y,
                  event.currentTarget.clientWidth,
                )
                drag.current = { ...start, x: event.clientX, y: event.clientY }
              }}
              onLostPointerCapture={() => {
                drag.current = null
              }}
              onKeyDown={(event) => {
                const deltas: Record<string, [number, number]> = {
                  ArrowLeft: [-8, 0],
                  ArrowRight: [8, 0],
                  ArrowUp: [0, -8],
                  ArrowDown: [0, 8],
                }
                const delta = deltas[event.key]
                if (!delta || busy) return
                event.preventDefault()
                shift(...delta, event.currentTarget.clientWidth)
              }}
            >
              <img
                src={image.src}
                alt=""
                draggable={false}
                className="pointer-events-none absolute max-w-none select-none"
                style={{
                  width: (image.naturalWidth / square.size) * 100 + '%',
                  left: (-square.x / square.size) * 100 + '%',
                  top: (-square.y / square.size) * 100 + '%',
                }}
              />
            </div>
            <label className="mt-3 grid gap-1 text-sm">
              {t('avatarZoom')}
              <input
                type="range"
                min="1"
                max="3"
                step="0.05"
                value={crop.zoom}
                disabled={busy}
                className="w-full accent-primary"
                onChange={(event) =>
                  setCrop({ ...crop, zoom: Number(event.target.value) })
                }
              />
            </label>
          </>
        )}
        {error && (
          <p
            id={errorId}
            role="alert"
            className="mt-3 text-sm text-destructive"
          >
            {error && t(error)}
          </p>
        )}
        {confirmRemoval && (
          <p className="mt-3 text-sm">{t('avatarRemoveConfirm')}</p>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          {image && !confirmRemoval && (
            <Button loading={busy} onClick={() => void save(false)}>
              {t('avatarSave')}
            </Button>
          )}
          {path &&
            (confirmRemoval ? (
              <>
                <Button
                  variant="destructive"
                  loading={busy}
                  onClick={() => void save(true)}
                >
                  {t('avatarRemovePhoto')}
                </Button>
                <Button
                  variant="ghost"
                  disabled={busy}
                  onClick={() => setConfirmRemoval(false)}
                >
                  {t('taskCancel')}
                </Button>
              </>
            ) : (
              <IconButton
                variant="outline"
                aria-label={t('avatarRemove')}
                disabled={busy}
                onClick={() => setConfirmRemoval(true)}
              >
                <Icon name="trash" />
              </IconButton>
            ))}
        </div>
      </MotionDialog>
    </div>
  )
}
