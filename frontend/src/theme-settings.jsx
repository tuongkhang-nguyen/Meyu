import React, { useState } from 'react'
import { Animal, Icon } from './art.jsx'
import { BrandIdentity } from './brand.jsx'
import { palettes, themeArt, themes } from './themes.js'
import { ThemeMotifs } from './theme-motifs.jsx'

export function ThemeSettings({ saved, look, identity, logo, blocked, onChange }) {
  const [audience, setAudience] = useState('child')
  const [previewOpen, setPreviewOpen] = useState(true)
  const suggested = themes[look.theme].palette
  const colors = { ...palettes }
  if (look.palette !== suggested && !colors[look.palette]) colors[look.palette] = 'Màu đang chọn'

  return <section className="website-section theme-settings" aria-labelledby="website-theme">
    <h2 id="website-theme" className="sr-only">Chủ đề và bản xem trước</h2>
    <div className="theme-settings-grid">
      <fieldset className="theme-options" disabled={blocked}>
        <legend className="sr-only">Chọn giao diện</legend>
        <h3>Chủ đề giao diện</h3>
        <div className="theme-choices" role="group" aria-label="Chủ đề giao diện">
          {Object.entries(themes).map(([id, theme]) => <button key={id} type="button" className="theme-choice"
            aria-pressed={id === look.theme} onClick={() => { if (id !== look.theme) onChange({ theme: id, palette: theme.palette }) }}>
            <img src={themeArt(id)} alt="" width="320" height="144" />
            <span>{theme.name}{id === saved.theme && <span className="theme-applied" title="Đang sử dụng">
              <Icon name="check" size={17} /><span className="sr-only"> Đang sử dụng</span></span>}</span>
          </button>)}
        </div>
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
        <div className="theme-preview-heading"><h3>Xem trước giao diện</h3>
          <button type="button" className="button quiet" aria-expanded={previewOpen} aria-controls="website-theme-preview"
            onClick={() => setPreviewOpen(open => !open)}>{previewOpen ? 'Thu gọn' : 'Mở xem trước'}</button>
        </div>
        <div id="website-theme-preview" hidden={!previewOpen}>
        <div className="website-settings-actions theme-preview-switch" role="group" aria-label="Màn hình xem trước">
          {[['teacher', 'Màn hình cô'], ['child', 'Màn hình bé']].map(([id, title]) =>
            <button key={id} type="button" className={'button ' + (audience === id ? 'secondary' : 'quiet')}
              aria-pressed={audience === id} onClick={() => setAudience(id)}>{title}</button>)}
        </div>
        <ThemePreview look={look} identity={identity} logo={logo} audience={audience} />
        </div>
      </div>
    </div>
  </section>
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

function ThemePreview({ look, identity, logo, audience }) {
  const child = audience === 'child'
  return <div className="theme-preview" data-website-palette={look.palette} data-room-theme={look.theme}
    data-reduce-motion={look.reduceMotion || undefined}>
    <div className="theme-preview-welcome">
      <PreviewBrand name={identity.name} logo={logo} />
      <p>{identity.welcome}</p>
    </div>
    <div className="theme-preview-play">
      <ThemeMotifs theme={look.theme} placement="header" />
      <Animal animal="rabbit" className="theme-preview-mascot" />
      {child ? <>
        <div className="animal-button theme-preview-option"><span aria-hidden="true">☂️</span> <span lang="en">umbrella</span></div>
        <div className="theme-sample-results"><span className="website-correct">✓ Đúng rồi!</span><span className="website-incorrect">✕ Chưa đúng</span></div>
      </> : <>
        <div className="panel theme-preview-option"><strong>Vòng 1/3</strong><br />1/2 bé đã chọn</div>
        <span className="button primary">Hiện đáp án</span>
      </>}
      {child && <span className="button primary">Nghe lại</span>}
    </div>
  </div>
}
