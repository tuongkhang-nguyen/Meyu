import React from 'react'
import { Icon } from './art.jsx'
import { RewardMedal } from './reward-art.jsx'
import { Picture } from './play.jsx'
import { RelayBoard } from './relay.jsx'
import { LuckyWheelSummary } from './lucky-wheel.jsx'
import { SavingsGoal } from './savings-goal.jsx'
import './child-results.css'

function MissedQuestions({ questions, room }) {
  if (!questions.length) return null
  const binary = room.mode === 'TRUE_FALSE'
  const label = value => binary ? String(value) === 'true' ? 'Đúng' : 'Sai' : value
  const imageRoot = '/api/rooms/' + room.code + '/images/'
  return <section className="finish-review" aria-labelledby="finish-review-title">
    <h2 id="finish-review-title"><Icon name="book" /> Cùng cô ôn lại</h2>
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
  const { room, result, relay, rewards } = view
  const missed = result?.missedQuestions ?? []
  const hasReview = Boolean(relay || result?.findSummary || result?.wheel || missed.length)
  const gameStars = rewards?.gameStars
  const score = rewards?.score

  return <section className="student-completion child-page">
    <div className="student-completion-main" data-celebrate={animate || undefined}>
      {animate && <div className="student-completion-confetti" aria-hidden="true">
        {Array.from({ length: 12 }, (_, index) => <i key={index} style={{
          '--x': `${8 + (index * 37) % 85}%`,
          '--y': `${8 + (index * 19) % 62}%`,
          '--delay': `${(index % 4) * 60}ms`,
        }} />)}
      </div>}
      <RewardMedal kind="trophy" className="student-completion-trophy" />
      <h1 lang="en">Great job!</h1>
      <p className="student-completion-message">Con đã hoàn thành trò chơi!</p>
      {(gameStars != null || score != null) && <dl className="student-completion-totals">
        {gameStars != null && <div>
          <dt>Sao trò chơi</dt>
          <dd><RewardMedal />{gameStars}</dd>
        </div>}
        {score != null && <div>
          <dt>Điểm của con</dt>
          <dd>{score}</dd>
        </div>}
        {view.savings && <div>
          <dt>Ví của con</dt>
          <dd><RewardMedal />{view.savings.wallet}</dd>
        </div>}
      </dl>}
      <SavingsGoal savings={view.savings} avatar={view.avatar} />
      <button type="button" className="button primary student-completion-return" onClick={onLobby}>
        <Icon name="arrow" /> Về phòng chờ
      </button>
      <p className="finished-wait">Con ở lại phòng nhé, cô có thể mở trò tiếp theo.</p>
    </div>
    {hasReview && <details className="student-completion-review" key={room.gameId}>
      <summary>Ôn lại cùng cô</summary>
      {relay && <div className="relay-finished-board">
        <RelayBoard relay={relay} imageRoot={'/api/rooms/' + room.code + '/images/'} />
      </div>}
      {result?.findSummary && <p className="find-feedback">Đúng {result.findSummary.found} · Sai {result.findSummary.incorrect} ·
        Cô công bố {result.findSummary.revealed} · Chưa hoàn thành {result.findSummary.unfinished}</p>}
      {result?.wheel ? <LuckyWheelSummary summary={result.wheel} /> : <MissedQuestions questions={missed} room={room} />}
    </details>}
  </section>
}
