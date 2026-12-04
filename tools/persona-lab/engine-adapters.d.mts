import type { ComponentType, SVGProps } from 'react'

type PathProps = SVGProps<SVGPathElement> & {
  initial: false
  animate: { d: string | string[] }
  transition: { duration: number; repeat?: number; times?: number[]; ease?: 'easeInOut' }
}
export const MotionPath: ComponentType<PathProps>
