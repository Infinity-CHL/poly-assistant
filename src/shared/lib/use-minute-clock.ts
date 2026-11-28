import { useEffect, useState } from 'react'

export function useMinuteClock() {
  const [instant, setInstant] = useState(Date.now)
  useEffect(() => {
    const refresh = () => setInstant(Date.now())
    const timer = window.setInterval(refresh, 60_000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])
  return instant
}
