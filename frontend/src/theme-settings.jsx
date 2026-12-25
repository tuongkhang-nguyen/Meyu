import React, { useState } from 'react'
import { Icon } from './art.jsx'
import { BrandIdentity } from './brand.jsx'
import { mascotArtworkFor } from './mascot.js'
import { palettes, themeArt, themes } from './themes.js'
import { RoomArt, ThemeMotifs } from './theme-motifs.jsx'

const screens = { waiting: 'Phòng chờ', play: 'Đang chơi', teacher: 'Màn hình cô' }

export function ThemeSettings({ saved, look, identity, logo, blocked, onChange }) {
  const [screen, setScreen] = useState('waiting')
  const suggested = themes[look.theme].palette
  const colors = { ...palettes }
  if (look.palette !== suggested && !colors[look.palette]) colors[look.palette] = 'Màu đang chọn'

  return <div className="theme-settings">
    <div className="theme-choices" role="group" aria-label="Chủ đề giao diện">
      {Object.entries(themes).map(([id, theme]) => <button key={id} type="button" className="theme-choice" disabled={blocked}
        aria-pressed={id === look.theme} onClick={() => { if (id !== look.theme) onChange({ theme: id, palette: theme.palette }) }}>
        <img src={themeArt(id)} alt="" width="320" height="144" />
        <span>{theme.name}{id === saved.theme && <span className="theme-applied" title="Đang sử dụng">
          <Icon name="check" size={17} /><span className="sr-only"> Đang sử dụng</span></span>}</span>
      </button>)}
    </div>
    <div className="theme-settings-grid">
      <fieldset className="theme-options" disabled={blocked}>
        <legend className="sr-only">Màu và chuyển động</legend>
        <h3 id="website-palette-label">Bảng màu</h3>
        <div className="theme-swatches" role="group" aria-labelledby="website-palette-label">
          <PaletteSwatch id={suggested} name="Màu mặc định của chủ đề" selected={look.palette} onChange={onChange} />
          {Object.entries(colors).filter(([id]) => id !== suggested).map(([id, name]) =>
            <PaletteSwatch key={id} id={id} name={name} selected={look.palette} onChange={onChange} />)}
        </div>
        <label className="website-check theme-motion">
          <input type="checkbox" checked={look.reduceMotion} onChange={event => onChange({ reduceMotion: event.target.checked })} />
          Giảm hiệu ứng chuyển động
        </label>
      </fieldset>
      <div className="theme-preview-column">
        <div className="theme-preview-heading"><h3>Xem trước</h3>
          <div className="website-settings-actions" role="group" aria-label="Màn hình xem trước">
            {Object.entries(screens).map(([id, title]) =>
              <button key={id} type="button" className={'button ' + (screen === id ? 'secondary' : 'quiet')}
                aria-pressed={screen === id} onClick={() => setScreen(id)}>{title}</button>)}
          </div>
        </div>
        <ThemePreview look={look} identity={identity} logo={logo} screen={screen} />
      </div>
    </div>
  </div>
}

function PaletteSwatch({ id, name, selected, onChange }) {
  return <button type="button" className="button quiet theme-swatch" aria-pressed={selected === id}
    onClick={() => onChange({ palette: id })}>
    <span className="theme-swatch-sample" data-website-palette={id} aria-hidden="true" />
    {name}
  </button>
}

export function PreviewBrand({ name, logo }) {
  return <div className="brand"><BrandIdentity name={name} logoUrl={logo} /></div>
}

/* A scaled-down room: every size is relative to the frame, so nothing is cut off on short laptops. */
function ThemePreview({ look, identity, logo, screen }) {
  const teacher = screen === 'teacher'
  const mascot = <img className="theme-preview-mascot" loading="lazy" src={mascotArtworkFor(screen === 'waiting' ? 'welcome' : 'happy').src} alt="" />
  return <div className="theme-preview" data-screen={screen} data-website-palette={look.palette} data-room-theme={look.theme}
    data-reduce-motion={look.reduceMotion || undefined}>
    <div className="theme-preview-header">
      <ThemeMotifs theme={look.theme} placement="header" />
      <PreviewBrand name={identity.name} logo={logo} />
      <span className="theme-preview-tag">{teacher ? 'Phòng của cô' : '🐰 Bé An'}</span>
    </div>
    {screen === 'waiting' ? <div className="theme-preview-room">
      <span className="theme-preview-garland" />
      <div className="theme-preview-card"><strong>Chào mừng bé!</strong><span>{identity.welcome}</span>
        <span className="theme-preview-button">Bé sẵn sàng</span></div>
      <RoomArt theme={look.theme} part="left" viewBox="0 0 150 170" className="theme-preview-left" />
      {mascot}
      <RoomArt theme={look.theme} part="right" viewBox="0 0 150 170" className="theme-preview-right" />
    </div> : <div className="theme-preview-lesson">
      <div className="theme-preview-board">
        <RoomArt theme={look.theme} part="corner" viewBox="0 0 72 72" className="theme-preview-corner" />
        <RoomArt theme={look.theme} part="corner" viewBox="0 0 72 72" className="theme-preview-corner" />
        <strong className="theme-preview-word" lang="en">umbrella</strong>
        <div className="theme-preview-options"><span>☂️</span><span>🍎</span><span>🐟</span></div>
        {!teacher && <div className="theme-sample-results"><span className="website-correct">✓ Đúng rồi!</span>
          <span className="website-incorrect">✕ Chưa đúng</span></div>}
      </div>
      {teacher ? <div className="theme-preview-controls"><strong>Câu 1/3</strong><span>Bé đã chọn</span>
        <span className="button primary theme-preview-button">Hiện đáp án</span></div> : mascot}
    </div>}
  </div>
}
