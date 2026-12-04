import React from 'react'
import { Animal, Farm, Garden, Icon, participantName, Stars } from './art.jsx'
import { RewardSummary } from './rewards.jsx'
import { Picture } from './play.jsx'
import { RelayBoard } from './relay.jsx'
import { LuckyWheelSummary } from './lucky-wheel.jsx'

function MissedQuestions({ questions, room }) {
  if (!questions.length) return null
  const binary = room.mode === 'TRUE_FALSE'
  const label = value => binary ? value === 'true' ? 'Đúng' : 'Sai' : value
  const imageRoot = '/api/rooms/' + room.code + '/images/'
  return <section className="finish-review" aria-labelledby="finish-review-title">
    <h2 id="finish-review-title"><Icon name="book" /> Các câu con làm sai</h2>
    <ol>
      {questions.map(question => <li key={question.number}>
        <div className="missed-question">
          {question.picture && <span className="missed-picture"><Picture picture={question.picture} imageRoot={imageRoot} label="Hình gợi ý" /></span>}
          <div>
            <h3>Câu {question.number}</h3>
            {question.prompt && <p lang={room.mode === 'MEANING_WORD' ? 'vi' : 'en'}>{question.prompt}</p>}
          </div>
        </div>
        <dl className="missed-answers">
          {question.choice && <div><dt>Con chọn</dt><dd lang={binary ? 'vi' : 'en'}>{label(question.choice)}</dd></div>}
          <div><dt>{room.mode === 'SAY_IT' ? 'Từ luyện nói' : 'Đáp án đúng'}</dt>
            <dd lang={binary ? 'vi' : 'en'}>{label(question.answer)}</dd></div>
        </dl>
      </li>)}
    </ol>
  </section>
}

export function ChildResults({ view, animate, onLobby }) {
  const { room, avatar, result, relay } = view
  const garden = room.mode !== 'FARM'
  return <section className={'finished child-page' + (animate ? ' finish-live' : '')}>
    <div className="finish-hero">
      <div className="finish-scene">
        {garden ? <Garden mascot={avatar} celebrate /> : <>
          <Farm open />
          {avatar && <span className={'farm-finish-avatar ' + avatar} aria-hidden="true">
            <Animal animal={avatar} className="finish-mascot" />
          </span>}
        </>}
      </div>
      <div className="finish-body">
        <h1>Cả lớp đã học xong!</h1>
        <RewardSummary rewards={view.rewards} detailsOnly
          completed={(view.rewards?.evaluated ?? 0) + (result?.wheel?.counts?.completed ?? 0)} />
        {relay && <div className="relay-finished-board">
          <RelayBoard relay={relay} imageRoot={'/api/rooms/' + room.code + '/images/'} />
        </div>}
        <button type="button" className="button primary finish-return" onClick={onLobby}><Icon name="arrow" /> Về phòng chờ</button>
        <p className="finished-wait">Con ở lại phòng nhé, cô có thể mở trò tiếp theo.</p>
      </div>
    </div>
    {result?.findSummary && <p className="find-feedback">Đúng {result.findSummary.found} · Sai {result.findSummary.incorrect} ·
      Cô công bố {result.findSummary.revealed} · Chưa hoàn thành {result.findSummary.unfinished}</p>}
    {result?.wheel ? <LuckyWheelSummary summary={result.wheel} /> : <MissedQuestions questions={result?.missedQuestions ?? []} room={room} />}
  </section>
}
