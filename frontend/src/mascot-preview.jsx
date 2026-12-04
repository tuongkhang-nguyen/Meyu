import React, { useState } from 'react'
import { mascotExpressionFor, mascotExpressions, mascotMessages } from './mascot.js'
import { QuestMascot } from './mascot.jsx'

const animations = [
  ['none', 'Tĩnh'], ['fade', 'Hiện dần'], ['pop', 'Phóng nhẹ'], ['bounce', 'Nhún nhẹ'],
  ['celebrate', 'Nhún ăn mừng'], ['sway', 'Đung đưa'], ['sparkle', 'Lấp lánh'],
]

export function MascotSettingsPreview({ palette, reduceMotion }) {
  const [open, setOpen] = useState(false)
  return <details className="panel mascot-settings" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Xem trước mascot</summary>
    {open && <MascotPreview palette={palette} reduceMotion={reduceMotion} />}
  </details>
}

function MascotPreview({ palette, reduceMotion }) {
  const [expression, setExpression] = useState('default')
  const [animation, setAnimation] = useState('auto')
  const [animationKey, setAnimationKey] = useState(0)
  const [speechBubble, setSpeechBubble] = useState(true)
  const pose = mascotExpressionFor(expression)
  const message = mascotMessages[pose.messageGroup ?? 'WELCOME'][0]
  const motion = animation === 'auto' ? pose.animation : animation

  return <div className="mascot-preview">
    <div className="mascot-preview-stage" data-website-palette={palette} data-reduce-motion={reduceMotion || undefined}>
      <QuestMascot expression={expression} animation={motion} animationKey={animationKey}
        align="center" message={message} speechBubble={speechBubble} />
    </div>
    <div className="mascot-preview-controls">
      <label>Biểu cảm mascot
        <select value={expression} onChange={event => {
          setExpression(event.target.value)
          setAnimationKey(key => key + 1)
        }}>
          <option value="default">{mascotExpressions.default.label}</option>
          {Object.entries(mascotExpressions).filter(([key, entry]) => key !== 'default' && entry.label)
            .map(([key, entry]) => <option key={key} value={key}>{entry.label}</option>)}
        </select>
      </label>
      <small>{pose.fallback && `Dùng ảnh gần nhất · ${mascotExpressionFor(pose.fallback).label}`}</small>
      <label>Hiệu ứng mascot
        <select value={animation} onChange={event => setAnimation(event.target.value)}>
          <option value="auto">Theo biểu cảm</option>
          {animations.map(([id, title]) => <option key={id} value={id}>{title}</option>)}
        </select>
      </label>
      <label className="mascot-preview-message"><input type="checkbox" checked={speechBubble}
        onChange={event => setSpeechBubble(event.target.checked)} /> Hiện lời thoại</label>
      <button type="button" className="button secondary" disabled={!motion || motion === 'none' || reduceMotion}
        onClick={() => setAnimationKey(key => key + 1)}>Thử lại hiệu ứng</button>
    </div>
  </div>
}
