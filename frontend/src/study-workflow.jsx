import React from 'react'
import { Icon } from './art.jsx'

export function StudyProgress({ stage }) {
  const labels = ['Chọn nguồn', 'Chọn nội dung', 'Chọn trò', 'Mở phòng']
  return <ol className="study-progress" aria-label="Tiến trình chuẩn bị buổi học">
    {labels.map((label, index) => <li key={label} aria-current={index === stage ? 'step' : undefined}
      data-complete={index < stage || undefined}>
      <span className="study-progress-number" aria-hidden="true">{index < stage ? <Icon name="check" size={15} /> : index + 1}</span>
      <span>{label}</span>
    </li>)}
  </ol>
}
