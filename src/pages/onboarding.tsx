import { useState } from 'react'
import { Button } from '@/shared/ui/button'
import { Icon } from '@/shared/ui/icon'
import { PolyPersona } from '@/shared/ui/poly-persona'
import { ProfileForm } from '@/widgets/profile'
import { useAuth } from '@/features/auth'

export default function OnboardingPage() {
  const auth = useAuth()
  const [error, setError] = useState(false)
  return (
    <section>
      <PolyPersona star motion="calm" size={76} className="mb-2" />
      <h1 className="text-h1 font-semibold tracking-tight">Настрой профиль</h1>
      <p className="mt-2 text-muted-foreground">
        Укажи имя и учебную группу. Подгруппа необязательна.
      </p>
      <div className="mt-4">
        <ProfileForm key={auth.user?.id} />
      </div>
      {error && (
        <p role="alert" className="mt-3 text-destructive">
          Не удалось выйти. Попробуй ещё раз.
        </p>
      )}
      <Button
        className="mt-3"
        variant="ghost"
        onClick={() => void auth.signOut().catch(() => setError(true))}
      >
        <Icon name="logout" />
        Выйти
      </Button>
    </section>
  )
}
