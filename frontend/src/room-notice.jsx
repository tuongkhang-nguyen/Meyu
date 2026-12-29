import { base } from './base.js'
import React, { useId } from 'react'
import { Icon } from './art.jsx'
import { studyPath } from './curriculum-data.js'
import { QuestMascot } from './mascot.jsx'
import { messageFor } from './room.js'

const newLesson = { href: studyPath(), icon: 'arrow', label: 'Mở buổi học mới', primary: true }
const home = { href: base + '/', icon: 'home', label: 'Về trang chủ' }
const retry = { icon: 'retry', label: 'Thử lại', primary: true, onClick: () => location.reload() }

const forTeacher = {
  ROOM_CLOSED: { icon: 'check', title: 'Buổi học đã kết thúc', text: 'Phòng học đã đóng. Bài học đã lưu vẫn nằm trong thư viện.', actions: [newLesson, home] },
  ROOM_EXPIRED: { icon: 'wait', title: 'Phòng học đã hết thời gian', text: 'MeYu đã tự đóng phòng. Bài học đã lưu vẫn nằm trong thư viện.', actions: [newLesson, home] },
  ROOM_NOT_FOUND: { icon: 'retry', title: 'Phòng không còn hoạt động', actions: [newLesson, home],
    text: 'Phòng đã đóng từ trước hoặc MeYu vừa khởi động lại. Bài học đã lưu vẫn còn. Cô mở buổi học mới rồi gửi link mới cho bé nhé.' },
  TEACHER_ONLY: { icon: 'lock', title: 'Phòng này mở ở trình duyệt khác', actions: [newLesson, home],
    text: 'Cô quay lại đúng trình duyệt đã tạo phòng để tiếp tục điều khiển nhé.' },
}

const forPupil = {
  ROOM_CLOSED: { mascot: 'goodbye', title: 'See you next time!', lang: 'en', text: 'Hẹn gặp lại con trong buổi học tiếp theo nhé!' },
  ROOM_EXPIRED: { mascot: 'goodbye', title: 'Phòng học đã đóng', text: 'Con nhờ cô gửi link mới nhé!' },
  ROOM_NOT_FOUND: { mascot: 'surprised', title: 'Chưa tìm thấy phòng học', text: 'Con bấm Thử lại. Nếu vẫn chưa được, con nhờ cô gửi link mới nhé!', actions: [retry] },
  ROOM_FINISHED: { mascot: 'happy', title: 'Con chờ cô một chút nhé!', text: 'Lớp vừa chơi xong một trò. Khi cô mở trò tiếp theo, con sẽ vào được phòng.' },
  ROOM_FULL: { mascot: 'encouraging', title: 'Phòng đã đủ bé rồi', text: 'Con báo cô giúp nhé! Khi có chỗ trống, con sẽ vào được phòng.' },
  ROOM_FULL_ONE_TO_ONE: { mascot: 'encouraging', title: 'Phòng này đã có một bạn', text: 'Đây là phòng học 1–1. Con báo cô giúp nhé!' },
}

function describe(code, teacher, roomCode) {
  // Cô mở nhầm link mời của chính phòng mình, nên lời nhắn dành cho cô dù đang ở trang của bé.
  if (code === 'TEACHER_SESSION') return { icon: 'users', title: 'Cô đang mở link dành cho bé',
    text: 'Để đóng vai bé, cô mở link này trong cửa sổ ẩn danh hoặc trên thiết bị khác nhé.',
    actions: [{ href: base + '/teacher/' + roomCode, icon: 'arrow', label: 'Quay lại phòng của cô', primary: true }] }
  if (code === 'PAGE_NOT_FOUND') return { icon: 'retry', title: 'Không tìm thấy trang', text: 'Địa chỉ này chưa đúng hoặc đã thay đổi.', actions: [{ ...home, primary: true }] }
  return (teacher ? forTeacher : forPupil)[code] ?? (teacher
    ? { icon: 'retry', title: 'MeYu chưa mở được phòng', text: messageFor(code), actions: [home] }
    : { mascot: 'encouraging', title: 'MeYu chưa mở được phòng', text: 'Con nhờ cô kiểm tra giúp nhé!', actions: [retry] })
}

/** The one screen for every reason a room or page cannot be shown. */
export function RoomNotice({ code, teacher = false, roomCode, title, note, children }) {
  const id = useId()
  const notice = describe(code, teacher, roomCode)
  return <section className="room-farewell" data-variant={notice.mascot ? 'student' : 'teacher'} aria-labelledby={id}>
    {notice.mascot ? <QuestMascot expression={notice.mascot} size="large" align="center" speechBubble={false} alt="" />
      : <span className="room-farewell-icon" aria-hidden="true"><Icon name={notice.icon} size={34} /></span>}
    <h1 id={id} lang={notice.lang}>{title ?? notice.title}</h1>
    {note && <p>{note}</p>}
    <p>{notice.text}</p>
    {notice.actions && <div className="room-farewell-actions">
      {notice.actions.map(({ href, icon, label, primary, onClick }) => {
        const look = { className: 'button ' + (primary ? 'primary' : 'secondary'), children: <><Icon name={icon} /> {label}</> }
        return href ? <a key={label} href={href} {...look} /> : <button key={label} type="button" onClick={onClick} {...look} />
      })}
    </div>}
    {children}
  </section>
}
