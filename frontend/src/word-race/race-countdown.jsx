import React, { useState } from 'react'
import './word-race.css'

const lights = { 3: 'READY?', 2: 'GET READY!', 1: 'SET!', go: "LET’S RACE!" }

function Cue({ cue, elapsedMs }) {
  const [initialAge] = useState(elapsedMs)
  return <div className="wr-countdown" lang="en" style={{ '--wr-cue-offset': `${-initialAge}ms` }}>
    <div className="wr-countdown-pulse" aria-hidden="true" />
    {cue === 'go' && <svg className="wr-countdown-burst" viewBox="0 0 400 220" aria-hidden="true">
      <path d="m20 90 75 8m-62 36 57-14m222-22 67-13m-70 29 58 15m-82-67 19-22M108 64 79 40m9 144 25-24m163 4 24 20"
        fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
      <path d="m122 27 4 11 11 4-11 4-4 11-4-11-11-4 11-4Zm183 137 4 10 10 4-10 4-4 10-4-10-10-4 10-4Zm36-108 3 7 8 3-8 3-3 8-3-8-7-3 7-3Z" fill="currentColor" />
    </svg>}
    <strong>{cue === 'go' ? 'GO!' : cue}</strong>
    <span>{lights[cue]}</span>
  </div>
}

export function RaceCountdown({ cue, elapsedMs = 0 }) {
  return <div className="wr-countdown-status" role="status" aria-atomic="true">
    {cue && <Cue key={cue} {...{ cue, elapsedMs }} />}
  </div>
}
