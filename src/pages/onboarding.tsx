import { useTranslation } from 'react-i18next'
import { useState } from 'react'
import { Button } from '@/shared/ui/button'
import { Icon } from '@/shared/ui/icon'
import { PolyPersona } from '@/shared/ui/poly-persona'
import { ProfileForm } from '@/widgets/profile'
import { useAuth } from '@/features/auth'

export default function OnboardingPage() {
  const { t: localT } = useTranslation('auth')
  const auth = useAuth()
  const [error, setError] = useState(false)
  return (
    <section>
      <PolyPersona star motion="calm" size={76} className="mb-2" />
      <h1 className="text-h1 font-semibold tracking-tight">
        {localT('onboarding')}
      </h1>
      <p className="mt-2 text-muted-foreground">
        {localT('onboardingDescription')}
      </p>
      <div className="mt-4">
        <ProfileForm onboarding key={auth.user?.id} />
      </div>
      {error && (
        <p role="alert" className="mt-3 text-destructive">
          {localT('logoutFailed')}
        </p>
      )}
      <Button
        className="mt-3"
        variant="ghost"
        onClick={() => void auth.signOut().catch(() => setError(true))}
      >
        <Icon name="logout" />
        {localT('signOut')}
      </Button>
    </section>
  )
}
