import React, { useEffect, useRef, useState } from 'react'
import { Icon } from './art.jsx'
import { lessonDefaults, lessonRoomDefaults } from './lesson.js'
import { vocabularyModes } from './play.jsx'
import { ClassReport } from './report.jsx'
import { fetchJson, messageFor } from './room.js'
import { RoomOptionFields } from './vocabulary.jsx'

const farmOptions = { introduceWords: false, autoReview: false }
const builtInGame = { title: 'Nông trại', fixedChoiceCount: 3 }
const playedTime = new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit' })

export function RoomGamePicker({ room, lessonName, finished, action, blocked, pending }) {
  const dialog = useRef(null)
  const gameAtOpen = useRef(null)
  const [open, setOpen] = useState(false)
  const [lessons, setLessons] = useState([])
  const [libraryStatus, setLibraryStatus] = useState('')
  const [source, setSource] = useState('current')
  const [mode, setMode] = useState(room.mode)
  const [choiceCount, setChoiceCount] = useState(lessonDefaults.choiceCount)
  const [options, setOptions] = useState(farmOptions)
  const [failure, setFailure] = useState(null)
  const currentFarm = source === 'current' && room.mode === 'FARM'
  const fixedChoices = mode === 'FARM' ? builtInGame.fixedChoiceCount : vocabularyModes[mode]?.fixedChoiceCount

  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    setLibraryStatus('Đang tải bài đã lưu…')
    fetchJson('/api/lessons', undefined, controller.signal).then(items => {
      if (controller.signal.aborted) return
      setLessons(items)
      setLibraryStatus('')
    }).catch(error => {
      if (!controller.signal.aborted) setLibraryStatus(error.message)
    })
    return () => controller.abort()
  }, [open])

  function openPicker() {
    gameAtOpen.current = room.gameId
    setSource('current')
    setMode(room.mode)
    setChoiceCount(lessonDefaults.choiceCount)
    setOptions({ ...lessonRoomDefaults(room.totalRounds), autoReview: room.autoReview,
      ...(room.mode === 'FARM' ? farmOptions : {}) })
    setFailure(null)
    setOpen(true)
    dialog.current.showModal()
  }

  function changeSource(value) {
    const lesson = lessons.find(item => item.id === value)
    const nextMode = value === 'farm' ? 'FARM' : lesson ? lessonDefaults.mode : room.mode
    setSource(value)
    setMode(nextMode)
    setOptions(nextMode === 'FARM' ? farmOptions : lessonRoomDefaults(lesson?.cardCount ?? room.totalRounds))
    setFailure(null)
  }

  async function submit(event) {
    event.preventDefault()
    if (blocked) return
    setFailure(null)
    const response = await action('game', {
      gameId: gameAtOpen.current,
      lessonId: source === 'current' || source === 'farm' ? undefined : source,
      mode,
      choiceCount: fixedChoices ?? choiceCount,
      ...options,
    })
    if (response?.error) setFailure(response.error)
    else if (response?.view) dialog.current?.close()
  }

  return <>
    <button type="button" className={'button ' + (finished ? 'primary' : 'secondary')} disabled={blocked} onClick={openPicker}>
      <Icon name="retry" /> {finished ? 'Chọn trò tiếp theo' : 'Đổi bài hoặc kiểu chơi'}
    </button>
    <dialog ref={dialog} className="close-room-dialog room-game-dialog" aria-labelledby="room-game-title"
      onClose={() => setOpen(false)} onCancel={event => { if (pending) event.preventDefault() }}>
      <form onSubmit={submit}>
        <h2 id="room-game-title">Chọn bài và kiểu chơi</h2>
        <p>Các bé giữ nguyên chỗ trong phòng. Cô bấm Bắt đầu khi cả lớp sẵn sàng.</p>
        <label className="teacher-name-field">Nội dung chơi
          <select value={source} disabled={pending} onChange={event => changeSource(event.target.value)} autoFocus>
            <option value="current">Bài hiện tại · {lessonName}</option>
            {room.mode !== 'FARM' && <option value="farm">Nông trại · Bài có sẵn</option>}
            {lessons.map(lesson => <option key={lesson.id} value={lesson.id} disabled={!lesson.name}>{lesson.name || 'Bài chưa đặt tên'}</option>)}
          </select>
        </label>
        {libraryStatus && <span className="room-library-status" role="status">{libraryStatus}</span>}
        {source !== 'farm' && <label className="teacher-name-field">Kiểu chơi
          <select value={mode} disabled={pending} onChange={event => { setMode(event.target.value); setFailure(null) }}>
            {currentFarm && <option value="FARM">{builtInGame.title}</option>}
            {Object.entries(vocabularyModes).map(([id, game]) => <option key={id} value={id}>{game.title}</option>)}
          </select>
        </label>}
        {fixedChoices == null && <label className="teacher-name-field">Số phương án
          <select value={choiceCount} disabled={pending} onChange={event => setChoiceCount(Number(event.target.value))}>
            <option value={2}>2 phương án</option><option value={3}>3 phương án</option>
          </select>
        </label>}
        {mode === 'RELAY' && <p>{vocabularyModes.RELAY.help}</p>}
        <RoomOptionFields options={options} disabled={pending} mode={mode}
          setOption={(key, value) => setOptions(current => ({ ...current, [key]: value }))} />
        {failure && <div className="error" role="alert">
          {failure.issues?.length ? <ul>{failure.issues.map(({ cardIndex, code }, index) => <li key={index}>
            {cardIndex == null ? '' : `Thẻ ${cardIndex + 1} · `}{messageFor(code)}
          </li>)}</ul> : failure.message}
        </div>}
        <div className="create-actions">
          <button type="button" className="button secondary" disabled={pending} onClick={() => dialog.current.close()}>Ở lại</button>
          <button type="submit" className="button primary" disabled={blocked}>{pending ? 'Đang đổi bài…' : 'Dùng trò này'}</button>
        </div>
      </form>
    </dialog>
  </>
}

export function RoomGameHistory({ games, code, connected }) {
  const [selection, setSelection] = useState('')
  if (!games?.length) return null
  const game = games.find(item => item.gameId === selection)
  return <details className="panel room-game-history">
    <summary>Tổng kết các trò trước</summary>
    <label className="teacher-name-field">Bài đã chơi
      <select value={selection} onChange={event => setSelection(event.target.value)}>
        <option value="">Chọn tổng kết</option>
        {[...games].reverse().map(item => <option key={item.gameId} value={item.gameId}>
          {item.lessonName} · {playedTime.format(new Date(item.finishedAt))}
        </option>)}
      </select>
    </label>
    {game && <ClassReport key={game.gameId} code={code} gameId={game.gameId} lessonName={game.lessonName}
      report={game.report} connected={connected} />}
  </details>
}
