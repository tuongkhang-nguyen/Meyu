import { useEffect, useState } from 'react'

const query = '(prefers-reduced-motion: reduce)'

export function useReducedMotion(roomPreference = false) {
  const [system, setSystem] = useState(() => Boolean(globalThis.matchMedia?.(query).matches))
  useEffect(() => {
    const media = globalThis.matchMedia?.(query)
    if (!media) return
    const update = () => setSystem(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  return Boolean(roomPreference || system)
}
