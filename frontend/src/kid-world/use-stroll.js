import { useEffect, useState } from 'react'

const between = (value, low, high) => Math.max(low, Math.min(high, value))
const throwTime = 1150, fetchTime = 1100, callTime = 700

// Nhân vật (bé hoặc thú) đi tới chỗ được chạm rồi dùng món đồ ở đó. start: chỗ đứng ban đầu, floor: mép trên của sàn.
export function useStroll({ start, floor, calm, onArrive }) {
  const [walk, setWalk] = useState(null)
  const spot = walk ?? { x: start[0], y: start[1], right: false, time: 0 }
  useEffect(() => {
    if (!walk?.going) return
    const timer = setTimeout(() => {
      setWalk({ ...walk, going: false, using: walk.goal })
      if (walk.goal) onArrive(walk.goal)
    }, walk.time)
    return () => clearTimeout(timer)
  }, [walk])

  // climbs: chỗ tới nằm trên cao, ví dụ đỉnh dốc, nên không giữ trong phần sàn.
  function walkTo(x, y, goal = '', climbs = false) {
    const to = climbs ? { x, y } : { x: between(x, 7, 93), y: between(y, floor, 97) }
    const time = calm ? 0 : between(Math.hypot(to.x - spot.x, (to.y - spot.y) * .9) * 26, 200, 1700)
    setWalk({ ...to, time, goal, going: true, using: '', right: to.x > spot.x })
  }
  const standUp = () => setWalk(old => old && { ...old, using: '', time: 0 })
  return { spot, using: walk?.using ?? '', goal: (walk?.going ? walk.goal : walk?.using) ?? '', going: Boolean(walk?.going), walkTo, standUp, stay: (x, y) => setWalk(old => old && { ...old, x, y, time: 0 }), reset: () => setWalk(null) }
}

// Bạn thú đi theo bé: đuổi bóng rồi mang về, hoặc nằm ngủ tới khi bé gọi.
export function useFollower({ start, spot, going, onFetched }) {
  const [pet, setPet] = useState(null)
  const [place, setPlace] = useState(null)
  useEffect(() => {
    if (pet?.mode !== 'out' && pet?.mode !== 'back') return
    const timer = setTimeout(() => {
      if (pet.mode === 'out') return setPet({ mode: 'back', time: fetchTime, right: !pet.right })
      setPet(null)
      onFetched()
    }, pet.mode === 'out' ? throwTime : fetchTime)
    return () => clearTimeout(timer)
  }, [pet])
  function throwBall() {
    const right = spot.x < 50
    setPet({ mode: 'out', x: right ? 88 : 12, y: 93, time: throwTime - 150, right })
  }
  const moved = 'goal' in spot, mode = pet?.mode ?? ''
  const [dx, dy] = place ?? [spot.x > 55 ? -15 : 15, 3]
  const beside = moved ? { x: spot.x + dx, y: Math.min(97, spot.y + dy) } : { x: start[0], y: start[1] }
  return { ...beside, right: spot.right, time: moved && spot.time ? spot.time + 300 : 0, ...pet, mode, going: going && mode !== 'nap' || mode === 'out' || mode === 'back',
    throwBall, nap: place => setPet({ mode: 'nap', ...place, time: callTime }), call: () => setPet({ mode: 'follow', time: callTime }),
    // near: chỗ bạn thú đứng so với bé khi bé dùng một món cần sân trống.
    follow: near => { setPlace(near ?? null); setPet(old => old?.mode === 'nap' ? old : null) }, leave: () => { setPlace(null); setPet(null) } }
}
