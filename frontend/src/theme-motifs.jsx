import React from 'react'
import { Icon, Star } from './art.jsx'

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
  if (!icons && placement !== 'waiting') return null
  return <div className={'theme-motifs theme-motifs-' + placement} aria-hidden="true">
    {icons ? icons.map(id => <Motif key={id} id={id} size={44} />) : <><Icon name="book" /><Icon name="edit" /><Star /></>}
  </div>
}
