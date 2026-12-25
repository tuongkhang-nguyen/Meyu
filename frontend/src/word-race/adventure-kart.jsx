import React, { useId } from 'react'
import { Animal } from '../art.jsx'

function Wheel({ x, flip, tire, alloy }) {
  return <g transform={'translate(' + x + ' 0) scale(' + (flip ? -1 : 1) + ' 1)'}>
    <path d="M-26 103q1-16 13-20l16-2q24 0 27 20l-1 37q-1 15-13 17l-24 1q-17-1-18-17Z"
      fill={tire} stroke="#182e40" strokeWidth="3" />
    <path d="M-4 84q8-4 18 0l-1 61q-2 10-13 10l-8-3Z" fill="#354958" />
    <ellipse cx="-13" cy="120" rx="12" ry="26" fill={alloy} stroke="#233b4b" strokeWidth="2.5" />
    <ellipse cx="-14" cy="120" rx="8.5" ry="20" fill="#356675" stroke="#afd4d4" strokeWidth="1.5" />
    <path d="M-14 104v32m-6-16h13m-12-9 10 18m-10 0 10-18" stroke="#9ebec0" strokeWidth="1.5" />
    <ellipse cx="-14" cy="120" rx="4" ry="7" fill="#ffc784" stroke="#664e4d" strokeWidth="1.3" />
    <path className="adventure-treads" d="M1 91v55m7-56v58m7-54v50m7-41v30"
      fill="none" stroke="#91acb1" strokeOpacity=".57" strokeWidth="2.3" strokeDasharray="5 7" />
  </g>
}

// On the road the camera follows the kart, so the child sees its back and the driver looking round.
function RearKart({ avatar, id }) {
  const paint = key => 'url(#' + id + '-' + key + ')'
  const gradient = key => id + '-' + key
  return <svg className="adventure-kart-body" viewBox="0 0 280 176">
    <defs>
      <radialGradient id={gradient('shadow')}><stop stopColor="#1d2140" stopOpacity=".7" /><stop offset="1" stopColor="#1d2140" stopOpacity="0" /></radialGradient>
      <linearGradient id={gradient('tire')} x2="1"><stop stopColor="#23283f" /><stop offset=".42" stopColor="#59617f" /><stop offset="1" stopColor="#1c2035" /></linearGradient>
      <linearGradient id={gradient('red')} x2="0" y2="1"><stop stopColor="#ff8f73" /><stop offset=".4" stopColor="#f4493f" /><stop offset="1" stopColor="#bd2440" /></linearGradient>
      <linearGradient id={gradient('gold')} x2="0" y2="1"><stop stopColor="#fff3a0" /><stop offset=".45" stopColor="#ffc93c" /><stop offset="1" stopColor="#ee9320" /></linearGradient>
      <linearGradient id={gradient('seat')} x2="0" y2="1"><stop stopColor="#5a6699" /><stop offset="1" stopColor="#2c3359" /></linearGradient>
      <linearGradient id={gradient('steel')} x2="0" y2="1"><stop stopColor="#ffffff" /><stop offset=".5" stopColor="#b9c3da" /><stop offset="1" stopColor="#6c7797" /></linearGradient>
      <radialGradient id={gradient('lamp')} cy=".35"><stop stopColor="#fff0c4" /><stop offset=".5" stopColor="#ff7b6b" /><stop offset="1" stopColor="#d5284a" /></radialGradient>
    </defs>
    <ellipse cx="140" cy="158" rx="136" ry="16" fill={paint('shadow')} />
    <g className="adventure-kart-bank"><g className="adventure-kart-sprung" strokeLinejoin="round" strokeLinecap="round">
      <g className="adventure-kart-front" fill={paint('tire')} stroke="#171a2e" strokeWidth="3">
        <rect x="42" y="66" width="28" height="40" rx="9" /><rect x="210" y="66" width="28" height="40" rx="9" />
      </g>
      <path d="M62 112 78 78q10-14 62-14t62 14l16 34Z" fill={paint('red')} stroke="#7d1b36" strokeWidth="3.5" />
      <g className="adventure-kart-driver">
        <path d="M106 96q-1-29 34-29t34 29Z" fill="#3f7ff0" stroke="#254a9c" strokeWidth="3" />
        <svg x="96" y="-8" width="88" height="88" overflow="visible"><Animal animal={avatar} /></svg>
      </g>
      <path d="M100 116V94q0-15 15-15h50q15 0 15 15v22Z" fill={paint('seat')} stroke="#1f2545" strokeWidth="3.5" />
      <path d="M113 90h54M113 99h54" stroke="#8b98cf" strokeWidth="3" />
      {[[10, 60], [212, 262]].map(([left]) => <g key={left} transform={'translate(' + left + ' 0)'}>
        <rect x="0" y="86" width="56" height="74" rx="15" fill={paint('tire')} stroke="#171a2e" strokeWidth="3.5" />
        <path className="adventure-treads" d="M12 92v62M28 90v66M44 92v62" fill="none" stroke="#99a3c4" strokeOpacity=".75" strokeWidth="5" strokeDasharray="5 5" />
        <path d="M5 98v46" stroke="#ffffff" strokeOpacity=".22" strokeWidth="4" />
      </g>)}
      <path d="M62 118q0-12 13-13h130q13 1 13 13l-6 27q-3 10-14 10H82q-11 0-14-10Z" fill={paint('red')} stroke="#7d1b36" strokeWidth="3.5" />
      <path d="M125 106h30l5 48h-40Z" fill={paint('gold')} />
      <path d="M72 114q3-4 9-4h36m46 0h36q6 0 9 4" fill="none" stroke="#ffd0bd" strokeWidth="3.5" />
      <g className="adventure-kart-lamps" fill={paint('lamp')} stroke="#7d1b36" strokeWidth="3">
        <circle cx="86" cy="127" r="10.5" /><circle cx="194" cy="127" r="10.5" />
      </g>
      <path d="M82 123q3-4 7-3m101 3q3-4 7-3" fill="none" stroke="#fff" strokeWidth="2.6" />
      <circle cx="140" cy="128" r="15" fill="#fff" stroke="#7d1b36" strokeWidth="3" />
      <path d="m140 117.5 3.2 6.7 7.3.9-5.4 5 1.4 7.3-6.5-3.600-6.5 3.600 1.4-7.3-5.4-5 7.3-.9Z" fill="#ffb629" />
      <path d="M70 146q70 13 140 0l-4 11q-66 13-132 0Z" fill={paint('gold')} stroke="#9c5a16" strokeWidth="3" />
      <g fill={paint('steel')} stroke="#3c4566" strokeWidth="3">
        <circle cx="106" cy="153" r="9" /><circle cx="174" cy="153" r="9" />
      </g>
      <circle cx="106" cy="153" r="4.5" fill="#22263c" /><circle cx="174" cy="153" r="4.5" fill="#22263c" />
      <path d="M92 108 86 88m102 20 6-20" stroke="#2c3359" strokeWidth="7" />
      <path d="M50 76q2-4 8-4h164q6 0 8 4l5 15q1 6-6 6H51q-7 0-6-6Z" fill={paint('gold')} stroke="#9c5a16" strokeWidth="3.5" />
      <path d="M59 78h162" stroke="#fffbe0" strokeWidth="3.5" />
      <path d="M42 68q0-5 5-5h7q5 0 5 5v30q0 5-5 5h-7q-5 0-5-5Zm179 0q0-5 5-5h7q5 0 5 5v30q0 5-5 5h-7q-5 0-5-5Z" fill={paint('red')} stroke="#7d1b36" strokeWidth="3" />
    </g></g>
  </svg>
}

export function AdventureKart({ avatar, rear = false, as: Wrapper = 'div' }) {
  const id = useId()
  if (rear) return <Wrapper className="adventure-kart" aria-hidden="true"><RearKart {...{ avatar, id }} /></Wrapper>
  const paint = key => 'url(#' + id + '-' + key + ')'
  const gradient = key => id + '-' + key
  return <Wrapper className="adventure-kart" aria-hidden="true">
    <svg className="adventure-kart-body" viewBox="0 0 280 176">
      <defs>
        <radialGradient id={gradient('shadow')}><stop stopColor="#172d37" stopOpacity=".73" /><stop offset="1" stopColor="#213338" stopOpacity="0" /></radialGradient>
        <linearGradient id={gradient('tire')} x2=".25" y2="1"><stop stopColor="#637587" /><stop offset=".34" stopColor="#364754" /><stop offset="1" stopColor="#192a38" /></linearGradient>
        <linearGradient id={gradient('alloy')} x2=".24" y2="1"><stop stopColor="#eeffff" /><stop offset=".37" stopColor="#aacbd1" /><stop offset=".69" stopColor="#668998" /><stop offset="1" stopColor="#3b5d74" /></linearGradient>
        <linearGradient id={gradient('aqua')} x1=".15" x2=".68" y2="1"><stop stopColor="#ffc2ab" /><stop offset=".26" stopColor="#ff7a63" /><stop offset=".61" stopColor="#f0443e" /><stop offset="1" stopColor="#b32340" /></linearGradient>
        <linearGradient id={gradient('blue')} x2=".44" y2="1"><stop stopColor="#ff9d85" /><stop offset=".35" stopColor="#e8463f" /><stop offset=".72" stopColor="#bd2a42" /><stop offset="1" stopColor="#7d1b36" /></linearGradient>
        <linearGradient id={gradient('coral')} x2=".25" y2="1"><stop stopColor="#fff3a0" /><stop offset=".36" stopColor="#ffd453" /><stop offset=".72" stopColor="#f9ae2b" /><stop offset="1" stopColor="#d97a1c" /></linearGradient>
        <linearGradient id={gradient('seat')} x2=".38" y2="1"><stop stopColor="#567687" /><stop offset=".46" stopColor="#2a586b" /><stop offset="1" stopColor="#203746" /></linearGradient>
        <linearGradient id={gradient('suit')} x2=".4" y2="1"><stop stopColor="#acb5f1" /><stop offset=".36" stopColor="#767dbf" /><stop offset="1" stopColor="#495786" /></linearGradient>
        <linearGradient id={gradient('lamp')} x2=".2" y2="1"><stop stopColor="#ffffff" /><stop offset=".53" stopColor="#fff2b0" /><stop offset="1" stopColor="#ffcb52" /></linearGradient>
      </defs>
      <ellipse cx="140" cy="155" rx="131" ry="15" fill={paint('shadow')} />
      <ellipse cx="36" cy="151" rx="25" ry="6" fill="#193938" opacity=".30" />
      <ellipse cx="244" cy="151" rx="25" ry="6" fill="#193938" opacity=".30" />
      <g className="adventure-kart-bank">
        <g className="adventure-kart-sprung">
          <path className="adventure-kart-front" d="M51 73q0-11 10-15l16 1 5 36-27 4Zm178 0q0-11-10-15l-16 1-5 36 27 4Z"
            fill={paint('tire')} stroke="#243d4b" strokeWidth="2.7" />
          <path d="M45 121h190v15H45z" fill={paint('alloy')} stroke="#305366" strokeWidth="3" />
          <Wheel x="33" tire={paint('tire')} alloy={paint('alloy')} />
          <Wheel x="247" flip tire={paint('tire')} alloy={paint('alloy')} />
          <path d="M59 104 72 78q11-17 40-21l28-4 28 4q29 4 40 21l13 26-13 27H72Z" fill={paint('blue')} stroke="#7d1b36" strokeWidth="3" />
          <path d="M78 80q15-15 62-16 46 1 62 16l-17 42H95Z" fill={paint('seat')} stroke="#203c4e" strokeWidth="3" />
          <path d="M78 81q18-15 49-15m75 15q-18-15-49-15" fill="none" stroke="#ffc9ba" strokeWidth="3" strokeLinecap="round" />

          <g className="adventure-kart-driver">
            <ellipse cx="140" cy="71" rx="30" ry="10" fill="none" stroke="#192f42" strokeWidth="5" />
            <path d="M114 69q11-7 26-7t26 7m-27 0 1 8" fill="none" stroke="#a3baca" strokeWidth="2" strokeLinecap="round" />
            <path d="M116 78l-13-12q-4-4 0-9 8-5 14 5l12 9m35 7 13-12q4-4 0-9-8-5-14 5l-12 9"
              fill={paint('suit')} stroke="#4a5575" strokeWidth="2.6" />
            <path d="M104 61q-3-10 4-11 7 2 9 11l-6 4Zm72 0q3-10-4-11-7 2-9 11l6 4Z"
              fill="#fff1d4" stroke="#738096" strokeWidth="2" />
            <path d="M111 91q-2-24 14-28l15-4 15 4q16 4 14 28l-10 13h-38Z"
              fill={paint('suit')} stroke="#495783" strokeWidth="2.5" />
            <path d="M121 74q19 15 38 0m-34 7q15 7 30 0" stroke="#c9d9ff" strokeWidth="2.6" fill="none" strokeLinecap="round" />
            <svg x="103" y="4" width="74" height="74" overflow="visible"><Animal animal={avatar} /></svg>
          </g>

          <path d="M103 113 99 91q17-13 41-12 24-1 41 12l-4 22Z" fill={paint('seat')} stroke="#274154" strokeWidth="3" />
          <path d="M110 94q29-13 60 0m-50 2-3 11m43-11 3 11" fill="none" stroke="#739bac" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M54 109q6-16 23-20 13-3 27 10 34 12 72 0 14-13 27-10 17 4 23 20l-3 26q-20 18-83 20-63-2-83-20Z"
            fill={paint('aqua')} stroke="#7d1b36" strokeWidth="3.4" />
          <path d="M58 115q15-13 36-11m92 0q21-2 36 11m-118-8q35 9 72 0" fill="none" stroke="#ffd9cc" strokeWidth="3" strokeLinecap="round" opacity=".8" />
          <path d="M57 131q83 30 166 0l-5 12q-30 16-78 17-48-1-78-17Z" fill={paint('coral')} stroke="#9c5a16" strokeWidth="2.7" />
          <path d="M69 139q71 21 142 0" fill="none" stroke="#fff0bb" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M69 113q7-5 22-2l8 7-5 8q-14-1-26-6zm142 0q-7-5-22-2l-8 7 5 8q14-1 26-6z"
            fill={paint('lamp')} stroke="#8d4f58" strokeWidth="2.4" className="adventure-kart-lamps" />
          <path d="m74 114 16 2m100 0 16-2" stroke="#fff2cc" strokeWidth="2.8" fill="none" strokeLinecap="round" />
          <path d="M113 112q27 8 54 0l5 18q-32 15-64 0Z" fill={paint('alloy')} stroke="#33586a" strokeWidth="2.5" />
          <path d="M117 119q23 7 46 0l2 8q-25 10-50 0zm-5 11q28 12 56 0" stroke="#385b70" fill="none" strokeWidth="2.1" />
          <g stroke="#345264" strokeWidth="2.1" fill={paint('alloy')}>
            <path d="m76 144 18 3-1 11-17 1Zm128 0-18 3 1 11 17 1Z" />
            <ellipse cx="84" cy="156" rx="9.6" ry="4.7" /><ellipse cx="196" cy="156" rx="9.6" ry="4.7" />
          </g>
          <path d="M79 156h10m102 0h10" stroke="#263e52" strokeWidth="3" strokeLinecap="round" />
        </g>
      </g>
    </svg>
  </Wrapper>
}
