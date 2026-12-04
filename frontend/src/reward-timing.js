export const rewardMotionTiming = { burst: 170, launch: 450, flight: 430, stagger: 55, bounce: 150 }

export function rewardTiming(flights, special = false) {
  const { launch, flight, stagger } = rewardMotionTiming
  const arrival = launch + (flights > 0 ? flight : 0)
  const duration = special ? 1380 : 1200
  return { arrival, duration, settled: arrival + Math.max(0, flights - 1) * stagger }
}
