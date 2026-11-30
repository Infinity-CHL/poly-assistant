import { useState, useRef } from 'react'
import { Link } from 'react-router'
import { routes } from '@/shared/config/routes'
import { ProfileForm } from '@/widgets/profile'
import { useAuth } from '@/features/auth'
import { Button } from '@/shared/ui/button'
import { Icon } from '@/shared/ui/icon'
import { Avatar, Card } from '@/shared/ui/surfaces'
import { MotionDialog } from '@/shared/ui/motion-dialog'

export default function ProfilePage() {
  const auth = useAuth()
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
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <Card>
          <div className="flex items-center gap-3">
            <Avatar
              name={auth.profile?.display_name}
              className="size-12 text-lg"
            />
            <div className="min-w-0">
              <h2 className="text-h3 font-semibold wrap-anywhere">
                {auth.profile?.display_name}
              </h2>
              <p className="text-sm text-muted-foreground break-all">
                {auth.user?.email}
              </p>
            </div>
          </div>
          <h3 className="mt-5 border-t border-border pt-4 text-sm font-semibold">
            Редактирование профиля
          </h3>
          <ProfileForm key={auth.user?.id} />
        </Card>
        <div className="grid gap-4">
          <Card>
            <h2 className="text-h3 font-semibold">Аккаунт</h2>
            <Link
              to={routes.settings}
              className="mt-2 flex min-h-11 items-center gap-2 text-sm font-medium text-accent-foreground underline underline-offset-4"
            >
              <Icon name="settings" />
              Настройки приложения
            </Link>
            <Button
              className="mt-3"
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
