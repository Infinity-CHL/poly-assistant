import { useState, useRef } from 'react'
import { ProfileForm } from '@/widgets/profile'
import { useAuth } from '@/features/auth'
import { PageHeader } from '@/shared/ui/page-heading'
import { Button } from '@/shared/ui/button'
import { Icon } from '@/shared/ui/icon'
import { Avatar, Badge, Card } from '@/shared/ui/surfaces'
import { ThemeSwitcher } from '@/shared/ui/theme-switcher'

export default function ProfilePage() {
  const auth = useAuth()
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
    } catch {
      setError('Не удалось выйти. Попробуй ещё раз.')
    } finally {
      inFlight.current = false
      setPending(false)
    }
  }

  return (
    <>
      <PageHeader title="Профиль" />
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
          <div className="mt-3 flex flex-wrap gap-2">
            <Badge tone="brand">Роль — студент</Badge>
          </div>
          <ProfileForm key={auth.user?.id} />
        </Card>
        <div className="grid gap-4">
          <Card>
            <ThemeSwitcher />
          </Card>
          <Card>
            <h2 className="text-h3 font-semibold">Аккаунт</h2>
            {error && (
              <p role="alert" className="mt-2 text-destructive">
                {error}
              </p>
            )}
            <Button
              className="mt-3"
              variant="outline"
              disabled={pending}
              onClick={() => void signOut()}
            >
              <Icon name="logout" />
              {pending ? 'Завершаем сессию…' : 'Выйти'}
            </Button>
          </Card>
        </div>
      </div>
    </>
  )
}
