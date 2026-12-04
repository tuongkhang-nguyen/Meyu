import React, { useId } from 'react'

export const parallaxLayers = [
  { name: 'sky', tile: 1120, rate: .1 },
  { name: 'hills', tile: 1120, rate: .25 },
  { name: 'meadow', tile: 1120, rate: .4 },
  { name: 'roadside', tile: 1120, rate: .6 },
  { name: 'road', tile: 480, rate: 1 },
  { name: 'foreground', tile: 960, rate: 1.1 },
]

export function ParallaxLayers() {
  return parallaxLayers.map(({ name }) => {
    const image = `/art/word-race/${name}.svg`
    return <React.Fragment key={name}>
      <link rel="preload" as="image" href={image} />
      <div className={`wr-layer wr-${name}`} data-race-layer={name} style={{ backgroundImage: `url(${image})` }} />
    </React.Fragment>
  })
}

function CheckerFlag({ checks, x, side }) {
  return <g transform={`translate(${x} 7) scale(${side} 1)`}>
    <path d="M0 66 3 1" stroke="#2e504c" strokeWidth="4" strokeLinecap="round" />
    <path d="M3 5c15-14 28 8 46-1l-2 30C27 44 16 24 2 35Z" fill="#fdf3cf" />
    <path d="M3 5c15-14 28 8 46-1l-2 30C27 44 16 24 2 35Z" fill={checks} stroke="#315651" strokeWidth="1.6" />
    <path d="M8 7c11-6 21 1 27 2" fill="none" stroke="#fff9df" strokeWidth="1.4" opacity=".8" />
  </g>
}

function Gate({ finish = false, countdown }) {
  const id = useId()
  const checks = `url(#${id}-checks)`
  return <div className="wr-gate" data-race-marker={finish ? 'finish' : 'start'} data-countdown={countdown || undefined}>
    <svg viewBox="0 0 264 198" className="wr-arch">
      <defs>
        <linearGradient id={`${id}-shade`} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#83c797" /><stop offset=".35" stopColor={finish ? '#3c997e' : '#407e69'} /><stop offset="1" stopColor="#1d494b" />
        </linearGradient>
        <linearGradient id={`${id}-sign`} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor={finish ? '#39967c' : '#386c60'} /><stop offset="1" stopColor={finish ? '#1a5b55' : '#1d494a'} />
        </linearGradient>
        <linearGradient id={`${id}-trim`} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#fff3bf" /><stop offset=".52" stopColor="#f5ce76" /><stop offset="1" stopColor="#b9843f" />
        </linearGradient>
        <pattern id={`${id}-checks`} width="20" height="20" patternUnits="userSpaceOnUse">
          <path d="M0 0h10v10H0Zm10 10h10v10H10Z" fill="#2e514f" />
        </pattern>
      </defs>

      <ellipse cx="47" cy="186" rx="35" ry="8" fill="#263e48" opacity=".4" />
      <ellipse cx="218" cy="184" rx="34" ry="8" fill="#263e48" opacity=".35" />
      <CheckerFlag checks={checks} x={44} side={-1} /><CheckerFlag checks={checks} x={220} side={1} />
      <path d="M37 178V77Q37 39 76 36l117 1q38 2 38 43v97l-22 5V87q0-24-22-25H78q-20 0-20 22v97Z"
        fill={`url(#${id}-shade)`} stroke="#284d4b" strokeWidth="3" strokeLinejoin="round" />
      <path d="M44 169V79q0-35 34-35h112q34 1 34 39v83" fill="none" stroke="#c6e4af" strokeWidth="2.4" opacity=".76" />
      <path d="M36 161l22 3v14l-22-3Zm174 6 22-5v11l-22 7Z" fill={`url(#${id}-trim)`} />
      <path d="M31 175q13-4 30 1l4 10-36-1Zm178 0q13-4 27-3l4 12-34 4Z" fill="#537d70" stroke="#304e4d" strokeWidth="2" />

      <path d="M59 29q73-11 146 0l21 26-16 32q-78 13-156 0L38 55Z" fill={`url(#${id}-trim)`} stroke="#775f45" strokeWidth="2.7" strokeLinejoin="round" />
      <path d="M63 36q69-10 138 0l17 20-13 24q-73 12-146 0L46 56Z" fill={`url(#${id}-sign)`} stroke="#fff0b5" strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M61 44q71-13 142-1" stroke="#a3d4a6" fill="none" strokeWidth="1.6" strokeLinecap="round" opacity=".7" />
      <path d="m57 54 5 5-5 5-5-5Zm150 0 5 5-5 5-5-5Z" fill="#ffdf88" />
      <text x="132" y="71" textAnchor="middle" fontSize={finish ? 30 : 29} fontWeight="1000" letterSpacing="4" fill="#fff5d2" paintOrder="stroke" stroke="#254445" strokeWidth="2.5">{finish ? 'FINISH' : 'START'}</text>

      {finish ? <g fill="#ffdd87">
        <path d="m131 10 4 8 9 1-6 6 1 6-8-3-7 3 1-6-6-6 9-1Z" stroke="#8d7047" strokeWidth="1.4" />
        <path d="m104 18 2 4 5 1-4 3 1 5-4-2-4 2 1-5-3-3 4-1Zm55 0 2 4 5 1-4 3 1 5-4-2-4 2 1-5-3-3 4-1Z" />
      </g> : <g>
        <path d="M106 87h52v17q0 4-5 4h-42q-5 0-5-4Z" fill="#233d47" stroke="#d9b46b" strokeWidth="1.7" />
        <circle className="wr-light-red" cx="117" cy="97" r="5" fill="#824b4d" />
        <circle className="wr-light-amber" cx="132" cy="97" r="5" fill="#81714f" />
        <circle className="wr-light-green" cx="147" cy="97" r="5" fill="#496653" />
      </g>}
    </svg>
    <svg viewBox="0 0 68 86" className="wr-track-line" preserveAspectRatio="none">
      <defs><pattern id={`${id}-stripe`} width="15" height="16" patternUnits="userSpaceOnUse" patternTransform="skewX(-12)">
        <path d="M0 0h15v16H0Z" fill="#f6ebc8" /><path d="M0 0h7.5v8H0Zm7.5 8H15v8H7.5Z" fill="#263948" />
      </pattern></defs>
      <path d="M25 0h32L41 86H8Z" fill={`url(#${id}-stripe)`} opacity=".86" />
      <path d="M25 0 8 86m49-86L41 86" stroke="#f4ebce" strokeWidth="2" opacity=".85" />
    </svg>
    {finish && <RaceCelebration />}
  </div>
}

export function CourseMarkers({ countdown }) {
  return <><Gate countdown={countdown} /><Gate finish /></>
}

const celebrationColors = ['#fff0a9', '#ffb66b', '#79e1c1', '#ff9d94', '#f9fbf3']

function RaceCelebration() {
  return <div className="wr-celebration">
    {Array.from({ length: 18 }, (_, index) => <i key={index} style={{
      '--wr-piece-color': celebrationColors[index % celebrationColors.length],
      '--wr-piece-x': `${((index * 43) % 173) - 86}%`,
      '--wr-piece-y': `${-29 - (index * 17) % 66}%`,
      '--wr-piece-delay': `${(index % 6) * 34}ms`,
      '--wr-piece-turn': `${130 + (index * 83) % 430}deg`,
    }} />)}
  </div>
}
