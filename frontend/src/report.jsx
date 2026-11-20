import React, { useEffect, useRef, useState } from 'react'
import { Animal, Icon, participantLabels } from './art.jsx'
import { fetchJson, roomReportText } from './room.js'

const joinedTime = new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit' })

function WordChip({ term }) {
  return <span className="report-chip">
    <strong lang="en">{term.word}</strong>{term.meaning && <span> · {term.meaning}</span>}
  </span>
}

function ReportPupil({ player, name, observe, observed }) {
  const avatar = <span className={'animal-disc ' + player.avatar}><Animal animal={player.avatar} /></span>
  return <>
    {observe ? <button type="button" className="report-observe" aria-label={'Xem màn hình ' + name}
      aria-pressed={observed} onClick={event => observe(player.id, event.currentTarget)}>
      {avatar}<strong>{name}</strong><Icon name="eye" size={17} />
    </button> : <div className="report-player">{avatar}<strong>{name}</strong></div>}
    {player.joinedAt && <time dateTime={player.joinedAt}>Vào lúc {joinedTime.format(new Date(player.joinedAt))}</time>}
  </>
}

export function RelayReport({ players, names, onObserve, observedId }) {
  return <section className="panel class-report" aria-labelledby="relay-report-title">
    <header><h2 id="relay-report-title"><Icon name="users" size={22} /> Tổng kết của lớp</h2></header>
    <table><thead><tr><th scope="col">Tên bé</th></tr></thead>
      <tbody>{players.map((player, index) => <tr key={player.id}><th scope="row">
        <ReportPupil player={player} name={names[index]} observe={onObserve} observed={observedId === player.id} />
      </th></tr>)}</tbody>
    </table>
  </section>
}

export function ClassReport({ report, code, gameId, lessonName, connected, activePlayers, onObserve, observedId }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [copyStatus, setCopyStatus] = useState('')
  const [manualCopy, setManualCopy] = useState(false)
  const copyField = useRef(null)
  const request = useRef(null)
  const hasHardWords = report.hardWords.length > 0
  const labels = participantLabels(report.players)
  const names = new Map(report.players.map((player, index) => [player.id, labels[index]]))
  const text = roomReportText({ report, lessonName, nameFor: player => names.get(player.id) })
  const titleId = 'report-title-' + gameId

  useEffect(() => () => request.current?.abort(), [])
  useEffect(() => {
    if (manualCopy) {
      copyField.current?.focus()
      copyField.current?.select()
    }
  }, [manualCopy])

  async function review() {
    if (request.current) return
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setError('')
    try {
      const lesson = await fetchJson('/api/rooms/' + code + '/review-lesson', { gameId }, controller.signal)
      if (!controller.signal.aborted) location.assign('/lessons/' + lesson.id)
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure.message)
    } finally {
      request.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setCopyStatus('Đã sao chép tóm tắt.')
      setManualCopy(false)
    } catch {
      setManualCopy(true)
      copyField.current?.focus()
      copyField.current?.select()
      setCopyStatus('Cô có thể sao chép tóm tắt từ ô bên dưới.')
    }
  }

  return <section className="panel class-report" aria-labelledby={titleId}>
    <header>
      <h2 id={titleId}><Icon name="users" size={22} /> Tổng kết của lớp</h2>
      <p>Cô nhớ lưu tóm tắt trước khi đóng phòng.</p>
    </header>
    <div className="report-hard">
      <h3>Từ khó của cả lớp</h3>
      {hasHardWords ? <ul>{report.hardWords.slice(0, 3).map(({ term, mistakenPlayers }) => <li key={term.word}>
        <WordChip term={term} /><span>{mistakenPlayers > 0 ? mistakenPlayers + ' bé nhầm' : 'Cần thêm lượt luyện'}</span>
      </li>)}</ul> : <p>Cả lớp đã vượt qua mọi từ.</p>}
      {hasHardWords && <button type="button" className="button primary" disabled={busy || !connected} onClick={review}>
        <Icon name="book" /> {busy ? 'Đang tạo bài ôn…' : 'Tạo bài ôn từ các từ khó'}
      </button>}
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    <table>
      <thead><tr><th scope="col">Tên bé</th><th scope="col">Đã tham gia</th><th scope="col">Đúng lần đầu</th><th scope="col">Từ nhầm</th></tr></thead>
      <tbody>{report.players.map(player => <tr key={player.id}>
        <th scope="row">
          <ReportPupil player={player} name={names.get(player.id)} observed={observedId === player.id}
            observe={activePlayers?.some(current => current.id === player.id) ? onObserve : undefined} />
        </th>
        <td className="report-participation">{player.participatedRounds}/{report.totalRounds} câu</td>
        <td className="report-score">{player.firstCorrect}/{report.totalWords} từ <Icon name="check" size={16} /></td>
        <td>{player.mistakes.length
          ? <div className="report-chips">{player.mistakes.map(term => <WordChip key={term.word} term={term} />)}</div>
          : <span className="report-empty">Chưa ghi nhận</span>}</td>
      </tr>)}</tbody>
    </table>
    <div className="create-actions">
      <button type="button" className="button secondary" onClick={copy}><Icon name="link" /> Sao chép tóm tắt</button>
    </div>
    {copyStatus && <p role="status">{copyStatus}</p>}
    {manualCopy && <textarea ref={copyField} aria-label="Tóm tắt để sao chép" rows={7} readOnly value={text} />}
  </section>
}
