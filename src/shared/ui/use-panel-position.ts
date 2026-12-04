import { useEffect, useState, type CSSProperties, type RefObject } from 'react'

export function usePanelPosition(
  open: boolean,
  anchor: RefObject<HTMLElement | null> | undefined,
  preferredHeight: number,
) {
  const [position, setPosition] = useState<CSSProperties>()
  useEffect(() => {
    if (!open) return
    const visual = window.visualViewport
    function fit() {
      const field = anchor?.current?.getBoundingClientRect()
      const height = visual?.height ?? innerHeight
      const scale =
        parseFloat(getComputedStyle(document.documentElement).fontSize) / 16
      const width = Math.min(innerWidth - 16, 352 * scale)
      setPosition({
        '--overlay-height': height + 'px',
        '--overlay-bottom':
          Math.max(0, innerHeight - height - (visual?.offsetTop ?? 0)) + 'px',
        '--overlay-left': field
          ? Math.max(8, Math.min(field.left, innerWidth - width - 8)) + 'px'
          : undefined,
        '--overlay-top': field
          ? Math.max(
              8,
              Math.min(field.bottom + 8, height - preferredHeight * scale),
            ) + 'px'
          : undefined,
      } as CSSProperties)
    }
    fit()
    visual?.addEventListener('resize', fit)
    visual?.addEventListener('scroll', fit)
    window.addEventListener('resize', fit)
    return () => {
      visual?.removeEventListener('resize', fit)
      visual?.removeEventListener('scroll', fit)
      window.removeEventListener('resize', fit)
    }
  }, [open, anchor, preferredHeight])
  return position
}
