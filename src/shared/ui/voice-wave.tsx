import { useTheme } from '@/shared/theme/theme-context'
import { cn } from '@/shared/lib/utils'

/** Decorative session activity, not a measured microphone signal. */
export function VoiceWave({ active = false }: { active?: boolean }) {
  const { motionEnabled } = useTheme()
  return (
    <span data-voice-wave aria-hidden="true" className="inline-flex h-7 shrink-0 items-center gap-0.5 text-primary">
      {[8, 15, 23, 12, 19, 9, 15].map((height, index) => (
        <span key={index} className={cn('w-1 rounded-full bg-current', active && motionEnabled && 'motion-safe:animate-pulse')}
          style={{ height, animationDelay: `${index * 110}ms`, animationDuration: '850ms' }} />
      ))}
    </span>
  )
}
