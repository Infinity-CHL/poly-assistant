import type { ComponentType } from 'react'

export function useLocalRive(options: {
  buffer: ArrayBuffer
  autoplay: boolean
  onLoadError: () => void
}): {
  rive: { play(): void; pause(): void } | null
  RiveComponent: ComponentType<{ className?: string }>
}
