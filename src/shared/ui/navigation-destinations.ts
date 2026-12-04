import { brand } from '@/shared/config/brand'
import { routes } from '@/shared/config/routes'
import type { IconName } from './icon'

export type NavigationDestination = {
  to: string
  label: string
  icon: IconName | 'persona'
}

export const primaryDestinations: NavigationDestination[] = [
  { to: routes.home, label: 'Главная', icon: 'home' },
  { to: routes.schedule, label: 'Пары', icon: 'schedule' },
  { to: routes.assistant, label: brand.assistantName, icon: 'persona' },
  { to: routes.tasks, label: 'Задачи', icon: 'tasks' },
]

export const moreDestination: NavigationDestination = {
  to: routes.more,
  label: 'Ещё',
  icon: 'more',
}
