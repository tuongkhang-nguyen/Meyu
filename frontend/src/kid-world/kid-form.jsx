import React, { useState } from 'react'
import { Icon } from '../art.jsx'
import { genders, suits, tabs } from './catalog.js'
import { Sprite } from './sprite.jsx'

const maxName = 20
export const maxNote = 40
const shirts = [['#7cc3a2', 'Xanh lá'], ['#5b8ed6', 'Xanh dương'], ['#f2a7bd', 'Hồng'], ['#f7c65b', 'Vàng'], ['#b79bec', 'Tím']]
const faceGroups = tabs[0].groups
const hairs = faceGroups.find(group => group.id === 'hair').items.filter(item => item.slot === 'hair')
const skins = faceGroups.find(group => group.id === 'skin').items
// Lúc tạo bé chỉ cần màu tóc tự nhiên, các màu vui để bé đổi bằng sao.
const hairColors = ['#3a2a2a', '#5c3a2e', '#8a5636', '#e3ad4f', '#f1d9a0', '#d0603a'].map(value => faceGroups.find(group => group.id === 'hair').items.find(item => item.slot === 'hairColor' && item.value === value))

const capitalize = text => text[0].toUpperCase() + text.slice(1)

function Choices({ legend, name, value, onChange, wide, children }) {
  return <fieldset><legend>{legend}</legend><div className="kid-form-choices" data-wide={wide || undefined}>
    {children.map(({ key, label, art, color }) => <label key={key} title={label} style={color ? { '--choice': color } : undefined}>
      <input type="radio" name={name} value={key} aria-label={label} checked={value === key} onChange={() => onChange(key)} />{art}{wide && <span>{label}</span>}
    </label>)}
  </div></fieldset>
}

// Bé tạo từ trước khi có mục giới tính: cô chọn một lần, sau đó chỉ hiện kiểu hợp với bé.
export function GenderAsk({ kid, onPick }) {
  return <section className="panel ui-panel kid-gender" aria-label={'Giới tính của ' + kid.name}>
    <p><strong>{kid.name} là bé gái hay bé trai?</strong> Cô chọn để chỉ hiện các kiểu ngoại hình hợp với bé.</p>
    {genders.map(item => <button key={item.value} type="button" className="button secondary" onClick={() => onPick(item.value)}>{item.label}</button>)}
  </section>
}

export function KidForm({ onCreate, onCancel, busy }) {
  const [name, setName] = useState('')
  const [note, setNote] = useState('')
  const [look, setLook] = useState({ hair: hairs[0].value, hairColor: hairColors[0].value, skin: skins[1].value, topColor: shirts[0][0] })
  const [gender, setGender] = useState('')
  const [chosen, setChosen] = useState({})
  const change = key => value => {
    setChosen(old => ({ ...old, [key]: value }))
    setLook(old => ({ ...old, [key]: value }))
  }
  // Đổi giới tính thì đổi kiểu gợi ý, nhưng giữ những gì cô đã tự chọn nếu còn hợp.
  function pickGender(value) {
    const kept = Object.fromEntries(Object.entries(chosen).filter(([slot, style]) => suits(value, { slot, value: style })))
    setGender(value)
    setLook(old => ({ ...old, ...genders.find(item => item.value === value).look, ...kept }))
  }
  return <form className="panel ui-panel kid-form" data-plain={!gender || undefined} aria-label="Tạo bé mới" onSubmit={event => {
    event.preventDefault()
    if (!busy && name.trim() && gender) onCreate({ name: name.trim(), note: note.trim(), gender, look })
  }}>
    {gender && <div className="kid-form-look"><Sprite kind="hero" look={look} /></div>}
    <div className="kid-form-fields">
      <div className="kid-form-names">
        <label className="ui-field">Tên gọi của bé<input autoFocus required maxLength={maxName} value={name} onChange={event => setName(event.target.value)} autoComplete="off" /></label>
        <label className="ui-field">Ghi chú của cô (không bắt buộc)<input maxLength={maxNote} value={note} onChange={event => setNote(event.target.value)} placeholder="Ví dụ: lớp thứ 7" autoComplete="off" /></label>
      </div>
      <Choices legend="Giới tính" name="gender" value={gender} onChange={pickGender} wide>
        {genders.map(item => ({ key: item.value, label: item.label, art: <span className="kid-form-face"><Sprite kind="hero" only="bust" look={{ ...item.look, skin: look.skin }} /></span> }))}</Choices>
      {!gender ? <p className="kid-form-hint">Cô chọn bé gái hoặc bé trai để xem các kiểu ngoại hình nhé.</p> : <><Choices legend="Kiểu tóc" name="hair" value={look.hair} onChange={change('hair')}>
        {hairs.filter(item => suits(gender, item)).map(item => ({ key: item.value, label: capitalize(item.vi), art: <Sprite kind="hero" only="hair" look={{ ...look, hair: item.value }} /> }))}</Choices>
      <Choices legend="Màu tóc" name="hairColor" value={look.hairColor} onChange={change('hairColor')}>
        {hairColors.map(item => ({ key: item.value, label: capitalize(item.vi), color: item.value }))}</Choices>
      <Choices legend="Màu da" name="skin" value={look.skin} onChange={change('skin')}>
        {skins.map(item => ({ key: item.value, label: capitalize(item.vi), color: item.value }))}</Choices>
      <Choices legend="Màu áo" name="shirt" value={look.topColor} onChange={change('topColor')}>
        {shirts.map(([value, label]) => ({ key: value, label, color: value }))}</Choices></>}
      <div className="kid-form-actions"><button className="button primary" disabled={busy || !name.trim() || !gender}><Icon name="check" /> Tạo bé</button>
        <button type="button" className="button quiet" onClick={onCancel}>Hủy</button></div>
    </div>
  </form>
}
