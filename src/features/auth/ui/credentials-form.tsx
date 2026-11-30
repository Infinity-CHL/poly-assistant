import {
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react'
import { Link } from 'react-router'
import { brand } from '@/shared/config/brand'
import { routes } from '@/shared/config/routes'
import { Button } from '@/shared/ui/button'
import { Input, PasswordInput } from '@/shared/ui/fields'
import { Spinner } from '@/shared/ui/states'
import { Badge } from '@/shared/ui/surfaces'
import { authPersonaContext } from '../model/auth-persona'
import { useAuth } from '../model/auth-context'
import {
  authMessage,
  validEmail,
  validName,
  validPassword,
} from '../model/auth-rules'

type Mode = 'login' | 'register' | 'forgot' | 'reset'
const titles = {
  login: 'Вход',
  register: 'Регистрация',
  forgot: 'Восстановление доступа',
  reset: 'Новый пароль',
}

export function CredentialsForm({ mode }: { mode: Mode }) {
  const auth = useAuth()
  const updatePersona = useContext(authPersonaContext)
  const [activeField, setActiveField] = useState<'email' | 'password' | null>(
    null,
  )
  const [emailPosition, setEmailPosition] = useState(0)
  const [passwordVisible, setPasswordVisible] = useState(false)
  const [confirmationVisible, setConfirmationVisible] = useState(false)
  const [reaction, setReaction] = useState<'success' | 'error' | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const inFlight = useRef(false)
  const registration = mode === 'register'
  const showBeta = registration || mode === 'login'
  const reset = mode === 'reset'
  const passwordField = mode !== 'forgot'

  useLayoutEffect(() => {
    const gaze =
      passwordVisible || confirmationVisible
        ? { direction: 'away' as const }
        : activeField === 'password'
          ? { direction: 'hidden' as const }
          : activeField === 'email'
            ? { direction: 'input' as const, position: emailPosition }
            : undefined
    updatePersona?.({
      state: pending ? 'thinking' : (reaction ?? 'idle'),
      gaze,
    })
  }, [
    activeField,
    confirmationVisible,
    emailPosition,
    passwordVisible,
    pending,
    reaction,
    updatePersona,
  ])

  function trackEmail(input: HTMLInputElement) {
    setReaction(null)
    const end = input.selectionEnd ?? input.value.length
    setEmailPosition(end / Math.max(input.value.length, 24))
  }

  function reportError(message: string) {
    setError(message)
    setReaction('error')
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (inFlight.current) return
    setError('')
    setReaction(null)
    const fields = new FormData(event.currentTarget)
    const get = (name: string) => String(fields.get(name) ?? '')
    const email = get('email').trim()
    const password = get('password')
    if (!reset && !validEmail(email))
      return reportError('Введите корректный email.')
    if (registration && !validName(get('name')))
      return reportError('Введите имя длиной до 120 символов.')
    if ((registration || reset) && !validPassword(password))
      return reportError(
        'Пароль должен содержать от 8 символов и занимать не более 72 байт.',
      )
    if ((registration || reset) && password !== get('confirm'))
      return reportError('Пароли не совпадают.')
    if (mode === 'login' && !password) return reportError('Введите пароль.')
    inFlight.current = true
    setPending(true)
    try {
      if (mode === 'login') await auth.signIn(email, password)
      if (registration && !(await auth.signUp(get('name'), email, password))) {
        setMessage(
          'Если регистрация доступна, на указанный email придёт письмо. Откройте ссылку в этом браузере.',
        )
      }
      if (mode === 'forgot') {
        await auth.requestReset(email)
        setMessage(
          'Если доступ можно восстановить, на этот email придёт письмо. Откройте ссылку в этом браузере.',
        )
      }
      if (reset) {
        await auth.updatePassword(password)
        setMessage(
          'Пароль обновлён. Завершите сессию восстановления, чтобы войти с новым паролем.',
        )
        await auth.signOut()
      }
      setReaction('success')
    } catch (problem) {
      reportError(
        mode === 'forgot'
          ? 'Запрос не удалось отправить. Повторите позже.'
          : authMessage(problem),
      )
    } finally {
      inFlight.current = false
      setPending(false)
    }
  }

  if (reset && auth.isLoading) return <p role="status">Проверяем ссылку…</p>

  return (
    <section className="space-y-5">
      <div>
        {showBeta && (
          <div className="mb-2 flex items-center gap-2 text-sm font-semibold">
            {brand.displayName} <Badge tone="brand">Beta</Badge>
          </div>
        )}
        <h1 className="text-h1 font-semibold tracking-tight">{titles[mode]}</h1>
        {showBeta && (
          <p className="mt-2 text-sm text-muted-foreground">
            {brand.betaNotice}
          </p>
        )}
      </div>
      {!auth.configured && <p role="alert">Вход сейчас недоступен.</p>}
      {message && (
        <p
          role="status"
          className="rounded-md bg-success-surface p-3 text-success"
        >
          {message}
        </p>
      )}
      {error && (
        <p
          role="alert"
          className="rounded-md bg-destructive-surface p-3 text-destructive wrap-anywhere"
        >
          {error}
        </p>
      )}
      {!message && (!reset || auth.recovery) && (
        <form
          noValidate
          className="space-y-4"
          onSubmit={(event) => void submit(event)}
        >
          <fieldset
            disabled={pending || !auth.configured}
            className="grid min-w-0 gap-3"
          >
            {registration && (
              <label className="grid gap-1">
                Имя
                <Input
                  name="name"
                  autoComplete="name"
                  maxLength={120}
                  required
                />
              </label>
            )}
            {!reset && (
              <label className="grid gap-1">
                Email
                <Input
                  name="email"
                  type="text"
                  inputMode="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  onFocus={(event) => {
                    setActiveField('email')
                    trackEmail(event.currentTarget)
                  }}
                  onChange={(event) => trackEmail(event.currentTarget)}
                  onSelect={(event) => trackEmail(event.currentTarget)}
                  onBlur={() => setActiveField(null)}
                  maxLength={254}
                  required
                />
              </label>
            )}
            {passwordField && (
              <div
                className="grid min-w-0 gap-3"
                onFocus={() => {
                  setReaction(null)
                  setActiveField('password')
                }}
                onBlur={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget))
                    setActiveField(null)
                }}
              >
                <PasswordInput
                  label="Пароль"
                  name="password"
                  onVisibilityChange={setPasswordVisible}
                  autoComplete={
                    mode === 'login' ? 'current-password' : 'new-password'
                  }
                  required
                />
                {(registration || reset) && (
                  <PasswordInput
                    label="Подтверди пароль"
                    name="confirm"
                    confirmation
                    onVisibilityChange={setConfirmationVisible}
                    autoComplete="new-password"
                    required
                  />
                )}
              </div>
            )}
            <Button type="submit">
              {pending && <Spinner />}
              {pending
                ? 'Отправляем…'
                : {
                    login: 'Войти',
                    register: 'Зарегистрироваться',
                    forgot: 'Отправить ссылку',
                    reset: 'Сохранить пароль',
                  }[mode]}
            </Button>
          </fieldset>
        </form>
      )}
      {reset && !auth.recovery && !message && (
        <p role="alert">
          Ссылка не подтверждена. Запросите новую ссылку для восстановления.
        </p>
      )}
      {reset && message && auth.recovery && (
        <Button
          onClick={() =>
            void auth
              .signOut()
              .catch(() =>
                reportError('Не удалось завершить сессию. Повторите выход.'),
              )
          }
        >
          Завершить сессию
        </Button>
      )}
      <nav aria-label="Доступ к аккаунту" className="flex flex-wrap gap-x-4">
        {mode !== 'login' && (
          <Link
            className="inline-flex min-h-11 items-center rounded-md font-medium text-accent-foreground underline-offset-4 hover:underline"
            to={routes.login}
          >
            Войти
          </Link>
        )}
        {mode === 'login' && (
          <Link
            className="inline-flex min-h-11 items-center rounded-md font-medium text-accent-foreground underline-offset-4 hover:underline"
            to={routes.register}
          >
            Регистрация
          </Link>
        )}
        {mode !== 'forgot' && (
          <Link
            className="inline-flex min-h-11 items-center rounded-md font-medium text-accent-foreground underline-offset-4 hover:underline"
            to={routes.forgotPassword}
          >
            Восстановить доступ
          </Link>
        )}
      </nav>
    </section>
  )
}
