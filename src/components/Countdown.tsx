import { useEffect, useState } from 'react'
import { formatCountdown } from '../lib/time'

export default function Countdown({ airingAt }: { airingAt: number }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(t)
  }, [])
  return <>{formatCountdown(airingAt - Math.floor(now / 1000))}</>
}
