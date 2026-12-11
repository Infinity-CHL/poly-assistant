import { SmartDashboard } from '@/widgets/smart-dashboard'
import { useLanguage } from '@/shared/i18n'
import { useTranslation } from 'react-i18next'
import type { common } from '@/shared/i18n/common'
import { winterActive } from '@/shared/theme/winter-season'
import { ProfileBadge } from '@/entities/achievement'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import {
  VoiceInputButton,
  VoiceInputFeedback,
  useVoiceInput,
} from '@/features/voice-input'
import { maxMessageLength, useAssistantChat } from '@/features/assistant-chat'
import { Input } from '@/shared/ui/fields'
import { useMinuteClock } from '@/shared/lib/use-minute-clock'
import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/features/auth'
import { normalizeProfileName } from '@/shared/lib/profile-name'
import { useStudentInbox } from '@/features/student-inbox'
import { scheduleQueries } from '@/entities/schedule'
import { routes } from '@/shared/config/routes'
import {
  greetStudent,
  moscowDay,
  moscowDateLabel,
} from '@/shared/lib/student-date'
import { IconButton } from '@/shared/ui/button'
import { readableQueryData } from '@/shared/api/query-errors'
import { useTheme } from '@/shared/theme/theme-context'
import { Icon, type IconName } from '@/shared/ui/icon'
import { SectionHeader } from '@/shared/ui/page-heading'
import { InstallEntry } from '@/features/pwa-install'
import { PolyPersona } from '@/shared/ui/poly-persona'
import { Badge } from '@/shared/ui/surfaces'
import { Skeleton } from '@/shared/ui/skeleton'

const shortcuts: {
  to: string
  title: keyof typeof common.ru
  description: keyof typeof common.ru
  icon: IconName
  color: string
}[] = [
  {
    to: routes.tasks,
    title: 'tasks',
    description: 'homeStudyTasks',
    icon: 'tasks',
    color: 'bg-tasks-surface text-tasks-foreground',
  },
  {
    to: routes.documents,
    title: 'documents',
    description: 'homeGuidance',
    icon: 'documents',
    color: 'bg-documents-surface text-documents-foreground',
  },
  {
    to: routes.navigation,
    title: 'campuses',
    description: 'homeRooms',
    icon: 'navigation',
    color: 'bg-navigation-surface text-navigation-foreground',
  },
]

export default function HomePage() {
  const { t } = useTranslation()
  const { user, profile } = useAuth()
  const name = normalizeProfileName(profile?.display_name ?? '')
  const { draft, setDraft, sendFromHome } = useAssistantChat()
  const { preferences } = useTheme()
  const { language } = useLanguage()
  const voiceEnabled = preferences.voice
  const voice = useVoiceInput({
    value: draft,
    onChange: setDraft,
    maxLength: maxMessageLength,
    disabled: !voiceEnabled,
  })
  const id = user?.id ?? ''
  const groupId = profile?.group_id ?? ''
  const group = useQuery({
    ...scheduleQueries.groups(id),
    enabled: Boolean(id && groupId),
    select: (items) => items.find((item) => item.id === groupId),
    staleTime: 60_000,
  })
  const now = new Date(useMinuteClock())
  const winter = winterActive(now, preferences.winter)
  const selection = { groupId, subgroupId: profile?.subgroup_id ?? undefined }
  const { unread, failed: inboxFailed } = useStudentInbox(id)
  const groupData = readableQueryData(group)

  return (
    <div className="grid min-w-0 grid-cols-1 gap-6 wrap-anywhere lg:gap-8">
      <header className="flex items-center gap-3 sm:gap-6">
        <div className="min-w-0 flex-1">
          <time
            dateTime={moscowDay(now)}
            className="mb-2 block text-sm font-medium text-muted-foreground first-letter:uppercase"
          >
            {moscowDateLabel(now, language)}
          </time>
          <h1 className="text-display font-semibold tracking-tight wrap-anywhere">
            {greetStudent(now, language)}
            {name ? ', ' + name : ''}
            <ProfileBadge owner={user?.id} />
          </h1>
          <div className="mt-3">
            <Badge tone="brand" className="max-w-full wrap-anywhere">
              {group.isPending && groupId ? (
                <span role="status">
                  <span className="sr-only">{t('profileGroupLoading')}</span>
                  <Skeleton className="w-24" />
                </span>
              ) : groupData ? (
                t('profileGroup', { code: groupData.code })
              ) : (
                t('profileGroupUnavailable')
              )}
            </Badge>
          </div>
          {winter && (
            <p
              className="mt-2 text-sm font-medium text-accent-foreground"
              data-winter-greeting
            >
              {language === 'en' ? 'Happy holidays!' : 'Счастливых праздников!'}
            </p>
          )}
        </div>
        <div
          className="relative isolate w-[min(5rem,26vw)] shrink-0 sm:w-28"
          data-winter-scene={winter || undefined}
        >
          <PolyPersona
            star
            greet
            motion="calm"
            size={112}
            winter={winter}
            className="relative w-full"
          />
        </div>
      </header>
      <InstallEntry placement="home" />
      <section
        data-winter-cap
        className="rounded-xl bg-assistant-surface px-4 py-6 sm:px-8 lg:px-10"
      >
        <div className="min-w-0 max-w-lg">
          <h2 className="text-h1 font-semibold tracking-tight">
            {t('homeAssistant')}
          </h2>
          <p className="mt-2 max-w-[31ch] text-sm text-foreground sm:text-base">
            {t('homeIntro')}
          </p>
          <form
            className="mt-4 grid gap-2"
            onSubmit={(event) => {
              event.preventDefault()
              voice.cancel()
              sendFromHome(draft)
            }}
          >
            <div className="a11y-field flex min-w-0 items-center rounded-full border border-control-border bg-surface p-1">
              <label htmlFor="home-assistant-draft" className="sr-only">
                {t('homeQuestion')}
              </label>
              <Input
                id="home-assistant-draft"
                placeholder={t('homeQuestionPlaceholder')}
                className="flex-1 rounded-full border-0 bg-transparent"
                value={draft}
                maxLength={maxMessageLength}
                onChange={(event) => voice.edit(event.target.value)}
              />
              {voiceEnabled && <VoiceInputButton voice={voice} />}
              <IconButton
                type="submit"
                variant="default"
                aria-label={t('homeSend')}
              >
                <Icon name="send" />
              </IconButton>
            </div>
            {voiceEnabled && <VoiceInputFeedback voice={voice} />}
          </form>
        </div>
      </section>
      <SmartDashboard owner={id} selection={selection} now={now.getTime()} />
      <StatusLink to={routes.notifications} title={t('homeUnread')}
        value={unread !== undefined ? String(unread) : inboxFailed ? t('homeLoadError') : <StatusSkeleton />} />
      <section>
        <SectionHeader title={t('homeShortcuts')} />
        <ul className="grid gap-2 sm:grid-cols-3 sm:gap-3">
          {shortcuts.map(({ to, title, description, icon, color }) => (
            <li key={to} className="min-w-0">
              <Link
                to={to}
                data-winter-cap
                className="flex min-h-18 items-center gap-3 rounded-lg border border-border bg-surface p-3 transition-colors hover:bg-muted sm:min-h-32 sm:flex-col sm:items-start"
              >
                <span
                  className={
                    'grid size-10 shrink-0 place-items-center rounded-md ' +
                    color
                  }
                >
                  <Icon name={icon} variant="bold-duotone" className="size-6" />
                </span>
                <span className="min-w-0 flex-1 wrap-anywhere">
                  <span className="block font-semibold">{t(title)}</span>
                  <span className="block text-sm text-muted-foreground">
                    {t(description)}
                  </span>
                </span>
                <Icon
                  name="right"
                  className="text-muted-foreground sm:hidden"
                />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

function StatusSkeleton() {
  const { t } = useTranslation()
  return (
    <span role="status">
      <span className="sr-only">{t('loading')}</span>
      <Skeleton className="h-6 w-8" />
    </span>
  )
}

function StatusLink({
  to,
  title,
  value,
}: {
  to: string
  title: string
  value: ReactNode
}) {
  return (
    <Link
      to={to}
      data-winter-cap
      className="grid min-h-16 gap-1 rounded-lg border border-border bg-surface px-3 py-2 hover:bg-muted"
    >
      <span className="text-sm text-muted-foreground">{title}</span>
      <span
        className={
          typeof value === 'string'
            ? 'motion-reveal font-semibold tabular-nums'
            : 'font-semibold tabular-nums'
        }
      >
        {value}
      </span>
    </Link>
  )
}
