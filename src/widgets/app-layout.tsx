import type { common } from '@/shared/i18n/common'
import { useTranslation } from 'react-i18next'
import { useProductActivity } from '@/features/product-activity'
import { isAccessError, isTemporaryQueryError } from '@/shared/api/query-errors'
import { useQuery } from '@tanstack/react-query'
import { inboxQuery } from '@/entities/notification'
import {
  Suspense,
  useCallback,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
} from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { useAuth } from '@/features/auth'
import { PioneerCongratulations } from './pioneer-congratulations'
import { GroupScheduleImport } from '@/features/schedule-import'
import { AssistantChatProvider } from '@/features/assistant-chat'
import { brand } from '@/shared/config/brand'
import { routes } from '@/shared/config/routes'
import { cn } from '@/shared/lib/utils'
import { normalizeProfileName } from '@/shared/lib/profile-name'
import { BrandLogo } from '@/shared/ui/brand-logo'
import { BackButton } from '@/shared/ui/back-button'
import { useTheme } from '@/shared/theme/theme-context'
import { winterActive } from '@/shared/theme/winter-season'
import { useMinuteClock } from '@/shared/lib/use-minute-clock'
import { WinterSnow } from '@/shared/ui/winter-snow'
import { Icon } from '@/shared/ui/icon'
import { LanguagePicker } from '@/shared/ui/language-picker'
import { ThemeToggle } from '@/shared/ui/theme-switcher'
import { BottomNavigation } from '@/shared/ui/bottom-navigation'
import {
  moreDestination,
  primaryDestinations,
  type NavigationDestination,
} from '@/shared/ui/navigation-destinations'
import { PolyPersona } from '@/shared/ui/poly-persona'
import { ProfileAvatar } from '@/entities/profile'
import { LoadingState, OfflineState } from '@/shared/ui/states'

const secondary: NavigationDestination[] = [
  { to: routes.documents, label: 'documents', icon: 'documents' },
  { to: routes.navigation, label: 'campuses', icon: 'navigation' },
  { to: routes.notifications, label: 'notifications', icon: 'notifications' },
  { to: routes.profile, label: 'profile', icon: 'profile' },
  { to: routes.settings, label: 'settings', icon: 'settings' },
]
const dynamicSchedule =
  import.meta.env.VITE_SCHEDULE_DYNAMIC_IMPORT_ENABLED === 'true'
const backFrom = new Set<string>([
  ...secondary.map(({ to }) => to),
  routes.internationalApp,
])
const pageTitles: Record<string, keyof (typeof common)['ru']> = {
  ...Object.fromEntries(
    [...primaryDestinations, ...secondary].map(({ to, label }) => [to, label]),
  ),
  [routes.schedule]: 'schedule',
  [routes.tasks]: 'studyPlan',
  [routes.documents]: 'documents',
  [routes.navigation]: 'campuses',
  [routes.more]: 'more',
  [routes.internationalApp]: 'support',
}

function subscribeConnection(listener: () => void) {
  window.addEventListener('online', listener)
  window.addEventListener('offline', listener)
  return () => {
    window.removeEventListener('online', listener)
    window.removeEventListener('offline', listener)
  }
}

function MenuLinks({ links }: { links: readonly NavigationDestination[] }) {
  const { t } = useTranslation()
  return (
    <ul className="grid gap-1">
      {links.map(({ to, label, icon }) => (
        <li key={to} className="min-w-0">
          <NavLink
            to={to}
            end={to === routes.home}
            className={({ isActive }) =>
              cn(
                'flex min-h-11 min-w-0 items-center gap-3 rounded-lg px-3 text-sm',
                isActive
                  ? 'bg-accent font-semibold text-accent-foreground'
                  : 'font-medium text-muted-foreground hover:bg-muted hover:text-foreground',
              )
            }
          >
            {({ isActive }) => (
              <>
                {icon === 'persona' ? (
                  <PolyPersona star size={27} className="-my-0.5" />
                ) : (
                  <Icon
                    name={icon}
                    variant={isActive ? 'bold-duotone' : 'linear'}
                    className="size-[22px]"
                  />
                )}
                <span>{t(label)}</span>
              </>
            )}
          </NavLink>
        </li>
      ))}
    </ul>
  )
}

function RouteMotion({
  path,
  onRoute,
}: {
  path: string
  onRoute: (path: string) => void
}) {
  useLayoutEffect(() => onRoute(path), [onRoute, path])
  return null
}

export function AppLayout() {
  const { t } = useTranslation()
  const { profile, user, session } = useAuth()
  const { preferences, motionEnabled } = useTheme()
  const showBadge = preferences.notificationBadge
  const winter =
    winterActive(new Date(useMinuteClock()), preferences.winter) &&
    !preferences.highContrast
  const inbox = useQuery({
    ...inboxQuery(user?.id ?? ''),
    enabled: Boolean(user),
    refetchInterval: (query) =>
      query.state.error && !isTemporaryQueryError(query.state.error)
        ? false
        : 60_000,
  })
  const unread =
    !showBadge || isAccessError(inbox.error) ? 0 : (inbox.data?.unread ?? 0)
  const location = useLocation()
  useProductActivity(user?.id, location.pathname)
  const path = location.pathname.replace(/\/+$/, '') || routes.home
  const winterSnow =
    winter &&
    (path === routes.home || path === routes.schedule || path === routes.more)
  const isAssistant =
    path === routes.assistant || path.startsWith(routes.assistant + '/')
  const layout = useRef<HTMLDivElement>(null)
  const main = useRef<HTMLElement>(null)
  const routeContent = useRef<HTMLDivElement>(null)
  const lastSection = useRef<string>(null)
  const revealRoute = useCallback((section: string) => {
    if (lastSection.current === section) return
    if (main.current) {
      main.current.scrollTop = 0
      if (lastSection.current !== null)
        main.current.focus({ preventScroll: true })
    }
    lastSection.current = section
    const element = routeContent.current
    if (element)
      element.dataset.routeMotion =
        element.dataset.routeMotion === 'a' ? 'b' : 'a'
  }, [])
  const motionPath = isAssistant ? routes.assistant : path
  useLayoutEffect(() => {
    const viewport = window.visualViewport
    const element = layout.current
    if (!viewport || !element) return
    const touch = window.matchMedia('(any-pointer: coarse)')
    let frame = 0
    let layoutWidth = window.innerWidth
    let restingHeight = window.innerHeight
    let keyboard = false

    function update() {
      frame = 0
      if (!viewport || !element || Math.abs(viewport.scale - 1) > 0.01) return

      const active = document.activeElement
      const editing =
        active instanceof HTMLElement &&
        (active.isContentEditable ||
          active.matches(
            'textarea, input:not([type]), input:is([type=text], [type=search], [type=email], [type=password], [type=tel], [type=url], [type=number])',
          ))
      if (layoutWidth !== window.innerWidth || (!editing && !keyboard)) {
        layoutWidth = window.innerWidth
        restingHeight = window.innerHeight
      }

      // Some keyboards resize only the visual viewport and also pan it.
      const heightBeforeKeyboard = touch.matches
        ? Math.max(window.innerHeight, restingHeight)
        : window.innerHeight
      keyboard =
        (editing || keyboard) && heightBeforeKeyboard - viewport.height > 120
      element.style.setProperty('--app-viewport-height', viewport.height + 'px')
      element.style.setProperty(
        '--app-viewport-top',
        (keyboard ? Math.max(0, viewport.offsetTop) : 0) + 'px',
      )
      element.toggleAttribute('data-keyboard', keyboard)
    }

    const scheduleUpdate = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    update()
    viewport.addEventListener('resize', scheduleUpdate)
    viewport.addEventListener('scroll', scheduleUpdate)
    window.addEventListener('resize', scheduleUpdate)
    document.addEventListener('focusin', scheduleUpdate)
    document.addEventListener('focusout', scheduleUpdate)
    return () => {
      cancelAnimationFrame(frame)
      viewport.removeEventListener('resize', scheduleUpdate)
      viewport.removeEventListener('scroll', scheduleUpdate)
      window.removeEventListener('resize', scheduleUpdate)
      document.removeEventListener('focusin', scheduleUpdate)
      document.removeEventListener('focusout', scheduleUpdate)
      element.style.removeProperty('--app-viewport-height')
      element.style.removeProperty('--app-viewport-top')
      element.removeAttribute('data-keyboard')
    }
  }, [])
  const online = useSyncExternalStore(
    subscribeConnection,
    () => navigator.onLine,
  )
  const title = isAssistant
    ? t('assistantTitle')
    : pageTitles[path]
      ? t(pageTitles[path])
      : brand.displayName
  const hasContentHeading =
    path === routes.home ||
    path === routes.tasks ||
    path === routes.navigation ||
    (path === routes.schedule && Boolean(profile?.group_id))
  const HeaderTitle = hasContentHeading ? 'span' : 'h1'
  const compactLeading = !backFrom.has(path) && (hasContentHeading || isAssistant || path === routes.more || path === routes.schedule)

  return (
    <div
      className="app-layout"
      ref={layout}
      data-assistant={isAssistant || undefined}
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-40 focus:rounded-md focus:bg-surface focus:p-3"
      >
        {t('skip')}
      </a>
      <aside className="app-desktop-nav flex-col border-r border-border bg-surface p-4">
        <Link
          to={routes.home}
          className="mb-8 inline-flex w-fit rounded-md px-2"
          aria-label={brand.displayName + ' — ' + t('home')}
        >
          <BrandLogo />
        </Link>
        <nav aria-label={t('primaryNavigation')} className="grid gap-6">
          <MenuLinks links={primaryDestinations} />
          <MenuLinks links={[...secondary, moreDestination]} />
        </nav>
        <p className="mt-auto px-3 pt-8 text-xs text-muted-foreground">
          {brand.tagline}
        </p>
      </aside>
      <header className="app-header border-b border-border bg-surface">
        <div className="mx-auto flex min-h-16 max-w-[69rem] flex-wrap items-center justify-between gap-x-2 gap-y-1 py-1">
          <div data-header-leading className="flex min-w-0 flex-1 basis-20 items-center gap-1 sm:gap-2">
            <BackButton
              fallback={
                path === routes.settings && location.hash
                  ? routes.settings
                  : backFrom.has(path)
                    ? routes.more
                    : undefined
              }
            />
            {compactLeading && (
              <Link to={routes.home} aria-label={brand.displayName + ' — ' + t('home')}
                className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-muted sm:hidden">
                <PolyPersona star size={32} motion="none" />
              </Link>
            )}
            <HeaderTitle className={cn(
              'min-w-0 text-sm font-semibold wrap-anywhere',
              compactLeading && 'sr-only sm:not-sr-only',
            )}>
              {title}
            </HeaderTitle>
          </div>
          <div data-header-actions className="relative ml-auto flex max-w-full flex-wrap items-center justify-end gap-0.5 sm:gap-2">
            <LanguagePicker dropdown compact />
            <ThemeToggle />
            <Link
              to={routes.notifications}
              className="relative grid size-11 shrink-0 place-items-center rounded-full text-foreground hover:bg-muted"
            >
              <Icon name="notifications" className="size-[22px]" />
              <span className="sr-only">
                {t('notifications')}{unread > 0 ? ' (' + unread + ')' : ''}
              </span>
              {unread > 0 && (
                <span className="absolute top-0 right-0 min-w-4 rounded-full bg-primary px-1 text-center text-[0.625rem] leading-4 font-semibold text-primary-foreground">
                  {unread > 99 ? '99+' : unread}
                </span>
              )}
            </Link>
            <Link
              to={routes.profile}
              className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-muted"
            >
              <ProfileAvatar
                owner={user?.id}
                path={profile?.avatar_path}
                name={normalizeProfileName(profile?.display_name ?? '')}
              />
              <span className="sr-only">{t('profile')}</span>
            </Link>
          </div>
        </div>
      </header>
      <main
        ref={main}
        id="main-content"
        tabIndex={-1}
        data-winter-decor={winter || undefined}
        className="app-main min-w-0 py-6 sm:py-8 lg:py-8"
      >
        <div ref={routeContent} className="mx-auto max-w-[69rem]">
          {import.meta.env.VITE_PIONEER_ENABLED === 'true' && user?.id && (
            <PioneerCongratulations key={user.id} owner={user.id} />
          )}
          {dynamicSchedule && (
            <GroupScheduleImport
              viewer={user?.id}
              groupId={profile?.group_id}
              token={session?.access_token}
              showSourceLinks={path !== routes.schedule}
              visible={
                path === routes.home ||
                path === routes.schedule ||
                path === routes.profile
              }
            />
          )}
          {!online && (
            <div className="mb-4">
              <OfflineState />
            </div>
          )}
          <AssistantChatProvider
            key={user?.id}
            ownerId={user?.id ?? ''}
            accessToken={session?.access_token}
          >
            <Suspense fallback={<LoadingState label={t('loadingPage')} />}>
              <RouteMotion path={motionPath} onRoute={revealRoute} />
              <Outlet />
            </Suspense>
          </AssistantChatProvider>
        </div>
      </main>
      {winterSnow && motionEnabled && <WinterSnow />}
      <BottomNavigation className="app-mobile-nav" />
    </div>
  )
}
