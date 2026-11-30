import { cn } from '@/shared/lib/utils'
import sprite from '../assets/solar/icons.svg?no-inline'

const icons = {
  home: ['home-2-linear', 'home-2-bold-duotone'],
  schedule: ['calendar-mark-linear', 'calendar-mark-bold-duotone'],
  tasks: [
    'checklist-minimalistic-linear',
    'checklist-minimalistic-bold-duotone',
  ],
  documents: ['documents-linear', 'documents-bold-duotone'],
  navigation: ['map-point-linear', 'map-point-bold-duotone'],
  notifications: ['bell-linear', 'bell-bold-duotone'],
  profile: ['user-rounded-linear', 'user-rounded-bold-duotone'],
  settings: ['settings-linear', 'settings-bold-duotone'],
  search: ['magnifier-linear'],
  filter: ['filter-linear'],
  newChat: ['chat-round-dots-linear'],
  history: ['history-linear'],
  pen: ['pen-linear'],
  trash: ['trash-bin-trash-linear'],
  send: ['plain-linear'],
  microphone: ['microphone-linear'],
  copy: ['copy-linear'],
  logout: ['logout-2-linear'],
  error: ['danger-circle-linear'],
  info: ['info-circle-linear'],
  feedback: ['chat-round-dots-linear'],
  eye: ['eye-linear'],
  eyeClosed: ['eye-closed-linear'],
  more: ['menu-dots-linear', 'menu-dots-bold-duotone'],
  arrow: ['arrow-right-linear'],
  external: ['arrow-right-up-linear'],
  left: ['alt-arrow-left-linear'],
  right: ['alt-arrow-right-linear'],
  down: ['alt-arrow-down-linear'],
  sun: ['sun-linear'],
  moon: ['moon-linear'],
  monitor: ['monitor-linear'],
  check: ['check-circle-linear'],
  close: ['close-circle-linear'],
  wifi: ['wi-fi-router-linear'],
} as const

export type IconName = keyof typeof icons

export function Icon({
  name,
  variant = 'linear',
  className,
}: {
  name: IconName
  variant?: 'linear' | 'bold-duotone'
  className?: string
}) {
  const [linear, bold] = icons[name]
  const id = variant === 'bold-duotone' ? (bold ?? linear) : linear
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      className={cn('inline-block size-5 shrink-0', className)}
    >
      <use href={sprite + '#' + id} />
    </svg>
  )
}
