import assert from 'node:assert/strict'
import { test } from 'node:test'
import { rewardMotionTiming, rewardTiming } from '../src/reward-timing.js'

test('regular rewards settle within 1.2 seconds and stars land one at a time', () => {
  const { burst, stagger, flight, launch, bounce } = rewardMotionTiming
  assert.ok(burst >= 0 && burst < launch && launch === 450)
  for (const flights of [0, 1, 2, 4]) {
    const timing = rewardTiming(flights)
    assert.equal(timing.arrival, launch + (flights ? flight : 0))
    assert.equal(timing.settled, timing.arrival + Math.max(0, flights - 1) * stagger)
    assert.ok(timing.settled + bounce <= timing.duration)
    assert.equal(timing.duration, 1200)
  }
  assert.ok(rewardTiming(4, true).duration > rewardTiming(4).duration)
})
