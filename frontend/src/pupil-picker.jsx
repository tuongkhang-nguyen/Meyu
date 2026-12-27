import React, { useEffect, useId, useState } from 'react'
import './pupil-picker.css'
import { Animal, Icon } from './art.jsx'
import { pupilAvatar } from './kid-avatar.js'
import { actionErrorMessage, fetchJson } from './room.js'

export const worldPath = id => '/lessons?view=world' + (id ? '&kid=' + id : '')
const isList = data => Array.isArray(data) && data.every(item => typeof item?.id === 'string' && item.state)

// Cô chọn bé trước khi mở phòng. Không chọn thì bé tự nhập tên như trước.
export function PupilPicker({ value, onChange, capacity, disabled, locked = [], titled }) {
  const [pupils, setPupils] = useState(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const name = useId()
  const solo = capacity === 1
  useEffect(() => {
    const controller = new AbortController()
    const load = () => fetchJson('/api/pupils', undefined, controller.signal, undefined, { expected: isList }).then(list => {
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
  const toggle = id => onChange(chosen.includes(id) ? chosen.filter(item => item !== id) : solo ? [id] : [...chosen, id])

  return <fieldset className="pupil-picker" data-titled={titled} disabled={disabled}>
    <legend>{solo ? 'Bé nào học hôm nay?' : 'Những bé nào học hôm nay?'}</legend>
    {error && !pupils ? <p role="alert">{error} <button type="button" className="button quiet" onClick={() => setAttempt(attempt + 1)}>Thử lại</button></p>
      : !pupils ? <p role="status">Đang tải danh sách bé…</p>
      : <div className="pupil-choices">
        {pupils.map(pupil => {
          const checked = chosen.includes(pupil.id)
          return <label key={pupil.id}><input type="checkbox" name={name} checked={checked}
            disabled={locked.includes(pupil.id) || !solo && !checked && chosen.length >= capacity} onChange={() => toggle(pupil.id)} />
            <Animal animal={pupilAvatar(pupil.state.look)} />
            <span><strong>{pupil.name}</strong>{pupil.note && <small>{pupil.note}</small>}</span></label>
        })}
        <a className="button quiet" href={worldPath()} target="_blank" rel="noopener"><Icon name="plus" size={18} /> {pupils.length ? 'Tạo bé mới' : 'Tạo bé đầu tiên'}</a>
      </div>}
    <p className="pupil-hint" role="status">{chosen.length
      ? 'Bé vào lớp bằng nhân vật có sẵn. Sao kiếm được sẽ giữ lại cho bé.'
      : 'Chưa chọn bé: bé tự nhập tên, và sao không được giữ lại sau buổi học.'}</p>
  </fieldset>
}
