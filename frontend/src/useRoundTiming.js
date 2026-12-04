import { useEffect, useMemo, useState } from 'react'

const entranceTime = 900

export function useRoundTiming(timing, readOnly) {
  const origin = useMemo(() => performance.now(), [timing])
  const [sample, setSample] = useState(origin)
  const serverTime = timing?.serverTime ?? 0
  const opens = timing?.choicesOpenAt
  const entrance = opens == null ? null : opens - entranceTime

  useEffect(() => {
    if (readOnly || opens == null) return
    let timer
    function tick() {
      const current = performance.now()
      const now = serverTime + current - origin
      setSample(current)
      const boundary = [entrance, opens].find(time => time > now)
      if (boundary != null) timer = setTimeout(tick, boundary - now)
    }
    tick()
    return () => clearTimeout(timer)
  }, [entrance, opens, origin, serverTime, readOnly])

  const now = serverTime + (readOnly ? 0 : Math.max(0, sample - origin))
  if (entrance != null && now < entrance) return 'question'
  if (opens != null && now < opens) return 'entrance'
  return 'choosing'
}
