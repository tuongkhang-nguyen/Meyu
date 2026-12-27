import React from 'react'
import { kidLook } from '../kid-avatar.js'
import { findItem } from './catalog.js'
import { Art, artOf, Meter } from './item-art.jsx'
import './wish-goal.css'

// Món bé đang ghim, hiện ở phòng chờ và cuối mỗi trò. Trong lúc chơi thì không hiện để bé tập trung vào câu hỏi.
export function WishGoal({ savings: { wallet, wish }, avatar }) {
  const item = wish && findItem(wish)
  if (!item) return null
  const left = Math.max(0, item.price - wallet)
  return <div className="wish-goal" data-ready={!left || undefined}>
    <Art art={artOf(item, { look: kidLook(avatar), petAcc: {} })} height={64} most={76} />
    <p><b lang="en">{item.en}</b><span>{left ? 'Còn ' + left + ' sao nữa' : 'Con đủ sao rồi!'}</span><Meter value={wallet / item.price} className="wish-meter" /></p>
  </div>
}
