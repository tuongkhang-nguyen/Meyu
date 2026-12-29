import { base } from './base.js'
import React, { useEffect, useId, useRef, useState } from 'react'
import './pupil-picker.css'
import { Animal, Icon } from './art.jsx'
import { pupilAvatar } from './kid-avatar.js'
import { findPupils, manyPupils } from './pupil-search.js'
import { actionErrorMessage, fetchJson } from './room.js'

export const worldPath = id => base + '/lessons?view=world' + (id ? '&kid=' + id : '')
const isPupil = data => typeof data?.id === 'string' && Boolean(data.state)
const isList = data => Array.isArray(data) && data.every(isPupil)
const genders = [['girl', 'Bé gái'], ['boy', 'Bé trai']]
const plain = text => text.normalize('NFC').trim().toLowerCase()

// Tạo nhanh một bé ngay trong biểu mẫu mở phòng. Khung này nằm trong một form khác nên không dùng thẻ form.
function QuickPupil({ pupils, initialName, onAdd, onClose }) {
  const [name, setName] = useState(initialName)
  const [note, setNote] = useState('')
  const [gender, setGender] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const field = useId()
  const twin = pupils.find(pupil => plain(pupil.name) === plain(name))
  const ready = name.trim() && gender && !busy
  async function create() {
    if (!ready) return
    setBusy(true)
    setError('')
    try {
      const { newPupil } = await import('./kid-world/new-pupil.js')
      const body = newPupil({ name: name.trim(), note: twin ? note.trim() : '', gender })
      onAdd(await fetchJson(base + '/api/pupils', body, undefined, undefined, { expected: isPupil }))
    } catch (failure) {
      setError(actionErrorMessage(failure))
      setBusy(false)
    }
  }
  return <div className="pupil-new" role="group" aria-label="Tạo bé mới" onKeyDown={event => {
    if (event.key === 'Enter' && event.target.type !== 'button') { event.preventDefault(); create() }
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onClose() }
  }}>
    <label className="pupil-new-name">Tên gọi của bé
      <input type="text" autoFocus maxLength={20} autoComplete="off" value={name} disabled={busy} onChange={event => setName(event.target.value)} /></label>
    {twin && <label className="pupil-new-name">Đã có một bé tên {twin.name}. Ghi chú để phân biệt
      <input type="text" maxLength={40} autoComplete="off" placeholder="Ví dụ: lớp thứ 7" value={note} disabled={busy} onChange={event => setNote(event.target.value)} /></label>}
    <div className="pupil-new-gender" role="radiogroup" aria-label="Giới tính">{genders.map(([value, label]) => <label key={value}>
      <input type="radio" name={field} checked={gender === value} disabled={busy} onChange={() => setGender(value)} />{label}</label>)}</div>
    <div className="pupil-new-actions">
      <button type="button" className="button primary" disabled={!ready} onClick={create}><Icon name="check" size={18} /> {busy ? 'Đang tạo…' : 'Tạo bé'}</button>
      <button type="button" className="button quiet" disabled={busy} onClick={onClose}>Hủy</button>
    </div>
    {error && <p role="alert">{error}</p>}
  </div>
}

// Cô chọn bé trước khi mở phòng. trial: cô chọn "Bé học thử" thì bé tự nhập tên và sao không được giữ lại.
// Không có onTrial (hộp chọn bé trong phòng) thì không bắt buộc chọn. asked: cô bấm mở phòng khi chưa chọn.
// group: lớp nhiều bé thì khóa phần chọn bé.
export function PupilPicker({ value, onChange, capacity, disabled, locked = [], titled, group, trial = false, onTrial, asked, fieldRef }) {
  const [pupils, setPupils] = useState(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [adding, setAdding] = useState(false)
  const [added, setAdded] = useState('')
  const [query, setQuery] = useState('')
  const addButton = useRef(null)
  const list = useRef(null)
  const name = useId()
  const solo = capacity === 1
  useEffect(() => {
    const controller = new AbortController()
    const load = () => fetchJson(base + '/api/pupils', undefined, controller.signal, undefined, { expected: isList }).then(list => {
      if (controller.signal.aborted) return
      setPupils(list.filter(pupil => !pupil.archived || locked.includes(pupil.id)))
      setError('')
    }).catch(failure => { if (!controller.signal.aborted) setError(actionErrorMessage(failure)) })
    load()
    // Cô tạo bé ở tab khác rồi quay lại thì danh sách có ngay bé mới.
    window.addEventListener('focus', load)
    return () => { controller.abort(); window.removeEventListener('focus', load) }
  }, [attempt])
  const chosen = value.slice(0, capacity)
  const many = pupils?.length > manyPupils
  const shown = many ? findPupils(pupils, query) : pupils
  // Danh sách dài thì đưa bé đang được chọn vào khung nhìn khi mở và khi vừa tạo bé.
  useEffect(() => {
    const item = many && list.current?.querySelector('label:has(:checked)')
    if (item) list.current.scrollTop = item.offsetTop - (list.current.clientHeight - item.offsetHeight) / 2
  }, [many, added])
  const pick = ids => { setAdded(''); onChange(ids) }
  const toggle = id => pick(chosen.includes(id) ? chosen.filter(item => item !== id) : solo ? [id] : [...chosen, id])
  function closeForm() {
    setAdding(false)
    // Nút hiện lại sau khi khung tạo bé đóng, nên chờ một nhịp rồi mới đưa con trỏ về.
    requestAnimationFrame(() => addButton.current?.focus())
  }
  function add(pupil) {
    setPupils(old => [...(old ?? []).filter(item => item.id !== pupil.id), pupil])
    if (solo && !locked.length) pick([pupil.id])
    else if (!solo && chosen.length < capacity) pick([...chosen, pupil.id])
    setAdded(pupil.name)
    setQuery('')
    closeForm()
  }

  const chosenNames = pupils?.filter(pupil => chosen.includes(pupil.id)).map(pupil => pupil.name + (pupil.note ? ' (' + pupil.note + ')' : '')).join(', ')
  const extras = <>
    {onTrial && <label className="pupil-trial"><input type="checkbox" name={name} checked={trial && !group} onChange={event => { setAdded(''); onTrial(event.target.checked) }} />
      <span><strong>Bé học thử</strong><small>Không lưu sao</small></span></label>}
    {pupils && (!adding || group) && <button ref={addButton} type="button" className="button secondary" onClick={() => setAdding(true)}><Icon name="plus" size={18} /> {pupils.length ? 'Tạo bé mới' : 'Tạo bé đầu tiên'}</button>}
  </>

  return <fieldset ref={fieldRef} className="pupil-picker" data-many={many || undefined} data-titled={titled} data-asked={asked || undefined} data-group={group || undefined} disabled={disabled || group}>
    <legend>{solo ? 'Bé nào học hôm nay?' : 'Những bé nào học hôm nay?'}</legend>
    {asked && <p className="pupil-ask" role="alert"><Icon name="users" size={18} /> Cô chọn bé học hôm nay nhé. Chưa có hồ sơ thì cô bấm “Tạo bé mới” hoặc “Bé học thử”.</p>}
    {error && !pupils && <p role="alert">{error} <button type="button" className="button quiet" onClick={() => setAttempt(attempt + 1)}>Thử lại</button></p>}
    {!error && !pupils && <p role="status">Đang tải danh sách bé…</p>}
    {many && !group && <div className="pupil-tools">
      <label className="pupil-search">Tìm bé
        <input type="search" autoComplete="off" placeholder={pupils.length + ' bé, gõ tên hoặc ghi chú'} value={query} onChange={event => setQuery(event.target.value)}
          onKeyDown={event => {
            if (event.key !== 'Enter') return
            // Enter không được mở phòng. Chỉ còn một bé thì chọn luôn bé đó.
            event.preventDefault()
            const [only, other] = shown
            if (query.trim() && only && !other && !chosen.includes(only.id) && (solo || chosen.length < capacity)) toggle(only.id)
          }} /></label>
      {extras}
    </div>}
    {many && !group && !shown.length && <p className="pupil-none" role="status">Không có bé nào khớp với “{query.trim()}”.</p>}
    {!(many && (group || !shown.length)) && <div ref={list} className="pupil-choices">
      {shown?.map(pupil => {
        const checked = chosen.includes(pupil.id)
        return <label key={pupil.id}><input type="checkbox" name={name} checked={checked}
          disabled={locked.includes(pupil.id) || !solo && !checked && chosen.length >= capacity} onChange={() => toggle(pupil.id)} />
          <Animal animal={pupilAvatar(pupil.state.look)} />
          <span><strong>{pupil.name}</strong>{pupil.note && <small>{pupil.note}</small>}</span></label>
      })}
      {!many && extras}
    </div>}
    {adding && !group && <QuickPupil pupils={pupils ?? []} initialName={many && !shown.length ? query.trim().slice(0, 20) : ''} onAdd={add} onClose={closeForm} />}
    <p className="pupil-hint" role="status">{many && !group && chosenNames && <><strong>Đã chọn: {chosenNames}.</strong> </>}{group ? 'Lớp nhiều bé không cần chọn bé trước. Các bé tự nhập tên và chọn nhân vật khi vào lớp. Sao không được giữ lại, và không có Không gian của bé.' : added ? 'Đã tạo bé ' + added + '. Cô chỉnh ngoại hình sau ở mục Không gian của bé.'
      : chosen.length ? 'Bé vào lớp bằng nhân vật có sẵn. Sao kiếm được sẽ giữ lại cho bé.'
        : trial && onTrial ? 'Bé tự nhập tên khi vào lớp. Sao không được giữ lại sau buổi học.'
          : onTrial ? 'Cô chọn bé để bé vào đúng nhân vật của mình và giữ được sao.'
            : 'Chưa chọn bé: bé tự nhập tên, và sao không được giữ lại sau buổi học.'}</p>
  </fieldset>
}
