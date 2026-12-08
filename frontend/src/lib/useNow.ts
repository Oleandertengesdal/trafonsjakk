import { useEffect, useState } from 'react'

/** The time, updated every {@code ms} while {@code on} (clocks, deadlines). */
export function useNow(on: boolean, ms: number) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!on) return
    const timer = window.setInterval(() => setNow(Date.now()), ms)
    return () => window.clearInterval(timer)
  }, [on, ms])
  return now
}
