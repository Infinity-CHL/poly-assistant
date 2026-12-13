import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate } from 'react-router'
import { useAuth } from '@/features/auth'
import { prepareGuestDemo, type GuestResult } from '@/features/guest-demo'
import { routes } from '@/shared/config/routes'
import { useLanguage } from '@/shared/i18n'
import { calendarDateLabel } from '@/shared/lib/student-date'
import { ButtonLink } from '@/shared/ui/button'
import { LanguagePicker } from '@/shared/ui/language-picker'
import { PageHeader, SectionHeader } from '@/shared/ui/page-heading'
import { ErrorState, LoadingState } from '@/shared/ui/states'
import { Badge, Card } from '@/shared/ui/surfaces'

function GuestWorkspace() {
  const { t } = useTranslation()
  const { language } = useLanguage()
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<GuestResult>()

  useEffect(() => {
    let active = true
    let expiration: ReturnType<typeof setTimeout> | undefined
    void prepareGuestDemo().then((outcome) => {
      if (!active) return
      if (outcome.status !== 'ready') {
        setResult(outcome)
        return
      }
      const remaining = Date.parse(outcome.demo.expiresAt) - Date.now()
      if (remaining <= 0) {
        setResult({ status: 'expired' })
        return
      }
      setResult(outcome)
      expiration = setTimeout(() => setResult({ status: 'expired' }), remaining)
    })
    return () => {
      active = false
      clearTimeout(expiration)
    }
  }, [attempt])

  if (!result) return <LoadingState label={t('guestLoading')} />
  if (result.status === 'expired') return <ErrorState message={t('guestExpired')} />
  if (result.status === 'unavailable') return (
    <ErrorState message={t('guestUnavailable')} retry={() => {
      setResult(undefined)
      setAttempt((value) => value + 1)
    }} />
  )

  const { demo } = result
  return (
    <div className="grid gap-4">
      <Card>
        <p className="text-h3 font-semibold">{t('guestStudent')}</p>
        <Badge>{t('profileGroup', { code: demo.group })}</Badge>
      </Card>
      <section>
        <SectionHeader title={t('schedule')} />
        <Card>
          <p className="mb-2 text-sm text-muted-foreground">{calendarDateLabel(demo.date, language)} · {t('guestMoscow')}</p>
          <ul className="grid gap-3">
            {demo.lessons.map((lesson) => (
              <li key={lesson.starts}>
                <p className="font-semibold">{lesson[language]}</p>
                <p className="text-sm text-muted-foreground">{lesson.starts}–{lesson.ends} · {lesson.room}</p>
              </li>
            ))}
          </ul>
        </Card>
      </section>
      <section>
        <SectionHeader title={t('studyPlan')} />
        <Card>
          <ul className="grid gap-3">
            {demo.tasks.map((task) => (
              <li key={task.dueOn}>
                <p className="font-semibold">{task[language]}</p>
                <p className="text-sm text-muted-foreground">{calendarDateLabel(task.dueOn, language)}</p>
              </li>
            ))}
          </ul>
        </Card>
      </section>
    </div>
  )
}

export default function DemoPage() {
  const { t } = useTranslation()
  const { isLoading, user, recovery } = useAuth()
  if (user) return <Navigate to={recovery ? routes.resetPassword : routes.home} replace />

  return (
    <main className="mx-auto max-w-3xl px-4 py-6 wrap-anywhere">
      <PageHeader title={t('guestTitle')} description={t('guestDescription')} action={<LanguagePicker dropdown short />} />
      {isLoading ? <LoadingState label={t('guestLoading')} /> : <GuestWorkspace />}
      <ButtonLink className="mt-4" variant="outline" to={routes.welcome}>{t('guestBack')}</ButtonLink>
    </main>
  )
}
