import { i18n } from '@/shared/i18n'
import { useTranslation } from 'react-i18next'
import { useBlockAppUpdate } from '@/shared/lib/update-safety'
import { useId, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation } from 'react-router'
import { routes } from '@/shared/config/routes'
import { profileNameMessage } from '@/shared/lib/profile-name'
import { Button } from '@/shared/ui/button'
import { Input, PasswordInput } from '@/shared/ui/fields'
import { Icon } from '@/shared/ui/icon'
import type { OtpPurpose } from '../api/service'
import { useAuth } from '../model/auth-context'
import { useAuthPersona } from '../model/use-auth-persona'
import {
  authErrorCode,
  authMessage,
  safeDestination,
  profileNameLimit,
  validEmail,
  validName,
  validPassword,
} from '../model/auth-rules'
import { OtpForm, otpResendDelay } from './otp-form'

type Mode = 'login' | 'register' | 'forgot' | 'reset'
type Challenge = { email: string; purpose: OtpPurpose; resendAfter: number }
function formTitles() {
  return {
    login: i18n.t('loginTitle', { ns: 'auth' }),
    register: i18n.t('registerTitle', { ns: 'auth' }),
    forgot: i18n.t('forgotTitle', { ns: 'auth' }),
    reset: i18n.t('newPassword', { ns: 'auth' }),
  }
}

export function CredentialsForm({ mode }: { mode: Mode }) {
  const { t: localT } = useTranslation('auth')
  const auth = useAuth()
  const { search } = useLocation()
  const next = safeDestination(new URLSearchParams(search).get('next'))
  const returnSearch =
    next === routes.home ? '' : '?next=' + encodeURIComponent(next)
  const [activeField, setActiveField] = useState<'email' | 'password' | null>(
    null,
  )
  const [emailPosition, setEmailPosition] = useState(0)
  const [passwordVisible, setPasswordVisible] = useState(false)
  const [confirmationVisible, setConfirmationVisible] = useState(false)
  const [reaction, setReaction] = useState<'success' | 'error' | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [errorField, setErrorField] = useState<
    'name' | 'email' | 'password' | 'confirm'
  >()
  const errorId = useId()
  const passwordHintId = useId()
  const fieldState = (field: typeof errorField) => ({
    'aria-invalid': Boolean(error && errorField === field) || undefined,
    'aria-describedby': error && errorField === field ? errorId : undefined,
  })
  const [message, setMessage] = useState('')
  const [challenge, setChallenge] = useState<Challenge>()
  const [emailDraft, setEmailDraft] = useState('')
  const [nameDraft, setNameDraft] = useState('')
  const [unconfirmedEmail, setUnconfirmedEmail] = useState('')
  const inFlight = useRef(false)
  const emailInput = useRef<HTMLInputElement>(null)
  const editingEmail = useRef(false)
  const registration = mode === 'register'
  const reset = mode === 'reset'
  const passwordField = mode !== 'forgot'

  useBlockAppUpdate(pending || (reset && auth.recovery))
  useAuthPersona({
    enabled: !challenge,
    field: activeField,
    position: activeField === 'email' ? emailPosition : 0,
    passwordVisible: passwordVisible || confirmationVisible,
    pending,
    reaction,
  })

  useLayoutEffect(() => {
    if (challenge || !editingEmail.current) return
    editingEmail.current = false
    emailInput.current?.focus()
  }, [challenge])

  function trackEmail(input: HTMLInputElement) {
    const end = input.selectionEnd ?? input.value.length
    setEmailPosition(end / Math.max(input.value.length, 24))
  }

  function reportError(text: string, field?: typeof errorField) {
    setError(text)
    setErrorField(field)
    setReaction('error')
  }

  function showCode(email: string, purpose: OtpPurpose) {
    setPasswordVisible(false)
    setConfirmationVisible(false)
    setActiveField(null)
    setChallenge({ email, purpose, resendAfter: Date.now() + otpResendDelay })
  }

  async function resendUnconfirmed() {
    if (inFlight.current || !unconfirmedEmail) return
    inFlight.current = true
    setPending(true)
    setError('')
    try {
      await auth.resendSignup(unconfirmedEmail)
      showCode(unconfirmedEmail, 'signup')
    } catch (problem) {
      reportError(authMessage(problem))
    } finally {
      inFlight.current = false
      setPending(false)
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (inFlight.current || !auth.configured || (reset && !auth.recovery))
      return
    setError('')
    setReaction(null)
    setUnconfirmedEmail('')
    const form = event.currentTarget
    function invalid(field: NonNullable<typeof errorField>, text: string) {
      reportError(text, field)
      form.querySelector<HTMLElement>('[name="' + field + '"]')?.focus()
    }
    const fields = new FormData(form)
    const get = (name: string) => String(fields.get(name) ?? '')
    const email = get('email').trim()
    const password = get('password')
    if (!reset && !validEmail(email))
      return invalid('email', localT('emailInvalid'))
    if (registration && !validName(get('name')))
      return invalid('name', profileNameMessage)
    if ((registration || reset) && !validPassword(password))
      return invalid('password', localT('passwordLength'))
    if ((registration || reset) && password !== get('confirm'))
      return invalid('confirm', localT('passwordMismatch'))
    if (mode === 'login' && !password)
      return invalid('password', localT('passwordRequired'))

    if (!reset) setEmailDraft(email)
    if (registration) setNameDraft(get('name'))
    inFlight.current = true
    setPending(true)
    try {
      if (mode === 'login') await auth.signIn(email, password)
      if (registration && !(await auth.signUp(get('name'), email, password))) {
        showCode(email, 'signup')
      }
      if (mode === 'forgot') {
        await auth.requestReset(email)
        showCode(email, 'recovery')
      }
      if (reset) {
        await auth.updatePassword(password)
        setMessage(localT('passwordUpdated'))
        await auth.signOut()
      }
      setReaction('success')
    } catch (problem) {
      if (mode === 'login' && authErrorCode(problem) === 'email_not_confirmed')
        setUnconfirmedEmail(email)
      reportError(authMessage(problem))
    } finally {
      inFlight.current = false
      setPending(false)
    }
  }

  if (challenge) {
    return (
      <OtpForm
        {...challenge}
        onEditEmail={() => {
          editingEmail.current = true
          setReaction(null)
          setError('')
          setUnconfirmedEmail('')
          setChallenge(undefined)
        }}
      />
    )
  }

  if (reset && auth.isLoading)
    return <p role="status">{localT('checkingAccess')}</p>

  return (
    <section className="space-y-4">
      <h1 className="text-h2 font-semibold tracking-tight">
        {formTitles()[mode]}
      </h1>
      {!auth.configured && <p role="alert">{localT('loginUnavailable')}</p>}
      {message && (
        <p
          role="status"
          className="rounded-md bg-success-surface p-3 text-sm text-success"
        >
          {message}
        </p>
      )}
      {error && (
        <p
          id={errorId}
          role="alert"
          className="rounded-md bg-destructive-surface p-3 text-sm text-destructive wrap-anywhere"
        >
          {error}
        </p>
      )}
      {unconfirmedEmail && (
        <Button
          variant="outline"
          loading={pending}
          onClick={() => void resendUnconfirmed()}
        >
          {localT('sendConfirmation')}
        </Button>
      )}
      {!message && (!reset || auth.recovery) && (
        <form
          noValidate
          onChange={(event) => {
            if (
              event.target instanceof HTMLInputElement &&
              event.target.name === errorField
            )
              setError('')
          }}
          onSubmit={(event) => void submit(event)}
        >
          <fieldset
            disabled={pending || !auth.configured}
            className="grid min-w-0 gap-3"
          >
            {registration && (
              <label className="grid gap-1 text-sm">
                {localT('name')}
                <Input
                  name="name"
                  autoComplete="name"
                  maxLength={profileNameLimit * 2}
                  {...fieldState('name')}
                  defaultValue={nameDraft}
                  required
                />
              </label>
            )}
            {!reset && (
              <label className="grid gap-1 text-sm">
                Email
                <Input
                  ref={emailInput}
                  name="email"
                  type="text"
                  inputMode="email"
                  autoComplete={mode === 'login' ? 'username' : 'email'}
                  autoCapitalize="none"
                  spellCheck={false}
                  defaultValue={emailDraft}
                  onFocus={(event) => {
                    setActiveField('email')
                    setReaction(null)
                    trackEmail(event.currentTarget)
                  }}
                  onChange={(event) => {
                    setUnconfirmedEmail('')
                    trackEmail(event.currentTarget)
                  }}
                  onSelect={(event) => trackEmail(event.currentTarget)}
                  onBlur={() => setActiveField(null)}
                  maxLength={254}
                  {...fieldState('email')}
                  required
                />
              </label>
            )}
            {passwordField && (
              <div
                className="grid min-w-0 gap-3 text-sm"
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
                  label={localT('password')}
                  name="password"
                  {...fieldState('password')}
                  aria-describedby={registration
                    ? [passwordHintId, fieldState('password')['aria-describedby']].filter(Boolean).join(' ')
                    : fieldState('password')['aria-describedby']}
                  onVisibilityChange={setPasswordVisible}
                  autoComplete={
                    mode === 'login' ? 'current-password' : 'new-password'
                  }
                  required
                />
                {registration && (
                  <p id={passwordHintId} className="text-sm text-muted-foreground">
                    {localT('passwordLength')}
                  </p>
                )}
                {(registration || reset) && (
                  <PasswordInput
                    label={localT('repeatPassword')}
                    name="confirm"
                    {...fieldState('confirm')}
                    confirmation
                    onVisibilityChange={setConfirmationVisible}
                    autoComplete="new-password"
                    required
                  />
                )}
              </div>
            )}
            <Button type="submit" loading={pending && !unconfirmedEmail}>
              {
                {
                  login: localT('signIn'),
                  register: localT('register'),
                  forgot: localT('sendCode'),
                  reset: localT('savePassword'),
                }[mode]
              }
            </Button>
          </fieldset>
        </form>
      )}
      {reset && !auth.recovery && !message && (
        <p role="alert" className="text-sm">
          {localT('recoveryUnavailable')}
        </p>
      )}
      {reset && message && auth.recovery && (
        <Button
          onClick={() =>
            void auth
              .signOut()
              .catch(() => reportError(localT('signOutFailed')))
          }
        >
          {localT('endSession')}
        </Button>
      )}
      <nav
        aria-label={localT('accountAccess')}
        className="flex flex-wrap gap-x-4 text-sm"
      >
        {mode !== 'login' && (!reset || !auth.recovery) && (
          <Link className={authLink} to={routes.login + returnSearch}>
            <Icon name="left" className="size-4" />
            {localT('backToLogin')}
          </Link>
        )}
        {mode === 'login' && (
          <Link className={authLink} to={routes.register + returnSearch}>
            {localT('registerTitle')}
          </Link>
        )}
        {(mode === 'login' || (reset && !auth.recovery && !message)) && (
          <Link className={authLink} to={routes.forgotPassword + returnSearch}>
            {localT('recover')}
          </Link>
        )}
      </nav>
    </section>
  )
}

const authLink =
  'inline-flex min-h-11 items-center gap-1 rounded-md font-medium text-accent-foreground underline-offset-4 hover:underline'
