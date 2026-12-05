import { routes } from '@/shared/config/routes'
import type { IconName } from './icon'

export type NavigationDestination = {
  to: string
  label:
    | 'home'
    | 'pairs'
    | 'assistant'
    | 'tasks'
    | 'more'
    | 'documents'
    | 'campuses'
    | 'notifications'
    | 'profile'
    | 'settings'
  icon: IconName | 'persona'
}

export const primaryDestinations: NavigationDestination[] = [
  { to: routes.home, label: 'home', icon: 'home' },
  { to: routes.schedule, label: 'pairs', icon: 'schedule' },
  { to: routes.assistant, label: 'assistant', icon: 'persona' },
  { to: routes.tasks, label: 'tasks', icon: 'tasks' },
]

export const moreDestination: NavigationDestination = {
  to: routes.more,
  label: 'more',
  icon: 'more',
}
