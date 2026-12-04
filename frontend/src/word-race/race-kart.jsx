import React, { useId } from 'react'
import { Animal } from '../art.jsx'

function Wheel({ x, y, rubber, metal }) {
  return <g transform={`translate(${x} ${y})`}>
    <circle r="31" cy="1" fill="#19343d" stroke="#182b34" strokeWidth="2.5" />
    <g className="wr-wheel-spin">
      <circle r="29.5" fill={rubber} stroke="#1b2f3b" strokeWidth="2" />
      <circle r="26" fill="none" stroke="#73838a" strokeWidth="1.6" strokeDasharray="7 4" opacity=".66" />
      <circle r="19" fill="#152c37" stroke="#59717d" strokeWidth="2" />
      <circle r="15.5" fill={metal} stroke="#eaf3ec" strokeWidth="1.2" />
      {[0, 60, 120, 180, 240, 300].map(angle => <path key={angle} transform={`rotate(${angle})`}
        d="m-3-13 6 0-1 8h-4Z" fill="#526a75" stroke="#3c5967" strokeWidth=".55" />)}
      <circle r="6.4" fill="#f4aa46" stroke="#a85b38" strokeWidth="1.6" />
      <circle r="2.4" fill="#ffeab8" />
    </g>
    <path d="M-24-11a26.5 26.5 0 0 1 34-14" fill="none" stroke="#c5d6d7" strokeWidth="1.7" strokeLinecap="round" opacity=".29" />
  </g>
}

function KartEffects({ flame }) {
  return <>
    <g className="wr-tire-dust" fill="#f6d3a1">
      <ellipse cx="23" cy="143" rx="13" ry="5" /><ellipse cx="4" cy="147" rx="8" ry="3.5" />
      <ellipse cx="-9" cy="151" rx="4" ry="2" /><ellipse cx="28" cy="152" rx="5" ry="2" />
    </g>
    <g className="wr-nitro-flame">
      <path d="M45 114c-26-25-72-30-109-14 38-2 31 6 8 12-16 4-31 4-42 1 34 27 112 33 143 13Z" fill="var(--wr-boost)" opacity=".22" />
      <path d="M45 117c-21-17-52-20-82-12 18 2 12 6-3 8-13 2-25 2-34 1 26 19 80 22 119 12Z" fill={flame} />
      <path d="M43 119c-17-8-29-8-52-6 10 4 2 7-15 7 26 8 41 8 67 4Z" fill="#fffbee" />
    </g>
    <g className="wr-nitro-trail" fill="var(--wr-boost-light)">
      <path d="M-66 104h17m-27 26h8m-16-15h4m-21 10h8m23-32h7m26 44h5" fill="none" stroke="var(--wr-boost)" strokeWidth="2" strokeLinecap="round" />
      <path d="m-57 92 4 2-4 2-3-2Zm-39 20 5 2-5 3-3-3Zm53 21 3 2-3 2-3-2Z" />
    </g>
  </>
}

export function RaceKart({ avatar }) {
  const id = useId()
  const paint = name => `url(#${id}-${name})`
  return <div className="wr-kart" data-race-kart aria-hidden="true">
    <svg viewBox="0 0 300 176" className="wr-kart-art">
      <defs>
        <linearGradient id={`${id}-coat`} x2=".24" y2="1" x1="0" y1="0">
          <stop stopColor="#fff0a8" /><stop offset=".24" stopColor="#ffcf58" /><stop offset=".64" stopColor="#f99931" /><stop offset="1" stopColor="#dc611d" />
        </linearGradient>
        <linearGradient id={`${id}-side`} x2="0" y2="1" x1="0" y1="0">
          <stop stopColor="#ffdb68" /><stop offset=".34" stopColor="#ffa535" /><stop offset="1" stopColor="#d96327" />
        </linearGradient>
        <linearGradient id={`${id}-seat`} x2="0" y2="1" x1="0" y1="0">
          <stop stopColor="#496477" /><stop offset=".48" stopColor="#293f50" /><stop offset="1" stopColor="#1e2937" />
        </linearGradient>
        <linearGradient id={`${id}-rubber`} x2=".5" y2="1" x1="0" y1="0">
          <stop stopColor="#546472" /><stop offset=".42" stopColor="#303c48" /><stop offset="1" stopColor="#182b34" />
        </linearGradient>
        <linearGradient id={`${id}-metal`} x2="0" y2="1" x1="0" y1="0">
          <stop stopColor="#f2f6e7" /><stop offset=".55" stopColor="#a9bdbe" /><stop offset="1" stopColor="#738d98" />
        </linearGradient>
        <linearGradient id={`${id}-flame`} x1="1" x2="0" y1="0" y2="0">
          <stop stopColor="var(--wr-boost-light)" /><stop offset=".35" stopColor="var(--wr-boost)" /><stop offset="1" stopColor="var(--wr-boost)" stopOpacity="0" />
        </linearGradient>
        <radialGradient id={`${id}-shadow`}><stop stopColor="#152332" stopOpacity=".63" /><stop offset=".72" stopColor="#152332" stopOpacity=".39" /><stop offset="1" stopColor="#152332" stopOpacity="0" /></radialGradient>
      </defs>

      <ellipse className="wr-kart-shadow" cx="150" cy="162" rx="138" ry="13" fill={paint('shadow')} />
      <KartEffects flame={paint('flame')} />

      <g className="wr-kart-body">
        <g stroke="#824925" strokeWidth="2.5" strokeLinejoin="round">
          <path d="M36 104c9-16 17-31 36-36l36-6c17-1 23 11 34 25l29 13 20-12c15-12 50-19 71-10l13 19-9 25L48 129Z" fill={paint('coat')} />
          <path d="M78 103c5-10 12-17 17-25l-3-16c-3-12-4-26 7-31 11-6 21-4 26 6l21 62c-17 15-48 20-68 4Z" fill={paint('seat')} stroke="#314751" />
          <path d="M99 41c6-6 14-6 19-1l13 38-10 6Z" fill="#667988" stroke="none" opacity=".64" />
          <path d="M92 97c12-9 28-12 49-10l30 9c-9 15-42 20-62 16Z" fill="#283847" stroke="#3b4652" />
          <path d="M45 94c7-8 18-15 29-15l9 1-8 13-28 8Z" fill="#ffed9c" stroke="none" />
          <path d="M184 97c12-11 35-18 49-16 13 1 20 5 24 10l-26 9Z" fill="#ffe185" stroke="none" />
        </g>

        <g className="wr-driver">
          <path d="M111 108c1-16 7-24 19-29 16-4 28 2 35 15l5 18Z" fill="#338d85" stroke="#215b61" strokeWidth="2.2" />
          <path d="M126 88c10-4 17-3 24 3m-16 2-8 15" fill="none" stroke="#87d4ad" strokeWidth="2.4" strokeLinecap="round" />
          <svg x="96" y="6" width="93" height="93" viewBox="0 0 120 120"><Animal animal={avatar} /></svg>
          <path d="M152 92q7 0 12 6l15-12 6 6-14 14q-9 7-23-5" fill="#4ba69a" stroke="#245f69" strokeWidth="2" strokeLinejoin="round" />
        </g>

        <g strokeLinecap="round">
          <path d="M202 112 181 84" stroke="#33414d" strokeWidth="7" />
          <ellipse cx="182" cy="84" rx="12" ry="5.8" transform="rotate(-40 182 84)" fill="none" stroke="#24343f" strokeWidth="5" />
          <path d="m176 84 11-7" stroke="#9baaae" strokeWidth="1.5" />
        </g>

        <g strokeLinejoin="round">
          <path d="M31 114c3-11 23-21 44-21 21 0 32 12 44 13l64-1c14-3 23-11 43-17 20-4 44 0 54 10 8 9 7 23-2 33-13 13-42 14-58 17l-98 6-64-9c-20-3-32-14-27-31Z" fill={paint('side')} stroke="#864822" strokeWidth="2.6" />
          <path d="M30 125c22 12 37 15 55 13l116-1c34 0 61-5 82-17l-4 13-31 11-29 5-98 6-63-9c-16-3-23-10-28-21Z" fill="#b44729" opacity=".68" />
          <path d="M46 113c21-13 43-15 62-2l76-1c18-4 27-12 47-15 14-3 26-2 40 3" fill="none" stroke="#fff1ad" strokeWidth="3.1" strokeLinecap="round" opacity=".9" />
          <path d="m102 121 82-3 29-11c-15 11-28 20-41 23l-56 5Z" fill="#ffeb9d" opacity=".88" />
          <path d="m120 135 54-4 19-8-18 13-50 5Z" fill="#f38432" />
          <path d="M22 114h23l-1 12H25c-6 0-8-12-3-12Zm247 10 16-8c8-1 9 9 4 13l-18 9Z" fill={paint('metal')} stroke="#415764" strokeWidth="2" />
          <path d="m269 101 9 3 1 7-11 3-4-6Z" fill="#fff2ba" stroke="#a9582b" strokeWidth="1.6" />
          <path d="M33 108h10l-2 6h-9Z" fill="#f48963" stroke="#974b2e" strokeWidth="1.3" />
          <path d="M142 112q13-4 25 0l3 14q-5 12-22 10l-9-8Z" fill="#fff4d1" stroke="#bd662f" strokeWidth="1.4" />
          <text x="154" y="128" fill="#774322" fontSize="15" fontStyle="italic" fontWeight="1000" textAnchor="middle">07</text>
          <path d="M110 143h17m5 0h7m37-3h11" stroke="#f3a261" strokeWidth="1.8" strokeLinecap="round" />
        </g>
      </g>

      <Wheel x={77} y={137} rubber={paint('rubber')} metal={paint('metal')} />
      <Wheel x={228} y={136} rubber={paint('rubber')} metal={paint('metal')} />
    </svg>
  </div>
}
