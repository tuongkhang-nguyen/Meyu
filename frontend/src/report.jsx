import React, { useEffect, useRef, useState } from 'react'
import { Animal, Icon, participantLabels } from './art.jsx'
import { completedRoundsText, roomReportText } from './room.js'

const joinedTime = new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit' })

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

export function ClassReport({ report, gameId, lessonName, solo = false }) {
  const [copyStatus, setCopyStatus] = useState('')
  const [manualCopy, setManualCopy] = useState(false)
  const copyField = useRef(null)
  const hasHardWords = report.hardWords.length > 0
  const early = Number.isInteger(report.completedRounds)
  const labels = participantLabels(report.players)
  const names = new Map(report.players.map((player, index) => [player.id, labels[index]]))
  const text = roomReportText({ report, lessonName, nameFor: player => names.get(player.id), solo })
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
      <h2 id={titleId}><Icon name="users" size={22} /> {!solo ? 'Tổng kết của lớp'
        : 'Kết quả của ' + (labels.length === 1 ? labels[0] : 'bé')}</h2>
      {early && <p>{completedRoundsText(report)}</p>}
      <p>Cô nhớ lưu tóm tắt trước khi đóng phòng.</p>
    </header>
    <div className="report-hard">
      <h3>{solo ? 'Từ cần ôn' : 'Từ khó của cả lớp'}</h3>
      {hasHardWords ? <ul>{report.hardWords.slice(0, 3).map(({ term, mistakenPlayers }) => <li key={term.word}>
        <WordChip term={term} /><span>{mistakenPlayers > 0 ? solo ? 'Bé nhầm lần đầu' : mistakenPlayers + ' bé nhầm' : 'Cần thêm lượt luyện'}</span>
      </li>)}</ul> : <p>{early ? 'Chưa ghi nhận từ khó.' : (solo ? 'Bé' : 'Cả lớp') + ' đã vượt qua mọi từ.'}</p>}
    </div>
    <div className="report-table-scroll" tabIndex={0} role="region" aria-label={solo ? 'Bảng kết quả của bé' : 'Bảng kết quả của lớp'}>
    <table>
      <thead><tr><th scope="col">Tên bé</th><th scope="col">Đã tham gia</th><th scope="col">Đúng lần đầu</th><th scope="col">Từ nhầm</th>{report.players.some(player => player.findSummary) && <th scope="col">Kết quả tìm đồ vật</th>}</tr></thead>
      <tbody>{report.players.map(player => <tr key={player.id}>
        <th scope="row">
          <ReportPupil player={player} name={names.get(player.id)} />
        </th>
        <td className="report-participation">{player.participatedRounds}{early ? '' : '/' + report.totalRounds} câu</td>
        <td className="report-score">{player.firstCorrect}{early ? '' : '/' + report.totalWords} từ <Icon name="check" size={16} />
          {player.rewards && <small className="report-rewards">{player.rewards.gameStars} sao · {player.rewards.score} điểm · Combo {player.rewards.highestCombo}</small>}
        </td>
        <td>{player.mistakes.length
          ? <div className="report-chips">{player.mistakes.map(term => <WordChip key={term.word} term={term} />)}</div>
          : <span className="report-empty">Chưa ghi nhận</span>}</td>
        {report.players.some(item => item.findSummary) && <td>{player.findSummary && <>
          Đúng {player.findSummary.found} · Sai {player.findSummary.incorrect} · Cô công bố {player.findSummary.revealed} ·
          Chưa xong {player.findSummary.unfinished}</>}</td>}
      </tr>)}</tbody>
    </table>
    </div>
    <div className="create-actions">
      <button type="button" className="button secondary" onClick={copy}><Icon name="link" /> Sao chép tóm tắt</button>
    </div>
    {copyStatus && <p role="status">{copyStatus}</p>}
    {manualCopy && <textarea ref={copyField} aria-label="Tóm tắt để sao chép" rows={7} readOnly value={text} />}
  </section>
}
