import { useState, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '@/features/auth'
import { Button } from '@/shared/ui/button'
import { Icon } from '@/shared/ui/icon'
import { MotionDialog } from '@/shared/ui/motion-dialog'

export function AccountSignOut() {
  const { t } = useTranslation()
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
        {t('accountSignOut')}
      </Button>
      <MotionDialog
        open={confirming}
        onDismiss={() => {
          if (!inFlight.current) setConfirming(false)
        }}
        aria-labelledby="sign-out-title"
        className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-xl border border-border bg-surface p-4 text-foreground shadow-lg backdrop:bg-black/45 sm:p-6"
      >
        <h2 id="sign-out-title" className="text-h3 font-semibold">
          {t('accountSignOutConfirm')}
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
            {pending ? t('accountSigningOut') : t('accountExit')}
          </Button>
        </div>
      </MotionDialog>
    </>
  )
}
