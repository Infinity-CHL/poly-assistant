import { useState, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '@/features/auth'
import { retireGuestSession, setGuestMode } from '@/shared/api/supabase'
import { routes } from '@/shared/config/routes'
import { Button } from '@/shared/ui/button'
import { Icon } from '@/shared/ui/icon'
import { MotionDialog } from '@/shared/ui/motion-dialog'

export function AccountSignOut({ registration = false }: { registration?: boolean }) {
  const { t } = useTranslation()
  const auth = useAuth()
  const guest = auth.user?.is_anonymous === true
  const title = registration ? t('guestRegister') : guest ? t('guestExit') : t('accountSignOut')
  const dialogId = registration ? 'guest-registration-title' : 'sign-out-title'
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
      if (guest) {
        setGuestMode(false)
        await retireGuestSession().catch(() => undefined)
        window.location.replace(registration ? routes.register : routes.welcome)
        return
      }
      await auth.signOut()
      setConfirming(false)
    } catch {
      setError('failed')
    } finally {
      inFlight.current = false
      setPending(false)
    }
  }

  return (
    <>
      <Button
        variant="outline"
        disabled={pending}
        onClick={() => {
          setError('')
          setConfirming(true)
        }}
      >
        <Icon name="logout" />
        {title}
      </Button>
      <MotionDialog
        open={confirming}
        onDismiss={() => {
          if (!inFlight.current) setConfirming(false)
        }}
        aria-labelledby={dialogId}
        className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-xl border border-border bg-surface p-4 text-foreground shadow-lg backdrop:bg-black/45 sm:p-6"
      >
        <h2 id={dialogId} className="text-h3 font-semibold">
          {guest ? t('guestExitConfirm') : t('accountSignOutConfirm')}
        </h2>
        {error && (
          <p role="alert" className="mt-2 text-sm text-destructive">
            {t('accountSignOutError')}
          </p>
        )}
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <Button
            variant="outline"
            autoFocus
            disabled={pending}
            onClick={() => setConfirming(false)}
          >
            {t('accountStay')}
          </Button>
          <Button disabled={pending} onClick={() => void signOut()}>
            {pending ? t('accountSigningOut') : registration ? t('guestRegister') : t('accountExit')}
          </Button>
        </div>
      </MotionDialog>
    </>
  )
}
