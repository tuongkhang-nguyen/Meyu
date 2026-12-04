import React from 'react'
import { createPortal } from 'react-dom'
import { RewardMedal } from './reward-art.jsx'
import { rewardMotionTiming } from './reward-timing.js'

export default function RewardParticles({ event, visual }) {
  const { origin, destination, flights, confetti } = visual
  return origin && (flights || confetti) ? createPortal(<div className="reward-particles" aria-hidden="true"
    data-kind={event.kind} style={{ '--origin-x': origin.x + 'px', '--origin-y': origin.y + 'px' }}>
    {Array.from({ length: flights }, (_, index) => {
      const dx = destination.x - origin.x
      const dy = destination.y - origin.y
      const arc = Math.min(88, Math.max(24, Math.abs(dx) * .3 + Math.abs(dy) * .22)) + index * 6
      return <span className="reward-flight" key={index}
        style={{ left: origin.x, top: origin.y, '--flight-time': rewardMotionTiming.flight + 'ms',
          '--dx': dx + 'px', '--dy': dy + 'px', '--mx': (dx * .48 + (index % 2 ? 22 : -14)) + 'px',
          '--my': (dy * .42 - arc) + 'px', '--delay': (rewardMotionTiming.launch - rewardMotionTiming.burst + index * rewardMotionTiming.stagger) + 'ms' }}><RewardMedal /><i /><i /></span>
    })}
    {Array.from({ length: confetti }, (_, index) => <span className="reward-particle" key={index}
      data-shape={event.kind === 'effort' ? 'heart' : event.kind === 'correct' || index % 3 === 0 ? 'star' : 'ribbon'}
      style={{ '--spread-x': ((index % 2 ? 1 : -1) * (14 + index * 10)) + 'px',
        '--spread-y': (event.kind === 'complete' ? 32 + index * 7 : -18 - (index % 4) * 14) + 'px',
        '--delay': index * 15 + 'ms', '--hue': [43, 277, 16, 182][index % 4] }}>
      {event.kind === 'effort' ? '♥' : event.kind === 'correct' || index % 3 === 0 ? <RewardMedal /> : null}</span>)}
  </div>, document.body) : null
}
