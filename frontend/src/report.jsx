import React, { useEffect, useRef, useState } from 'react'
import { Animal, Icon, participantLabels } from './art.jsx'
import { roomReportText } from './room.js'

const joinedTime = new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit' })

export function TeacherCompletion({ gameName, lessonName, report, room, children }) {
  const wheel = report?.wheel
  const rewards = report?.players.map(player => player.rewards).filter(Boolean) ?? []
  const sum = key => rewards.reduce((total, reward) => total + reward[key], 0)
  const right = wheel?.counts.correct ?? sum('correct')
  const assessed = Boolean(wheel || sum('evaluated'))
  const stats = [
    [wheel ? 'Lượt đã chơi' : 'Câu trong bài', wheel?.totalTurns ?? report?.totalRounds ?? room.totalRounds],
    ...(!wheel && report?.players.length ? [['Lượt tham gia', report.players.reduce((total, player) => total + player.participatedRounds, 0)]] : []),
    ...(assessed ? [['Lượt đúng', right], ['Lượt chưa đúng', wheel?.counts.incorrect ?? sum('evaluated') - right]] : []),
    ...(rewards.length ? [['Tổng điểm của các bé', sum('score')], ['Sao các bé nhận', sum('gameStars')]] : [['Sao của lớp', room.stars]]),
  ]
  return <section className="panel teaching-board teacher-completion" aria-labelledby="teacher-stage-title">
    <header className="teacher-completion-heading">
      <span className="teacher-emblem"><Icon name="check" size={24} /></span>
      <div><h2 id="teacher-stage-title">Đã hoàn thành bài</h2>
        <p>{[gameName, lessonName !== gameName ? lessonName : null].filter(Boolean).join(' · ')}</p></div>
    </header>
    <section className="teacher-completion-overview" aria-label="Tổng quan kết quả">
      <dl>{stats.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    </section>
    {children}
  </section>
}

function WordChip({ term }) {
  return <span className="report-chip">
    <strong lang="en">{term.word}</strong>{term.meaning && <span> · {term.meaning}</span>}
  </span>
}

function ReportPupil({ player, name }) {
  return <>
    <div className="report-player"><span className={'animal-disc ' + player.avatar}><Animal animal={player.avatar} /></span><strong>{name}</strong></div>
    {player.joinedAt && <time dateTime={player.joinedAt}>Vào lúc {joinedTime.format(new Date(player.joinedAt))}</time>}
  </>
}

export function RelayReport({ players, names }) {
  return <section className="panel class-report" aria-labelledby="relay-report-title">
    <header><h2 id="relay-report-title"><Icon name="users" size={22} /> Tổng kết của lớp</h2></header>
    <table><thead><tr><th scope="col">Tên bé</th></tr></thead>
      <tbody>{players.map((player, index) => <tr key={player.id}><th scope="row">
        <ReportPupil player={player} name={names[index]} />
      </th></tr>)}</tbody>
    </table>
  </section>
}

export function ClassReport({ report, gameId, lessonName }) {
  const [copyStatus, setCopyStatus] = useState('')
  const [manualCopy, setManualCopy] = useState(false)
  const copyField = useRef(null)
  const hasHardWords = report.hardWords.length > 0
  const labels = participantLabels(report.players)
  const names = new Map(report.players.map((player, index) => [player.id, labels[index]]))
  const text = roomReportText({ report, lessonName, nameFor: player => names.get(player.id) })
  const titleId = 'report-title-' + gameId

  useEffect(() => {
    if (manualCopy) {
      copyField.current?.focus()
      copyField.current?.select()
    }
  }, [manualCopy])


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
    </div>
    <table>
      <thead><tr><th scope="col">Tên bé</th><th scope="col">Đã tham gia</th><th scope="col">Đúng lần đầu</th><th scope="col">Từ nhầm</th>{report.players.some(player => player.findSummary) && <th scope="col">Kết quả tìm đồ vật</th>}</tr></thead>
      <tbody>{report.players.map(player => <tr key={player.id}>
        <th scope="row">
          <ReportPupil player={player} name={names.get(player.id)} />
        </th>
        <td className="report-participation" data-label="Đã tham gia">{player.participatedRounds}/{report.totalRounds} câu</td>
        <td className="report-score" data-label="Đúng lần đầu">{player.firstCorrect}/{report.totalWords} từ <Icon name="check" size={16} />
          {player.rewards && <small className="report-rewards">{player.rewards.gameStars} sao · {player.rewards.score} điểm · Combo {player.rewards.highestCombo}</small>}
        </td>
        <td data-label="Từ nhầm">{player.mistakes.length
          ? <div className="report-chips">{player.mistakes.map(term => <WordChip key={term.word} term={term} />)}</div>
          : <span className="report-empty">Chưa ghi nhận</span>}</td>
        {report.players.some(item => item.findSummary) && <td data-label="Tìm đồ vật">{player.findSummary && <>
          Đúng {player.findSummary.found} · Sai {player.findSummary.incorrect} · Cô công bố {player.findSummary.revealed} ·
          Chưa xong {player.findSummary.unfinished}</>}</td>}
      </tr>)}</tbody>
    </table>
    <div className="create-actions">
      <button type="button" className="button secondary" onClick={copy}><Icon name="link" /> Sao chép tóm tắt</button>
    </div>
    {copyStatus && <p role="status">{copyStatus}</p>}
    {manualCopy && <textarea ref={copyField} aria-label="Tóm tắt để sao chép" rows={7} readOnly value={text} />}
  </section>
}
