import { useState, useRef } from 'react'
import { useAuth } from '@/features/auth'
import { Button } from '@/shared/ui/button'
import { Icon } from '@/shared/ui/icon'
import { MotionDialog } from '@/shared/ui/motion-dialog'

export function AccountSignOut() {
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
      <Button
        variant="outline"
        disabled={pending}
        onClick={() => {
          setError('')
          setConfirming(true)
        }}
      >
        <Icon name="logout" />
        Выйти из аккаунта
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
