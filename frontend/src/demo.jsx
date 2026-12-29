import React, { useEffect, useRef, useState } from 'react'
import { Icon } from './art.jsx'
import { base } from './base.js'
import { curriculumPath, gamesPath, studyPath } from './curriculum-data.js'
import { roomGuide } from './demo-guide.js'
import { LoadingState, PendingLabel } from './loading-state.jsx'
import { fetchJson } from './room.js'
import './demo.css'

const steps = [
  ['Mở một buổi học', 'Chọn Unit, chọn trò chơi rồi tạo phòng. Đây là phần chính của Meyu.', studyPath()],
  ['Đóng vai học sinh', 'Trong phòng chờ, sao chép link mời rồi mở bằng điện thoại hoặc cửa sổ ẩn danh. Hai màn hình cập nhật cùng lúc.'],
  ['Chơi thử từng trò', 'Xem màn hình của cô và của bé mà không cần mở phòng.', gamesPath],
  ['Xem giáo trình', '2 giáo trình với 8 Unit: từ vựng, hình, câu, ngữ pháp và ngữ âm. Có thể nhập thêm từ Excel hoặc PDF.', curriculumPath],
  ['Vào không gian của bé', 'Các bé dùng sao trong lớp để đổi trang phục, đồ dùng và thú cưng.', base + '/lessons?view=world'],
  ['Đổi giao diện', 'Chọn chủ đề, màu, logo và thử sao lưu dữ liệu.', base + '/website-settings'],
]

const note = 'Meyu có thêm phần hướng dẫn để bạn dễ chơi thử, nên trải nghiệm sẽ không giống thật 100%.'

// Trên điện thoại, gợi ý mở sẵn sẽ đẩy trang chủ ra khỏi màn hình.
const opensOn = home => home && matchMedia('(min-width: 760px)').matches

export function DemoBar({ home }) {
  const [open, setOpen] = useState(() => opensOn(home))
  const [resetting, setResetting] = useState(false)
  const [error, setError] = useState('')
  const dialog = useRef(null)
  useEffect(() => setOpen(opensOn(home)), [home])

  async function reset() {
    setResetting(true)
    setError('')
    try {
      await fetchJson(base + '/api/teacher-session', {})
      await fetchJson(base + '/api/admin/backup/sample', {}, undefined, undefined, { timeout: 60_000 })
      location.assign(base + '/')
    } catch (failure) {
      setError(failure.message)
      setResetting(false)
    }
  }

  return <aside className="demo-bar" aria-label="Bản dùng thử">
    <div className="demo-bar-line">
      <p><strong>Đây là bản trải nghiệm.</strong> {note} Dữ liệu là mẫu, bạn cứ thoải mái thêm, sửa, xóa.</p>
      <div className="demo-bar-actions">
        <button type="button" className="button quiet" aria-expanded={open} aria-controls="demo-steps" onClick={() => setOpen(!open)}>
          {open ? 'Ẩn gợi ý' : 'Gợi ý trải nghiệm'}</button>
        <button type="button" className="button quiet" onClick={() => dialog.current.showModal()}><Icon name="retry" size={18} /> Làm mới dữ liệu</button>
      </div>
    </div>
    <ol id="demo-steps" className="demo-steps" hidden={!open}>
      {steps.map(([title, text, href]) => <li key={title}>{href ? <a href={href}>{title}</a> : <strong>{title}</strong>}<span>{text}</span></li>)}
    </ol>
    <dialog ref={dialog} className="close-room-dialog" aria-labelledby="demo-reset-title" onCancel={event => { if (resetting) event.preventDefault() }}>
      <h2 id="demo-reset-title">Làm mới dữ liệu mẫu?</h2>
      <p>Bài học, giáo trình, hồ sơ bé và cài đặt sẽ trở về như ban đầu. Những gì đã thêm hoặc sửa trong bản dùng thử sẽ mất.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="create-actions">
        <button type="button" className="button secondary" autoFocus disabled={resetting} onClick={() => dialog.current.close()}>Giữ nguyên</button>
        <button type="button" className="button primary" disabled={resetting} onClick={reset}>
          <PendingLabel pending={resetting} label="Đang làm mới…">Làm mới</PendingLabel></button>
      </div>
    </dialog>
  </aside>
}

export function DemoRoomGuide({ view }) {
  const [open, setOpen] = useState(true)
  const [title, text] = roomGuide(view)
  return <aside className="demo-room-guide" aria-label="Hướng dẫn trải nghiệm">
    <div>
      {open && <p><strong>{title.endsWith('?') ? title : title + '.'}</strong> {text}</p>}
      <p className="demo-note"><strong>Bản trải nghiệm.</strong> {note}</p>
    </div>
    <button type="button" className="button quiet" onClick={() => setOpen(!open)}>{open ? 'Ẩn hướng dẫn' : 'Hiện hướng dẫn'}</button>
  </aside>
}

// Bản dùng thử tắt khi không có ai dùng và mở lại ở lượt truy cập kế tiếp, nên máy chủ có thể chưa sẵn sàng.
export function DemoGate({ children }) {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let timer
    const controller = new AbortController()
    async function check() {
      try {
        await fetchJson(base + '/api/teacher-settings', undefined, controller.signal)
        setReady(true)
      } catch (failure) {
        if (controller.signal.aborted) return
        if (failure.code === 'DEPLOYMENT_NOT_READY' || failure.kind === 'timeout') timer = setTimeout(check, 1500)
        else setReady(true) // Trang tự báo lỗi mạng và cho thử lại.
      }
    }
    void check()
    return () => { controller.abort(); clearTimeout(timer) }
  }, [])
  return ready ? children : <LoadingState variant="page">MeYu đang chuẩn bị bản dùng thử…</LoadingState>
}
