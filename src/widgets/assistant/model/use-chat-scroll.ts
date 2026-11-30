import { useLayoutEffect, useRef, useState } from 'react'
import { isNearLatest } from './chat-presentation'

export function useChatScroll(chatId: string | null) {
  const viewport = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const pinned = useRef(true)
  const [reading, setReading] = useState<{
    chatId: string | null
    showLatest: boolean
  }>()

  useLayoutEffect(() => {
    const area = viewport.current
    const transcript = content.current
    if (!area || !transcript) return
    pinned.current = true
    area.scrollTop = area.scrollHeight
    const observer = new ResizeObserver(() => {
      if (pinned.current) area.scrollTop = area.scrollHeight
      const showLatest = !isNearLatest(area)
      setReading((prev) =>
        prev?.chatId === chatId && prev.showLatest === showLatest
          ? prev
          : { chatId, showLatest },
      )
    })
    observer.observe(area)
    observer.observe(transcript)
    return () => observer.disconnect()
  }, [chatId])

  function onScroll() {
    const area = viewport.current
    if (!area) return
    const showLatest = !isNearLatest(area)
    pinned.current = !showLatest
    setReading((prev) =>
      prev?.chatId === chatId && prev.showLatest === showLatest
        ? prev
        : { chatId, showLatest },
    )
  }

  function jumpToLatest() {
    const area = viewport.current
    if (!area) return
    pinned.current = true
    area.scrollTop = area.scrollHeight
    area.focus({ preventScroll: true })
    setReading({ chatId, showLatest: false })
  }

  return {
    viewport,
    content,
    onScroll,
    jumpToLatest,
    pause: () => {
      pinned.current = false
    },
    showLatest: reading?.chatId === chatId && reading.showLatest,
  }
}
