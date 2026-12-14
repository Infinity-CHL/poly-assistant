import { useEffect, useState } from 'react'
import { nextMinuteDelay } from './calendar-navigation'

export function useMinuteClock() {
  const [instant, setInstant] = useState(Date.now)
  useEffect(() => {
    let timer: number | undefined
    const refresh = () => {
      window.clearTimeout(timer)
      const now = Date.now()
      setInstant(now)
      timer = window.setTimeout(refresh, nextMinuteDelay(now))
    }
    timer = window.setTimeout(refresh, nextMinuteDelay(Date.now()))
    window.addEventListener('focus', refresh)
    window.addEventListener('pageshow', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('focus', refresh)
      window.removeEventListener('pageshow', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])
  return instant
}
