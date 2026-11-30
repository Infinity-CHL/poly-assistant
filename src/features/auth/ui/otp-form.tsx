import { useBlockAppUpdate } from '@/shared/lib/update-safety'
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react'
import { Button } from '@/shared/ui/button'
import { cn } from '@/shared/lib/utils'
import type { OtpPurpose } from '../api/service'
import { authMessage } from '../model/auth-rules'
import { useAuth } from '../model/auth-context'
import { useAuthPersona } from '../model/use-auth-persona'

const codeLength = 6
export const otpResendDelay = 60_000

export function OtpForm({
  email,
  purpose,
  resendAfter,
  onEditEmail,
}: {
  email: string
  purpose: OtpPurpose
  resendAfter: number
  onEditEmail: () => void
}) {
  const auth = useAuth()
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const operation = useRef(false)
  const [digits, setDigits] = useState('')
  const [caret, setCaret] = useState(0)
  const [focused, setFocused] = useState(false)
  const [deadline, setDeadline] = useState(resendAfter)
  const [now, setNow] = useState(Date.now)
  const [pending, setPending] = useState<'verify' | 'resend' | null>(null)
  const [reaction, setReaction] = useState<'error' | 'success' | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const seconds = Math.max(0, Math.ceil((deadline - now) / 1_000))
  const activeCell = Math.min(caret, codeLength - 1)
  useBlockAppUpdate(Boolean(digits || pending))
  useAuthPersona({
    field: focused ? 'otp' : null,
    position: activeCell / (codeLength - 1),
    pending: pending !== null,
    reaction,
  })

  useLayoutEffect(() => heading.current?.focus(), [])

  useEffect(() => {
    if (Date.now() >= deadline) return
    const timer = window.setInterval(() => {
      const current = Date.now()
      setNow(current)
      if (current >= deadline) window.clearInterval(timer)
    }, 1_000)
    return () => window.clearInterval(timer)
  }, [deadline])

  function track(input: HTMLInputElement) {
    setCaret(input.selectionEnd ?? input.value.length)
  }

  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (operation.current || digits.length !== codeLength) return
    operation.current = true
    setPending('verify')
    setError('')
    setNotice('')
    try {
      await auth.verifyEmailOtp(purpose, email, digits)
      setReaction('success')
    } catch (problem) {
      setError(authMessage(problem))
      setReaction('error')
      input.current?.select()
    } finally {
      operation.current = false
      setPending(null)
    }
  }

  async function resend() {
    const current = Date.now()
    if (operation.current || current < deadline) return
    operation.current = true
    setPending('resend')
    setDeadline(current + otpResendDelay)
    setNow(current)
    setError('')
    setNotice('')
    try {
      if (purpose === 'signup') await auth.resendSignup(email)
      else await auth.requestReset(email)
      setDigits('')
      setCaret(0)
      setNotice('Если новый код можно отправить, он придёт на этот email.')
      setReaction('success')
    } catch (problem) {
      setError(authMessage(problem))
      setReaction('error')
    } finally {
      operation.current = false
      setPending(null)
    }
  }

  return (
    <section className="space-y-4">
      <h1
        ref={heading}
        tabIndex={-1}
        className="text-h2 font-semibold tracking-tight"
      >
        {purpose === 'signup' ? 'Подтвердите email' : 'Восстановление доступа'}
      </h1>
      <p
        id={id + '-help'}
        className="text-sm text-muted-foreground wrap-anywhere"
      >
        Введите шестизначный код из письма на <strong>{email}</strong>.
      </p>
      <form
        noValidate
        className="grid min-w-0 gap-3"
        onSubmit={(event) => void verify(event)}
      >
        <label className="sr-only" htmlFor={id}>
          Код из письма
        </label>
        <div className="relative grid grid-cols-6 gap-1 rounded-lg focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus sm:gap-2">
          {Array.from({ length: codeLength }, (_, index) => (
            <span
              key={index}
              aria-hidden="true"
              data-current={focused && index === activeCell ? '' : undefined}
              className={cn(
                'grid min-h-12 min-w-0 place-items-center rounded-md border bg-background text-lg font-semibold',
                focused && index === activeCell
                  ? 'border-primary'
                  : 'border-control-border',
              )}
            >
              {digits[index]}
            </span>
          ))}
          <input
            ref={input}
            id={id}
            type="text"
            name="otp"
            inputMode="numeric"
            autoComplete="one-time-code"
            autoCapitalize="none"
            spellCheck={false}
            value={digits}
            aria-invalid={Boolean(error) || undefined}
            aria-describedby={id + '-help' + (error ? ' ' + id + '-error' : '')}
            readOnly={Boolean(pending)}
            className="absolute inset-0 h-full w-full rounded-lg border-0 bg-transparent text-base text-transparent caret-transparent selection:bg-transparent selection:text-transparent"
            onFocus={(event) => {
              setFocused(true)
              track(event.currentTarget)
            }}
            onBlur={() => setFocused(false)}
            onSelect={(event) => track(event.currentTarget)}
            onChange={(event) => {
              const target = event.currentTarget
              const clean = (value: string) =>
                value.replace(/[^0-9]/g, '').slice(0, codeLength)
              const next = clean(target.value)
              const cursor = clean(
                target.value.slice(
                  0,
                  target.selectionEnd ?? target.value.length,
                ),
              ).length
              if (target.value !== next) target.value = next
              target.setSelectionRange(cursor, cursor)
              setDigits(next)
              setCaret(cursor)
              setError('')
              setReaction(null)
            }}
          />
        </div>
        {error && (
          <p
            id={id + '-error'}
            role="alert"
            className="text-sm text-destructive"
          >
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="text-sm text-muted-foreground">
            {notice}
          </p>
        )}
        <Button
          type="submit"
          loading={pending === 'verify'}
          disabled={digits.length !== codeLength || pending === 'resend'}
        >
          {purpose === 'signup' ? 'Подтвердить email' : 'Подтвердить код'}
        </Button>
      </form>
      <div className="flex flex-wrap items-center gap-x-2">
        <Button
          variant="ghost"
          className="px-2 text-accent-foreground"
          onClick={onEditEmail}
          disabled={Boolean(pending)}
        >
          Изменить email
        </Button>
        <Button
          variant="ghost"
          className="px-2 text-accent-foreground"
          onClick={() => void resend()}
          disabled={Boolean(seconds) || pending === 'verify'}
          loading={pending === 'resend'}
        >
          {seconds
            ? 'Новый код через ' + seconds + ' с'
            : 'Отправить код ещё раз'}
        </Button>
      </div>
    </section>
  )
}
