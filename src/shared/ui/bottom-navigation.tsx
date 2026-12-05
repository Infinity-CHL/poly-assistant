import { useTranslation } from 'react-i18next'
import { Link, matchPath, useLocation } from 'react-router'
import { routes } from '@/shared/config/routes'
import { cn } from '@/shared/lib/utils'
import { Icon } from './icon'
import { PolyPersona } from './poly-persona'
import { moreDestination, primaryDestinations } from './navigation-destinations'

const destinations = [...primaryDestinations, moreDestination]
const moreSections = [
  routes.documents,
  routes.navigation,
  routes.notifications,
  routes.profile,
  routes.settings,
]

export function BottomNavigation({ className }: { className?: string }) {
  const { t } = useTranslation()
  const { pathname } = useLocation()
  const active =
    destinations.find(({ to }) =>
      matchPath({ path: to, end: to === routes.home }, pathname),
    ) ??
    (moreSections.some((path) => matchPath({ path, end: false }, pathname))
      ? moreDestination
      : undefined)

  return (
    <nav
      className={cn(
        'bottom-navigation border-t border-border bg-surface',
        className,
      )}
      aria-label={t('primaryNavigation')}
    >
      <ul className="grid grid-cols-5 gap-px">
        {destinations.map(({ to, label, icon }) => {
          const isActive = active?.to === to
          return (
            <li key={to} className="min-w-0">
              <Link
                to={to}
                aria-current={
                  isActive
                    ? matchPath(to, pathname)
                      ? 'page'
                      : 'location'
                    : undefined
                }
                className="bottom-nav-link rounded-lg"
              >
                <span className="bottom-nav-icon" aria-hidden="true">
                  <span
                    className="bottom-nav-glyph"
                    data-persona={icon === 'persona' || undefined}
                  >
                    {icon === 'persona' ? (
                      <PolyPersona size={42} star motion="calm" />
                    ) : (
                      <Icon
                        name={icon}
                        variant={isActive ? 'bold-duotone' : 'linear'}
                        className="size-[22px]"
                      />
                    )}
                  </span>
                </span>
                <span className="bottom-nav-label">{t(label)}</span>
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
