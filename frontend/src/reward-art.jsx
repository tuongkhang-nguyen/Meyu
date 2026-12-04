import React from 'react'

const star = 'M24 3.5 30.4 16.4 44.6 18.5 34.3 28.6 36.8 42.7 24 36 11.2 42.7 13.7 28.6 3.4 18.5 17.6 16.4Z'

export function RewardMedal({ kind = 'star', className = '' }) {
  return <svg viewBox="0 0 48 48" aria-hidden="true" className={'reward-medal ' + className}>
    {kind === 'trophy' ? <>
      <path className="medal-shadow" d="M10 9H3v7c0 8 5 11 13 11l5 4v8h-8v5h22v-5h-8v-8l5-4c8 0 13-3 13-11V9h-7v6h2v2c0 3-2 5-6 5H14c-4 0-6-2-6-5v-2h2Z" />
      <path className="medal-fill" d="M11 5h26v13c0 9-5 15-13 15s-13-6-13-15Z" />
      <path className="medal-light" d="M15 9h16l-12 4v8c-3-2-4-6-4-12Z" />
    </> : <>
      <path className="medal-shadow" d={star} transform="translate(0 2)" />
      <path className="medal-fill" d={star} />
      <path className="medal-light" d="M24 8 20 19 8 21l10 2 1 6 3-9 10-2-5-3Z" />
      <path className="medal-glint" d="M33 6v8m-4-4h8" />
    </>}
  </svg>
}

export function counterPoint(node) {
  const box = node?.getBoundingClientRect()
  if (!box?.width || !box.height) return null
  const x = box.left + box.width / 2
  const y = box.top + box.height / 2
  return x > 0 && x < window.innerWidth && y > 0 && y < window.innerHeight ? { x, y } : null
}
