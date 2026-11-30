import { useState, useRef } from 'react'
import { Link } from 'react-router'
import { routes } from '@/shared/config/routes'
import {
  AvatarEditor,
  ProfileForm,
  useProfileSubgroups,
} from '@/widgets/profile'
import { useQuery } from '@tanstack/react-query'
import { scheduleQueries } from '@/entities/schedule'
import { useAuth } from '@/features/auth'
import { Button } from '@/shared/ui/button'
import { Icon } from '@/shared/ui/icon'
import { Badge, Card } from '@/shared/ui/surfaces'
import { MotionDialog } from '@/shared/ui/motion-dialog'

export default function ProfilePage() {
  const auth = useAuth()
  const groupId = auth.profile?.group_id ?? ''
  const groups = useQuery({
    ...scheduleQueries.groups(auth.user?.id ?? ''),
    enabled: Boolean(auth.user && groupId),
    staleTime: 60_000,
    select: (items) => items.find(({ id }) => id === groupId),
  })
  const subgroups = useProfileSubgroups(groupId)
  const subgroup = subgroups.data?.find(
    ({ id }) => id === auth.profile?.subgroup_id,
  )
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const inFlight = useRef(false)
  async function signOut() {
    if (inFlight.current) return
    inFlight.current = true
    setError('')
    setPending(true)
    try {
      await auth.signOut()
      setConfirming(false)
    } catch {
      setError('Не удалось выйти. Попробуй ещё раз.')
    } finally {
      inFlight.current = false
      setPending(false)
    }
  }

  return (
    <>
      <div className="mx-auto grid max-w-3xl gap-4">
        <Card className="flex min-w-0 flex-wrap items-center gap-x-6 gap-y-4">
          <AvatarEditor key={auth.user?.id} />
          <div className="min-w-0 flex-1 basis-44">
            <h2 className="text-h2 font-semibold wrap-anywhere">
              {auth.profile?.display_name}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground wrap-anywhere">
              {auth.user?.email}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Badge tone="brand">
                {groups.data
                  ? 'Группа ' + groups.data.code
                  : groups.isFetching
                    ? 'Загружаем группу…'
                    : 'Группа недоступна'}
              </Badge>
              <Badge>
                {subgroup
                  ? 'Подгруппа ' + subgroup.code
                  : auth.profile?.subgroup_id
                    ? 'Подгруппа недоступна'
                    : 'Без подгруппы'}
              </Badge>
            </div>
          </div>
        </Card>
        <Card>
          <h2 className="mb-4 text-h3 font-semibold">Личные данные</h2>
          <ProfileForm key={auth.user?.id} />
        </Card>
        <Card className="flex flex-wrap items-center justify-between gap-2">
          <Link
            to={routes.settings}
            className="flex min-h-11 items-center gap-2 rounded-md text-sm font-medium text-accent-foreground hover:underline"
          >
            <Icon name="settings" />
            Настройки приложения
          </Link>
          <Button
            variant="outline"
            disabled={pending}
            onClick={() => {
              setError('')
              setConfirming(true)
            }}
          >
            <Icon name="logout" />
            Выйти
          </Button>
        </Card>
      </div>
      <MotionDialog
        open={confirming}
        onDismiss={() => {
          if (!inFlight.current) setConfirming(false)
        }}
        aria-labelledby="sign-out-title"
        className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-xl border border-border bg-surface p-4 text-foreground shadow-lg backdrop:bg-black/45 sm:p-6"
      >
        <h2 id="sign-out-title" className="text-h3 font-semibold">
          Выйти из аккаунта?
        </h2>
        {error && (
          <p role="alert" className="mt-2 text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <Button
            variant="outline"
            autoFocus
            disabled={pending}
            onClick={() => setConfirming(false)}
          >
            Остаться
          </Button>
          <Button disabled={pending} onClick={() => void signOut()}>
            {pending ? 'Выходим…' : 'Выйти'}
          </Button>
        </div>
      </MotionDialog>
    </>
  )
}
