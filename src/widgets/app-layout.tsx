import { isAccessError, isTemporaryQueryError } from '@/shared/api/query-errors'
import { useQuery } from '@tanstack/react-query'
import { inboxQuery } from '@/entities/notification'
import {
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
} from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { useAuth } from '@/features/auth'
import { GroupScheduleImport } from '@/features/schedule-import'
import { AssistantChatProvider } from '@/features/assistant-chat'
import { brand } from '@/shared/config/brand'
import { routes } from '@/shared/config/routes'
import { cn } from '@/shared/lib/utils'
import { BrandLogo } from '@/shared/ui/brand-logo'
import { BackButton } from '@/shared/ui/back-button'
import { useTheme } from '@/shared/theme/theme-context'
import { Icon, type IconName } from '@/shared/ui/icon'
import { PolyPersona } from '@/shared/ui/poly-persona'
import { ProfileAvatar } from '@/entities/profile'
import { LoadingState, OfflineState } from '@/shared/ui/states'

type Destination = { to: string; label: string; icon: IconName | 'persona' }
const primary: Destination[] = [
  { to: routes.home, label: 'Главная', icon: 'home' },
  { to: routes.schedule, label: 'Пары', icon: 'schedule' },
  { to: routes.assistant, label: brand.assistantName, icon: 'persona' },
  { to: routes.tasks, label: 'Задачи', icon: 'tasks' },
]
const secondary: Destination[] = [
  { to: routes.documents, label: 'Документы', icon: 'documents' },
  { to: routes.navigation, label: 'Навигация', icon: 'navigation' },
  { to: routes.notifications, label: 'Уведомления', icon: 'notifications' },
  { to: routes.profile, label: 'Профиль', icon: 'profile' },
  { to: routes.settings, label: 'Настройки', icon: 'settings' },
]
const more: Destination = { to: routes.more, label: 'Ещё', icon: 'more' }
const mobile = [...primary, more]
const dynamicSchedule =
  import.meta.env.VITE_SCHEDULE_DYNAMIC_IMPORT_ENABLED === 'true'
const backFrom = new Set<string>(secondary.map(({ to }) => to))
const pageTitles: Record<string, string> = {
  ...Object.fromEntries(
    [...primary, ...secondary].map(({ to, label }) => [to, label]),
  ),
  [routes.schedule]: 'Расписание',
  [routes.tasks]: 'Учебный план',
  [routes.documents]: 'Документы и справки',
  [routes.navigation]: 'Кампусы',
  [routes.more]: 'Ещё',
}

function subscribeConnection(listener: () => void) {
  window.addEventListener('online', listener)
  window.addEventListener('offline', listener)
  return () => {
    window.removeEventListener('online', listener)
    window.removeEventListener('offline', listener)
  }
}

function MenuLinks({
  links,
  mobile = false,
}: {
  links: Destination[]
  mobile?: boolean
}) {
  return (
    <ul className={cn(mobile ? 'grid grid-cols-5 gap-0.5' : 'grid gap-1')}>
      {links.map(({ to, label, icon }) => (
        <li key={to} className="min-w-0">
          <NavLink
            to={to}
            end={to === routes.home}
            aria-label={mobile && icon === 'persona' ? label : undefined}
            className={({ isActive }) =>
              cn(
                'flex min-w-0 items-center rounded-lg',
                mobile
                  ? 'motion-nav-link min-h-14 flex-col justify-center gap-0.5 px-0.5 py-1 text-center text-xs leading-tight'
                  : 'min-h-11 gap-3 px-3 text-sm',
                mobile && icon === 'persona'
                  ? 'app-persona-link relative'
                  : isActive
                    ? 'bg-accent font-semibold text-accent-foreground'
                    : cn(
                        'font-medium hover:bg-muted hover:text-foreground',
                        mobile ? 'text-foreground' : 'text-muted-foreground',
                      ),
              )
            }
          >
            {({ isActive }) => (
              <>
                {icon === 'persona' ? (
                  <PolyPersona
                    star
                    motion={mobile ? 'playful' : 'none'}
                    size={mobile ? 64 : 27}
                    className={mobile ? 'app-nav-persona' : '-my-0.5'}
                  />
                ) : (
                  <Icon
                    name={icon}
                    variant={isActive ? 'bold-duotone' : 'linear'}
                    className="size-[22px]"
                  />
                )}
                {(!mobile || icon !== 'persona') && <span>{label}</span>}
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
  const { profile, user, session } = useAuth()
  const showBadge = useTheme().preferences.notificationBadge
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
  const path = location.pathname.replace(/\/+$/, '') || routes.home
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
    ? 'Ассистент'
    : (pageTitles[path] ?? brand.displayName)
  useEffect(() => {
    document.title = title + ' · ' + brand.displayName
  }, [title])
  const hasContentHeading =
    path === routes.home ||
    path === routes.tasks ||
    path === routes.navigation ||
    (path === routes.schedule && Boolean(profile?.group_id))
  const HeaderTitle = hasContentHeading ? 'span' : 'h1'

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
        К содержимому
      </a>
      <aside className="app-desktop-nav flex-col border-r border-border bg-surface p-4">
        <Link
          to={routes.home}
          className="mb-8 inline-flex w-fit rounded-md px-2"
          aria-label={brand.displayName + ' — главная'}
        >
          <BrandLogo />
        </Link>
        <nav aria-label="Основная навигация" className="grid gap-6">
          <MenuLinks links={primary} />
          <MenuLinks links={[...secondary, more]} />
        </nav>
        <p className="mt-auto px-3 pt-8 text-xs text-muted-foreground">
          {brand.tagline}
        </p>
      </aside>
      <header className="app-header border-b border-border bg-surface">
        <div className="mx-auto flex min-h-16 max-w-[69rem] items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-1 sm:gap-2">
            <BackButton
              fallback={backFrom.has(path) ? routes.more : undefined}
            />
            <HeaderTitle className="min-w-0 text-sm font-semibold wrap-anywhere">
              {title}
            </HeaderTitle>
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-3">
            <Link
              to={routes.notifications}
              className="relative grid size-11 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <Icon name="notifications" className="size-[22px]" />
              <span className="sr-only">
                Уведомления{unread > 0 ? ', непрочитано ' : ''}
              </span>
              {unread > 0 && (
                <span className="absolute top-0 right-0 min-w-4 rounded-full bg-primary px-1 text-center text-[0.625rem] leading-4 font-semibold text-primary-foreground">
                  {unread > 99 ? '99+' : unread}
                </span>
              )}
            </Link>
            <Link
              to={routes.profile}
              className="grid size-11 place-items-center rounded-full hover:bg-muted"
            >
              <ProfileAvatar
                owner={user?.id}
                path={profile?.avatar_path}
                name={profile?.display_name}
              />
              <span className="sr-only">Профиль</span>
            </Link>
          </div>
        </div>
      </header>
      <main
        ref={main}
        id="main-content"
        tabIndex={-1}
        className="app-main min-w-0 py-6 sm:py-8 lg:py-8"
      >
        <div ref={routeContent} className="mx-auto max-w-[69rem]">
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
            <Suspense fallback={<LoadingState label="Загружаем страницу…" />}>
              <RouteMotion path={motionPath} onRoute={revealRoute} />
              <Outlet />
            </Suspense>
          </AssistantChatProvider>
        </div>
      </main>
      <nav
        className="app-mobile-nav border-t border-border bg-surface"
        aria-label="Основная навигация"
      >
        <MenuLinks links={mobile} mobile />
      </nav>
    </div>
  )
}
