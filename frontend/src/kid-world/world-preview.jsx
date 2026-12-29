import { base } from '../base.js'
import React, { useEffect, useRef, useState } from 'react'
import { Icon } from '../art.jsx'
import { go, useRouteUrl } from '../navigation.js'
import { TeacherGate } from '../teacher-gate.jsx'
import { WorkspaceCrumbs } from '../workspace-navigation.jsx'
import { spaces } from './catalog.js'
import { createKid, earn, growFlowers, restoreKids, saveKids, setGender } from './kid-state.js'
import { GenderAsk, KidForm } from './kid-form.jsx'
import { KidWorld } from './kid-world.jsx'
import { PupilKids } from './pupil-kids.jsx'
import { Sprite } from './sprite.jsx'
import { gameStars, starRules } from './star-rules.js'

const storageKey = 'little-english-quest.kidWorldPreview'
const flowersPerGame = 3
const times = (count, answer) => Array(count).fill(answer)
const games = [
  { name: 'Đúng hết 10 câu', answers: times(10, 'first') },
  { name: 'Đúng ngay 8 câu, sửa đúng 2', answers: [...times(4, 'first'), 'fixed', ...times(4, 'first'), 'fixed'] },
  { name: 'Đúng ngay 5 câu, sửa đúng 3, sai 2', answers: [...times(3, 'first'), 'fixed', 'wrong', ...times(2, 'first'), 'fixed', 'wrong', 'fixed'] },
  { name: 'Sai hết 10 câu', answers: times(10, 'wrong') },
  { name: 'Chơi lại trò vừa chơi', answers: [], replay: true },
]
function load() {
  try { return restoreKids(localStorage.getItem(storageKey)) } catch { return restoreKids(null) }
}

function describe({ first, fixed, streak, finish, total, capped }, replay) {
  if (replay) return 'Bé được thêm ' + total + ' sao vì đã chơi hết trò. Chơi lại trò cũ không cộng sao theo câu.'
  const parts = [first && 'đúng ngay ' + first, fixed && 'sửa đúng ' + fixed, streak && 'đúng liền ' + streak, 'chơi hết trò ' + finish].filter(Boolean)
  return 'Bé được thêm ' + total + ' sao: ' + parts.join(', ') + (capped ? ' (tối đa ' + starRules.cap + ' sao mỗi trò)' : '') + '.'
}

// Bé mẫu để thử mọi tính năng, chỉ lưu trên trình duyệt này.
function DemoKids({ full, setFull }) {
  const [state, setState] = useState(load)
  const [creating, setCreating] = useState(false)
  const [game, setGame] = useState(1)
  const [result, setResult] = useState('')
  const [comfort, setComfort] = useState({ calm: false })
  const [unlimited, setUnlimited] = useState(true)
  const newButton = useRef(null)
  const kid = state.kids.find(item => item.id === state.current)

  useEffect(() => {
    try { localStorage.setItem(storageKey, saveKids(state)) } catch { /* trình duyệt chặn lưu thì bản xem thử vẫn chạy */ }
  }, [state])
  const change = next => setState(old => ({ ...old, kids: old.kids.map(item => item.id === next.id ? next : item) }))
  function choose(id) {
    setState(old => ({ ...old, current: id }))
    setResult('')
  }
  function closeForm() {
    setCreating(false)
    newButton.current?.focus()
  }
  function create(details) {
    const added = createKid({ id: 'kid-' + Date.now(), ...details })
    setState(old => ({ kids: [...old.kids, added], current: added.id }))
    setResult('Đã tạo bé ' + added.name + '. Bé bắt đầu với căn phòng trống.')
    closeForm()
  }
  function play() {
    const { answers, replay = false } = games[game], stars = gameStars(answers, { replay })
    change(growFlowers(earn(kid, stars.total), replay ? 0 : flowersPerGame))
    setResult(describe(stars, replay))
  }
  function reset() {
    if (!window.confirm('Làm lại bản xem thử? Các bé cô vừa tạo và mọi thay đổi sẽ mất.')) return
    setState(restoreKids(null))
    setResult('')
  }

  return <>
    {!full && <>
      <div className="world-kids" role="group" aria-label="Chọn bé">
        {state.kids.map(item => <button key={item.id} type="button" className="world-kid" aria-pressed={item.id === kid.id} onClick={() => choose(item.id)}>
          <span className="kw-face"><Sprite kind="hero" only="bust" look={item.look} /></span>
          <span><strong>{item.name}</strong>{item.note && <small>{item.note}</small>}</span>
        </button>)}
        <button ref={newButton} type="button" className="button secondary" aria-expanded={creating} onClick={() => setCreating(!creating)}><Icon name="plus" /> Tạo bé mới</button>
      </div>
      {creating && <KidForm onCreate={create} onCancel={closeForm} />}
      <section className="panel ui-panel world-try" aria-label="Sao để dùng thử">
        <div className="world-stars"><label><input type="checkbox" checked={unlimited} onChange={event => { setUnlimited(event.target.checked); setResult('') }} /> Sao không giới hạn</label>
          <button type="button" className="button quiet" onClick={reset}><Icon name="retry" /> Làm lại bản xem thử</button></div>
        {!unlimited && <><label className="ui-field">Kết quả một trò 10 câu
          <select value={game} onChange={event => setGame(Number(event.target.value))}>{games.map((item, index) => <option key={item.name} value={index}>{item.name}</option>)}</select></label>
        <button type="button" className="button primary" onClick={play}><Icon name="check" /> Chơi xong một trò</button>
        <button type="button" className="button secondary" onClick={() => { change(earn(kid, 1)); setResult('Cô tặng ' + kid.name + ' 1 sao.') }}><Icon name="heart" /> Tặng 1 sao</button>
        </>}
        <p role="status">{result || (unlimited ? 'Cô đổi đồ và mở không gian thoải mái, không tốn sao. Bỏ chọn để thử cách bé kiếm sao như thật.'
          : 'Chọn kết quả rồi bấm "Chơi xong một trò" để xem bé được bao nhiêu sao.')}</p>
      </section>
      <details className="panel ui-panel world-rules"><summary>Cách tính sao và giá mở không gian</summary><div>
        <section><h2>Cách tính sao</h2><ul>
          <li>Đúng ngay: {starRules.first} sao. Sai rồi sửa đúng: {starRules.fixed} sao. Sai: 0 sao, không bị trừ.</li>
          <li>Cứ {starRules.streakLength} câu đúng ngay liên tiếp: thêm {starRules.streakBonus} sao.</li>
          <li>Chơi hết trò: thêm {starRules.finish} sao. Tối đa {starRules.cap} sao mỗi trò.</li>
          <li>Chơi lại trò cũ trong buổi: chỉ {starRules.replay} sao.</li>
        </ul></section>
        <section><h2>Giá mở không gian</h2><ul>
          {spaces.map(space => <li key={space.id}>{space.name}: {space.price ? space.price + ' sao' : 'có sẵn'}</li>)}
        </ul></section>
      </div></details>
      {!kid.gender && <GenderAsk kid={kid} onPick={gender => change(setGender(kid, gender))} />}
    </>}
    <KidWorld key={kid.id} kid={kid} onChange={change} comfort={comfort} onComfort={setComfort} unlimited={unlimited} full={full} onFull={next => { setFull(next); window.scrollTo(0, 0) }} />
  </>
}

const worldPath = base + '/lessons?view=world'

export function WorldPreview({ header }) {
  const params = new URLSearchParams(useRouteUrl().split('?')[1])
  const demo = params.get('mode') === 'demo'
  const [full, setFull] = useState(false)
  useEffect(() => {
    if (!full) return
    const leave = event => { if (event.key === 'Escape' && !event.defaultPrevented) setFull(false) }
    window.addEventListener('keydown', leave)
    return () => window.removeEventListener('keydown', leave)
  }, [full])

  return <>
    {!full && header}
    <main className="shell workspace-shell workspace-wide world-preview" data-full={full || undefined}>
      <TeacherGate open={demo} extra={<button type="button" className="button secondary" onClick={() => go(worldPath + '&mode=demo')}>Xem bé mẫu, không cần mã</button>}>
      {!full && <header className="page-heading"><div>
        <WorkspaceCrumbs current="Không gian của bé" />
        <h1>Không gian của bé {demo && <span className="ui-badge" data-tone="info">Bản xem thử</span>}</h1>
        <p>{demo ? 'Các bé dưới đây là bé mẫu. Mọi thay đổi chỉ lưu trên trình duyệt này.'
          : 'Sao bé kiếm trong phòng học được giữ lại ở đây. Bé đổi đồ thì mới dùng sao.'}</p>
      </div>
        <div className="world-modes" role="group" aria-label="Loại hồ sơ">
          <button type="button" className="button secondary" aria-pressed={!demo} onClick={() => go(worldPath)}>Bé của cô</button>
          <button type="button" className="button secondary" aria-pressed={demo} onClick={() => go(worldPath + '&mode=demo')}>Bé mẫu để thử</button>
        </div>
      </header>}
      {demo ? <DemoKids full={full} setFull={setFull} />
        : <PupilKids full={full} setFull={setFull} selected={params.get('kid')} onSelect={id => go(worldPath + '&kid=' + id, { replace: true })} />}
      </TeacherGate>
    </main>
  </>
}
