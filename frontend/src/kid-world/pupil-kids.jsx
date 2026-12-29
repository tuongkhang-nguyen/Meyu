import { base } from '../base.js'
import React, { useEffect, useRef, useState } from 'react'
import { Icon } from '../art.jsx'
import { LoadingState } from '../loading-state.jsx'
import { useNavigationGuard } from '../navigation.js'
import { actionErrorMessage, fetchJson, isPlayerName, messageFor } from '../room.js'
import { KidForm, maxNote } from './kid-form.jsx'
import { KidWorld } from './kid-world.jsx'
import { Sprite, StarIcon } from './sprite.jsx'
import { usePupils } from './use-pupils.js'

// Hồ sơ của các bé chỉ mở cho phiên giáo viên.
function TeacherGate({ children }) {
  const [settings, setSettings] = useState(null)
  const [error, setError] = useState('')
  const [accessCode, setAccessCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    async function open() {
      try {
        let current = await fetchJson(base + '/api/teacher-settings', undefined, controller.signal)
        if (!current.teacher && !current.child && !current.requiresAccessCode) {
          await fetchJson(base + '/api/teacher-session', {}, controller.signal)
          current = { ...current, teacher: true }
        }
        if (!controller.signal.aborted) setSettings(current)
      } catch (failure) {
        if (!controller.signal.aborted) setError(actionErrorMessage(failure))
      }
    }
    open()
    return () => controller.abort()
  }, [attempt])

  async function unlock(event) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await fetchJson(base + '/api/teacher-session', { accessCode })
      setSettings(old => ({ ...old, teacher: true }))
    } catch (failure) { setError(actionErrorMessage(failure)) } finally { setBusy(false) }
  }

  if (settings?.teacher) return children
  if (!settings && !error) return <LoadingState variant="page">Đang mở hồ sơ các bé…</LoadingState>
  return <section className="panel ui-panel world-gate">
    {error && <p className="error" role="alert">{error}</p>}
    {!settings ? <button type="button" className="button secondary" onClick={() => { setError(''); setAttempt(attempt + 1) }}><Icon name="retry" /> Thử lại</button>
      : settings.child ? <p>Trình duyệt này đang dùng phiên học sinh. Cô mở bằng cửa sổ ẩn danh hoặc hồ sơ trình duyệt khác nhé.</p>
      : settings.canUnlock === false ? <p>{messageFor('TEACHER_ACCESS_UNCONFIGURED')}</p>
      : <form onSubmit={unlock}>
        <label className="ui-field">Mã giáo viên
          <input type="password" required autoComplete="off" value={accessCode} onChange={event => setAccessCode(event.target.value)} /></label>
        <button className="button primary" disabled={busy}>Xác nhận mã <Icon name="arrow" /></button>
      </form>}
  </section>
}

function EditPupil({ pupil, busy, onSave, onCancel }) {
  const [name, setName] = useState(pupil.name)
  const [note, setNote] = useState(pupil.note)
  return <form className="panel ui-panel world-edit" aria-label={'Sửa hồ sơ của ' + pupil.name} onSubmit={event => {
    event.preventDefault()
    if (!busy && isPlayerName(name)) onSave({ name: name.trim(), note: note.trim() })
  }}>
    <label className="ui-field">Tên gọi của bé<input autoFocus required maxLength={32} value={name} autoComplete="off" onChange={event => setName(event.target.value)} /></label>
    <label className="ui-field">Ghi chú của cô<input maxLength={maxNote} value={note} autoComplete="off" onChange={event => setNote(event.target.value)} /></label>
    <div className="kid-form-actions"><button className="button primary" disabled={busy || !isPlayerName(name)}><Icon name="check" /> Lưu</button>
      <button type="button" className="button quiet" onClick={onCancel}>Hủy</button></div>
  </form>
}

function Pupils({ full, setFull, selected, onSelect }) {
  const { pupils, kids, error, unsaved, change, create, describe, gift, retry } = usePupils(true)
  useNavigationGuard(unsaved > 0)
  const [panel, setPanel] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(null)
  const [showHidden, setShowHidden] = useState(false)
  const [comfort, setComfort] = useState({ calm: false })
  const newButton = useRef(null)
  if (!pupils) return error ? <section className="panel ui-panel world-gate"><p className="error" role="alert">{error.message}</p>
    <button type="button" className="button secondary" onClick={retry}><Icon name="retry" /> Thử lại</button></section>
    : <LoadingState variant="page">Đang tải hồ sơ các bé…</LoadingState>

  const active = pupils.filter(pupil => !pupil.archived), hidden = pupils.filter(pupil => pupil.archived)
  const pupil = pupils.find(item => item.id === selected) ?? active[0]
  const kid = pupil && kids[pupil.id]

  async function run(task, done) {
    if (busy) return
    setBusy(true)
    setMessage(null)
    try {
      const result = await task()
      setPanel('')
      setMessage({ text: done(result) })
    } catch (failure) { setMessage({ text: actionErrorMessage(failure), bad: true }) } finally { setBusy(false) }
  }
  const face = item => <button key={item.id} type="button" className="world-kid" aria-pressed={item.id === pupil?.id}
    onClick={() => { onSelect(item.id); setPanel(''); setMessage(null) }}>
    <span className="kw-face"><Sprite kind="hero" only="bust" look={kids[item.id]?.look} /></span>
    <span><strong>{item.name}</strong>{item.note && <small>{item.note}</small>}</span>
  </button>

  return <>
    {!full && <>
      <div className="world-kids" role="group" aria-label="Chọn bé">
        {active.map(face)}
        {showHidden && hidden.map(face)}
        <button ref={newButton} type="button" className="button secondary" aria-expanded={panel === 'new'} onClick={() => setPanel(panel === 'new' ? '' : 'new')}><Icon name="plus" /> Tạo bé mới</button>
        {hidden.length > 0 && <button type="button" className="button quiet" aria-pressed={showHidden} onClick={() => setShowHidden(!showHidden)}>
          {showHidden ? 'Giấu bé đã ẩn' : 'Xem ' + hidden.length + ' bé đã ẩn'}</button>}
      </div>
      {panel === 'new' && <KidForm busy={busy} onCancel={() => { setPanel(''); newButton.current?.focus() }}
        onCreate={details => run(async () => { const added = await create(details); onSelect(added.id); return added },
          added => 'Đã tạo bé ' + added.name + '. Khi mở phòng học, cô chọn bé để bé vào lớp bằng nhân vật này.')} />}
      {!pupil && panel !== 'new' && <section className="panel ui-panel world-empty"><h2>Cô chưa tạo bé nào</h2>
        <p>Cô bấm “Tạo bé mới”, đặt tên và chọn ngoại hình. Bé sẽ có một căn phòng trống để bắt đầu.</p></section>}
      {kid && <section className="panel ui-panel world-pupil" aria-label={'Hồ sơ của ' + pupil.name}>
        <p className="world-savings"><StarIcon size={26} /> <strong>{kid.wallet}</strong> sao trong ví
          <span>Đã kiếm {kid.total} sao · {pupil.games} trò đã chơi</span></p>
        <div className="kid-form-actions">
          <button type="button" className="button secondary" disabled={busy} onClick={() => run(() => gift(pupil.id), () => 'Cô đã tặng ' + pupil.name + ' 1 sao.')}><Icon name="heart" /> Tặng 1 sao</button>
          <button type="button" className="button quiet" aria-expanded={panel === 'edit'} onClick={() => setPanel(panel === 'edit' ? '' : 'edit')}><Icon name="edit" /> Sửa tên</button>
          <button type="button" className="button quiet" disabled={busy} onClick={() => run(() => describe(pupil.id, { archived: !pupil.archived }),
            saved => saved.archived ? 'Đã ẩn ' + saved.name + '. Sao và đồ của bé vẫn được giữ.' : saved.name + ' đã trở lại danh sách.')}>{pupil.archived ? 'Hiện lại bé' : 'Ẩn bé'}</button>
        </div>
        <p role="status" data-tone={message?.bad ? 'bad' : undefined}>{message?.text ?? (unsaved ? 'Đang lưu…' : 'Mọi thay đổi được lưu tự động.')}</p>
      </section>}
      {!kid && message && <p role="status">{message.text}</p>}
      {panel === 'edit' && kid && <EditPupil key={pupil.id} pupil={pupil} busy={busy} onCancel={() => setPanel('')}
        onSave={details => run(() => describe(pupil.id, details), saved => 'Đã lưu hồ sơ của ' + saved.name + '.')} />}
    </>}
    {error && <p className="ui-feedback world-error" data-tone="warning" role="alert">{error.message}
      {error.retry && <button type="button" className="button secondary" onClick={retry}>{error.retry === 'save' ? 'Lưu lại' : 'Thử lại'}</button>}</p>}
    {kid && <KidWorld key={kid.id} kid={kid} onChange={change} comfort={comfort} onComfort={setComfort} full={full}
      onFull={next => { setFull(next); window.scrollTo(0, 0) }} />}
  </>
}

export const PupilKids = props => <TeacherGate><Pupils {...props} /></TeacherGate>
