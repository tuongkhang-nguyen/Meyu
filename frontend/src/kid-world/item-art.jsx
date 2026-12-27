import React from 'react'
import { thingRatio } from './catalog.js'
import { plainLook } from './drawings.js'
import { dressed } from './kid-state.js'
import { Sprite } from './sprite.jsx'

export const lookParts = { hairColor: 'hair', eyeColor: 'eyes', mark: 'face', skin: 'face', topDye: 'top', bottomDye: 'bottom', shoeDye: 'shoes' }
export const percent = value => value + '%'
export const wearing = item => Object.hasOwn(plainLook, item.slot)

// Hình nhỏ của một món trên thẻ, trên nút nhóm và ở ô mong muốn.
export function artOf(item, kid, den = 'cat') {
  if (wearing(item)) return { kind: 'hero', only: lookParts[item.slot] ?? item.slot, ratio: 1,
    look: dressed(kid.look, item.slot, item.value) }
  if (item.slot === 'pet') return { kind: 'pet', item: item.value, acc: kid.petAcc[item.value] ?? '', ratio: .8 }
  if (item.act) return { kind: 'thing', item: item.art, ratio: thingRatio(item.art) }
  if (item.slot === 'acc') return { kind: 'pet', item: den, acc: item.value, ratio: .8 }
  const id = item.opens ? item.art : item.slot === 'wall' ? 'painting' : item.care || item.id
  return { kind: 'thing', item: id, ratio: item.care ? .85 : thingRatio(id) }
}

export function Art({ art, height, most = 118 }) {
  const { ratio, ...picture } = art
  return <span className="kw-art" style={{ width: Math.round(Math.min(height * ratio, most)) }}><Sprite {...picture} /></span>
}

export function Meter({ value, className = '' }) {
  return <span className={'kw-meter ' + className}><span style={{ width: percent(Math.min(100, value * 100)) }} /></span>
}
