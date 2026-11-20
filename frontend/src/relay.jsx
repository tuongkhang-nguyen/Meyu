import React, { useState } from 'react'
import { Animal, EarnedStars, Icon, participantName, Stars } from './art.jsx'
import { useGameAudio } from './audio.jsx'
import { Picture } from './play.jsx'
import { useRoundTiming } from './useRoundTiming.js'
import './relay.css'

export function RelayBoard({ relay, imageRoot, place, disabled, pendingChoice }) {
  const Slot = place ? 'button' : 'div'
  return <div className="relay-board" role="group" aria-label="Vườn đèn chung">
    {relay.slots.map(({ id, anchor, placed }) => <Slot className={'relay-slot' + (place ? ' relay-target' : '')} key={id}
      {...(place && { type: 'button', disabled, 'aria-label': 'Đặt cạnh ' + anchor.word, onClick: () => place(id) })}>
      <span className="relay-anchor" role="img" aria-label={anchor.word}>
        <Picture picture={anchor.picture} imageRoot={imageRoot} lamp />
      </span>
      <span className="relay-placed">
        {placed.map(tile => <span key={tile.word} className="relay-lit" role="img" aria-label={tile.word}>
          <Picture picture={tile.picture} imageRoot={imageRoot} lamp />
          <Icon name="check" size={16} />
        </span>)}
      </span>
      {place && <span className="relay-slot-action">
        <Icon name={pendingChoice === id ? 'wait' : 'plus'} />
      </span>}
    </Slot>)}
  </div>
}

export function RelayChild({ view, choose, connected, pendingChoice, liveReveal }) {
  const { room, round, relay } = view
  const { stage, finder, receiver, carried, canAct } = relay
  const imageRoot = '/api/rooms/' + room.code + '/images/'
  const phase = useRoundTiming(room.timing)
  const { startEffects, playEffect } = useGameAudio()
  const [mistake, setMistake] = useState(null)
  const active = stage === 'PLACE' || stage === 'READY' ? receiver : finder
  const showPartner = active && stage !== 'PLACED' && !(active.avatar === view.avatar && active.name === participantName(view))
  const unlocked = phase === 'choosing'
  const title = {
    WAITING: 'Đợi thêm một bạn nhé!',
    FIND: canAct ? unlocked ? 'Con tìm hình nhé!' : 'Nghe cô nhé!' : 'Đến lượt bạn tìm hình',
    READY: 'Hình đã vào giỏ!',
    PLACE: canAct ? 'Con đặt hình nhé!' : 'Đến lượt bạn đặt hình',
    PLACED: 'Hai bạn thắp đèn rồi!',
  }[stage]
  const wrongHere = mistake?.stage === stage && mistake.attempt === round.attemptId
  const blocked = !connected || Boolean(pendingChoice)
  async function act(choice) {
    setMistake(null)
    startEffects('tap')
    const result = await choose(choice)
    if (result?.error?.code === 'RELAY_TRY_AGAIN') {
      setMistake({ stage, attempt: round.attemptId })
      playEffect('soft')
    }
  }
  return <section className="child-page play-board relay-play">
    <div className="round-progress">
      <span>Lượt {round.number}/{room.totalRounds}</span>
      <Stars count={room.stars} total={room.totalRounds} compact animate={Boolean(liveReveal?.earnedStar)} />
    </div>
    <div className="relay-cue" data-active={canAct}>
      {showPartner && <span className={'question-mascot ' + active.avatar} aria-hidden="true">
        <Animal animal={active.avatar} />
      </span>}
      <div>
        <h1><Icon name={canAct ? (unlocked ? 'hand' : 'ear') : 'wait'} size={22} /> {title}</h1>
        {showPartner && <p>{active.name}</p>}
      </div>
    </div>
    {stage === 'FIND' && phase !== 'question' && <div className="option-grid two-options vocabulary-options choices-enter">
      {round.options.map((choice, index) => <div className="play-option" key={choice} style={{ '--choice-order': index }}>
        <button type="button" className="animal-button" disabled={blocked || !unlocked || !canAct}
          aria-label={'Hình ' + (index + 1)} onClick={() => act(choice)}>
          <Picture picture={round.pictures[choice]} imageRoot={imageRoot} lamp />
          {pendingChoice === choice && <span aria-hidden="true" className="tile-badge sending"><Icon name="wait" /></span>}
        </button>
      </div>)}
    </div>}
    {carried && <div className="relay-carry" role="img" aria-label={carried.word + ' trong giỏ'}>
      <Picture picture={carried.picture} imageRoot={imageRoot} lamp />
    </div>}
    <p role="status" className="relay-feedback">{wrongHere ? <>
      <Icon name="heart" /> {stage === 'PLACE' ? 'Thử chỗ bên kia nhé!' : 'Thử một hình khác nhé!'}
    </> : stage === 'READY' ? 'Chờ cô trao lượt nhé!' : stage === 'PLACED' ? 'Chờ cô mở lượt tiếp theo nhé!' : null}</p>
    <RelayBoard relay={relay} imageRoot={imageRoot} place={stage === 'PLACE' && canAct ? act : null}
      disabled={blocked} pendingChoice={pendingChoice} />
  </section>
}

export function RelayTeacherRound({ view, imageRoot, stageTitle, stage: lessonStage }) {
  const { relay, room, round } = view
  const { stage, finder, receiver } = relay
  return <>
    <div className="teacher-round-meta">
      <h2 id="teacher-stage-title" ref={stageTitle} tabIndex={-1}>Tiếp sức thắp đèn</h2>
      <div className="teacher-round-index"><span>Câu {round.number}/{room.totalRounds}</span>{lessonStage}</div>
      <EarnedStars count={room.stars} total={room.totalRounds} />
    </div>
    {(stage === 'FIND' || stage === 'PLACE') && <div className="teacher-prompt">
      <p className="reading-label"><Icon name="book" /> Câu cô đọc qua Meet</p>
      <p className="prompt" lang="en">
        {(stage === 'PLACE' ? receiver.name : finder.name) + ', ' + view.prompt}
      </p>
    </div>}
    <RelayBoard relay={relay} imageRoot={imageRoot} />
  </>
}

export function RelayTeacherControls({ view, blocked, pendingCommand, command, observe }) {
  const { relay, room, round } = view
  const { stage, finder, receiver } = relay
  const status = {
    WAITING: 'Đang chờ đủ hai bé.',
    FIND: finder?.name + ' đang tìm hình.',
    READY: finder?.name + ' đã tìm đúng. Trao lượt cho ' + receiver?.name + '.',
    PLACE: receiver?.name + ' đang đặt hình.',
    PLACED: 'Hai bé đã thắp thêm một đèn.',
  }[stage]
  return <section className="round-control teacher-livebar relay-control" aria-label="Điều khiển lượt tiếp sức">
      <strong className="round-control-status" role="status">{status}</strong>
      <div className="round-control-actions">
        {observe}
        {stage === 'READY' && <button type="button" className="button primary round-primary" disabled={blocked}
          onClick={() => command('RELAY_HANDOFF')}>
          <Icon name="arrow" /> {pendingCommand === 'RELAY_HANDOFF' ? 'Đang trao lượt…' : 'Trao lượt'}
        </button>}
        {stage === 'PLACED' && <button type="button" className="button primary round-primary" disabled={blocked} onClick={() => command('NEXT')}>
          <Icon name="arrow" /> {pendingCommand === 'NEXT' ? 'Đang chuyển lượt…' : round.number === room.totalRounds ? 'Hoàn thành bài' : 'Lượt tiếp theo'}
        </button>}
      </div>
      {stage !== 'PLACED' && <div className="teacher-round-secondary">
        <button type="button" className="button quiet danger-action" disabled={blocked} onClick={() => command('SKIP_ROUND')}>
          <Icon name="arrow" size={18} /> {pendingCommand === 'SKIP_ROUND' ? 'Đang bỏ qua lượt…' : 'Bỏ qua lượt'}
        </button>
      </div>}
  </section>
}
