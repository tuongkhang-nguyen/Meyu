import React from 'react'
import { themes } from './themes.js'

const motifs = {
  TET: ['apricot', 'envelope', 'cloud'],
  MID_AUTUMN: ['lantern', 'moon-rabbit', 'moon'],
  HALLOWEEN: ['pumpkin', 'bat', 'candy'],
  CHRISTMAS: ['tree', 'gift', 'snow'],
}

function Motif({ id, size }) {
  return <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" focusable="false">
    <use href={'/art/theme-motifs.svg#' + id} />
  </svg>
}

export function ThemeEmblem({ theme, fallback }) {
  const icons = motifs[theme]
  return icons ? <Motif id={icons[0]} size={32} /> : fallback
}

export function ThemeMotifs({ theme, placement }) {
  const icons = motifs[theme]
  if (!icons) return null
  return <div className={'theme-motifs theme-motifs-' + placement} aria-hidden="true">
    {icons.map(id => <Motif key={id} id={id} size={44} />)}
  </div>
}

export function RoomArt({ theme, part, viewBox, className }) {
  const room = (themes[theme] ?? themes.DEFAULT).room
  return <svg className={className} viewBox={viewBox} aria-hidden="true" focusable="false">
    <use href={'/art/theme-rooms.svg#' + room + '-' + part} />
  </svg>
}

export function ThemeWaitingRoom({ theme }) {
  return <div className="theme-room" aria-hidden="true">
    <span className="theme-room-garland" />
    <RoomArt theme={theme} part="wall" viewBox="0 0 160 150" className="theme-room-wall" />
    <RoomArt theme={theme} part="left" viewBox="0 0 150 170" className="theme-room-left" />
    <RoomArt theme={theme} part="right" viewBox="0 0 150 170" className="theme-room-right" />
  </div>
}

/* Two ornaments sit on the upper corners of the board frame, outside the question area. */
export function ThemeBoardCorners({ theme }) {
  return <div className="theme-board-corners" aria-hidden="true">
    <RoomArt theme={theme} part="corner" viewBox="0 0 72 72" />
    <RoomArt theme={theme} part="corner" viewBox="0 0 72 72" />
  </div>
}
