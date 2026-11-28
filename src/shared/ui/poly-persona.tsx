import { cn } from '@/shared/lib/utils'
import idle from '../assets/persona/idle.svg'
import greeting from '../assets/persona/greeting.svg'
import thinking from '../assets/persona/thinking.svg'
import responding from '../assets/persona/responding.svg'
import success from '../assets/persona/success.svg'
import offline from '../assets/persona/offline.svg'

const states = {
  idle,
  greeting,
  thinking,
  responding,
  success,
  offline,
} as const
export type PersonaState = keyof typeof states

export function PolyPersona({
  state = 'idle',
  size = 64,
  label,
  className,
}: {
  state?: PersonaState
  size?: number
  label?: string
  className?: string
}) {
  return (
    <img
      src={states[state]}
      width={size}
      height={Math.round((size * 102) / 128)}
      alt={label ?? ''}
      className={cn(
        'h-auto max-w-full select-none',
        state === 'thinking' && 'poly-persona-thinking',
        className,
      )}
      draggable={false}
    />
  )
}
