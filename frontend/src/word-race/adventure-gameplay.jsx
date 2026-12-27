import React, { useEffect, useId, useRef, useState } from 'react'
import { SpeakerButton, useGameAudio } from '../audio.jsx'
import { loadLocalEffect, playLocalEffect, playTone } from '../audio-effects.js'
import { QuestMascot } from '../mascot.jsx'
import { AdventureIcon } from './adventure-icons.jsx'
import { AdventureKart } from './adventure-kart.jsx'
import { AdventureScene } from './adventure-scene.jsx'
import { adventureArt, adventureMilestones, preloadAdventureArt, projectRoad } from './adventure-world.js'
import { useRaceMusic } from './race-audio.js'
import { useSoundSettings } from '../sound-settings.js'
import { RaceQuestion, raceInstructions } from './race-question.jsx'
import { raceTypes } from './race-options.jsx'
import { createFeedbackLines } from '../mascot-dialogue.js'
import { useReducedMotion } from '../use-reduced-motion.js'

function Meter({ icon, label, value, warning }) {
  return <div className="adventure-meter" data-meter={icon} data-warning={warning || undefined}>
    <AdventureIcon name={icon} />
    <div className="adventure-meter-reading">
      <span>{label} <strong>{value}%</strong></span>
      <div className="adventure-meter-track" style={{ '--meter-fraction': value / 100 }}>
        <progress aria-label={label} value={value} max={100} />
        <span aria-hidden="true" />
      </div>
    </div>
  </div>
}

function ServiceArt({ repair, avatar, animation, complete, progress, mood }) {
  const animateService = animation != null
  return <div className="adventure-service-art" data-repair={repair || undefined} data-serviced={complete || undefined}
    data-service-progress={animateService || undefined} style={{ '--service-dust': 1 - progress }} aria-hidden="true">
    <img src={`${adventureArt}${repair ? 'repair' : 'fuel'}-station.webp`} alt="" width="1152" height="864" />
    {!repair && animateService && <svg key={animation} className="adventure-service-tools" viewBox="0 0 400 300">
      <path className="adventure-pump-light" d="M87 122h18v11H87Z" />
      <path className="adventure-hose" d="M121 140C109 198 137 229 188 222S240 201 276 230" />
      <path className="adventure-hose-surge" d="M121 140C109 198 137 229 188 222S240 201 276 230" pathLength="100" />
      <path d="m121 140-3 10m147 76 11 4" fill="none" stroke="#ffc977" strokeWidth="4.5" strokeLinecap="round" />
    </svg>}
    <div className="adventure-service-kart"><AdventureKart avatar={avatar} rear />{repair && <span className="adventure-service-dust" />}</div>
    {mood && <QuestMascot className="adventure-station-coach" variant="inline" expression={mood[0]} animation="none" speechBubble={false} alt="">
      <strong role="status"><span lang="en">{mood[1]}</span>{mood[2] && ' ' + mood[2]}</strong>
    </QuestMascot>}
    {animateService && <div key={animation} className="adventure-service-fx">
      {repair && <><div className="adventure-service-wheel" /><div className="adventure-service-wrench"><AdventureIcon name="condition" /></div></>}
      <span /><span /><span />
    </div>}
  </div>
}

const feedbackLine = createFeedbackLines()

function StationQuestion({ view, choose, blocked, pendingChoice, onListeningChange }) {
  const { room, round } = view
  const teacher = view.role === 'teacher'
  const type = room.race.questionType
  const revealed = room.state === 'ROUND_REVEALED'
  const [optimisticChoice, setOptimisticChoice] = useState(null)
  const queue = useRef({ alive: true, sending: false, next: null })
  const serverChoice = view.selection ?? view.players?.[0]?.selection
  const selected = revealed ? serverChoice : optimisticChoice ?? pendingChoice ?? serverChoice
  useEffect(() => {
    const pending = queue.current
    pending.alive = true
    return () => { pending.alive = false }
  }, [])

  async function select(choice) {
    const pending = queue.current
    if (choice === selected) return
    pending.next = choice
    setOptimisticChoice(choice)
    if (pending.sending) return
    pending.sending = true
    try {
      // Send in click order so a slower response can never overwrite a newer choice.
      while (pending.alive && pending.next != null) {
        const next = pending.next
        pending.next = null
        const response = await choose(next)
        if (response?.view?.room.state !== 'ROUND_OPEN') break
      }
    } finally {
      pending.sending = false
      pending.next = null
      if (pending.alive) setOptimisticChoice(null)
    }
  }

  return <RaceQuestion {...{ type, round, revealed, onListeningChange }} choose={choose ? select : undefined}
    imageRoot={`/api/rooms/${room.code}/images/`} selected={selected}
    answer={view.answer} revealedText={room.race.revealedText}
    teacherPrompt={teacher && type === 'LISTEN_PICTURE' ? view.prompt : undefined}
    listeningUrl={choose && type === 'LISTEN_PICTURE' ? `/api/rooms/${room.code}/word-race/audio/${room.gameId}/${round.attemptId}` : undefined}
    blocked={blocked} chosenMark={false} />
}

function ServiceStation({ view, adventure, avatar, choose, blocked, pendingChoice, onListeningChange, titleRef, heading, connected, minimalMotion }) {
  const { room, round } = view
  const teacher = view.role === 'teacher'
  const repair = adventure.service === 'REPAIR'
  const complete = adventure.telemetry.phase === 'STATION_COMPLETE'
  const revealed = room.state === 'ROUND_REVEALED'
  const type = room.race.questionType
  const progress = adventure.stationAnswered / adventure.stationSize
  const resource = repair ? 'Sửa xe' : 'Tiếp nhiên liệu'
  const pupil = teacher ? view.players.find(player => player.id === room.race.pupilId) : view
  const mood = complete ? ['celebrating', 'Ready to go!'] : revealed && pupil?.correct === true
    ? ['thumbs-up', round?.review && !adventure.hint ? 'You remembered it!' : 'Great job!'] : revealed && pupil?.correct === false
      ? ['encouraging', 'Let’s try together!'] : ['happy', repair ? "Let's fix our car!" : "Let's fill up the tank!"]
  const feedback = complete ? 'station-complete' : !revealed || pupil?.correct == null ? null
    : !pupil.correct ? 'station-incorrect' : round?.review && !adventure.hint ? 'station-remembered' : 'station-correct'
  const line = feedback && feedbackLine(feedback, complete ? room.gameId + adventure.completedStations : round?.attemptId, { name: pupil?.name })
  const [serviceAnimation, setServiceAnimation] = useState(null)
  const previous = useRef(null)
  useEffect(() => {
    const before = previous.current
    previous.current = { connected, answered: adventure.stationAnswered }
    if (before?.connected && connected && !minimalMotion && adventure.stationAnswered > before.answered) {
      setServiceAnimation(adventure.stationAnswered)
    } else if (!connected) setServiceAnimation(null)
  }, [adventure.stationAnswered, connected, minimalMotion])
  return <section className="adventure-station" data-pointer-board={repair ? 'board:repair' : 'board:fuel'} data-service={repair ? 'repair' : 'fuel'}>
    <div className="adventure-service">
      <div className="adventure-service-heading">
        <h2 id={heading} ref={titleRef} tabIndex={-1}>{repair ? 'Xưởng sửa xe' : 'Trạm tiếp nhiên liệu'}</h2>
        <span>Trạm {complete ? adventure.completedStations : adventure.completedStations + 1}/{adventure.stations}</span>
      </div>
      <ServiceArt {...{ repair, avatar, complete, progress }} mood={teacher ? null : line ? [mood[0], line.cheer, line.text] : mood}
        animation={serviceAnimation === adventure.stationAnswered ? serviceAnimation : null} />
      <Meter icon={repair ? 'condition' : 'fuel'} label={resource} value={Math.round(100 * progress)} />
    </div>
    {round && <div className="wr-question adventure-question">
      <h3>{raceTypes[type]} <small>{round.review ? teacher ? 'Ôn lại' : 'Thử thách thêm' : `Câu ${round.number}/${room.totalRounds}`}</small></h3>
      {teacher && room.race.smartReview?.active && <small>Dạng trước {raceTypes[room.race.smartReview.active.originalType]}</small>}
      {adventure.hint && !revealed && <p role="status">Nghe cô gợi ý rồi {raceInstructions[type]?.toLowerCase() ?? 'thử chọn đáp án nhé!'}</p>}
      {teacher && view.prompt && <div className="adventure-teacher-prompt" data-pointer-block="">
        {type !== 'LISTEN_PICTURE' && <span lang="en">{view.prompt}</span>}
        <SpeakerButton text={view.prompt} label="Phát âm mẫu" />
      </div>}
      <StationQuestion key={round.attemptId} {...{ view, choose, blocked, pendingChoice, onListeningChange }} />
    </div>}
    {complete && <div className="adventure-station-ready" role="status"><AdventureIcon name="check" />
      <strong>{repair ? 'Đã sửa xe!' : 'Đã nạp nhiên liệu!'}</strong></div>}
  </section>
}

export function AdventureControls({ view, command, reveal, blocked }) {
  const { room, round } = view
  const { telemetry, completedStations, stations, stationSize, stationAnswered, hint } = room.race.adventure
  const { phase, paused, waiting, lane } = telemetry
  const review = room.race.smartReview
  const revealed = room.state === 'ROUND_REVEALED'
  const hasAnswer = room.submittedCount > 0
  const pauseable = ['COUNTDOWN', 'DRIVING', 'STATION_WARNING', 'STATION_APPROACH', 'DEPARTING', 'STATION_COMPLETE', 'FINISHING'].includes(phase)
  return <div className="teacher-actions adventure-teacher-actions">
    {Boolean(review?.pending || review?.reviewed) && <small>Cần ôn {review.pending} · Đã ôn {review.reviewed}</small>}
    {round ? <>
      {!revealed ? <>
        {!hasAnswer && <small role="status">Bé chưa chọn đáp án</small>}
        <button className={'button ' + (hasAnswer ? 'primary' : 'secondary')} type="button" disabled={blocked} onClick={reveal}>Công bố đáp án</button>
        <button className="button secondary" type="button" disabled={blocked || hint} onClick={() => command('RACE_HINT')}>Gợi ý</button>
        {round.review ? <button className="button secondary" type="button" disabled={blocked}
          onClick={() => command('SKIP_ROUND')}>Bỏ qua ôn tập</button>
          : <button className="button secondary" type="button" disabled={blocked || !hasAnswer || !room.race.adventure.retryAvailable}
            onClick={() => command('RETRY')}>Cho bé thử lại</button>}
      </> : <>
        {round.review && !view.roundPassed && <button className="button secondary" type="button" disabled={blocked}
          onClick={() => command('RACE_ASSIST')}>Đã hỗ trợ bé</button>}
        {round.review || view.roundPassed ? <button className="button primary" type="button" disabled={blocked} onClick={() => command('NEXT')}>
          {round.review ? 'Tiếp tục hành trình' : stationAnswered < stationSize ? 'Câu tiếp theo tại trạm'
            : review?.pending && completedStations + 1 > 1 ? 'Tiếp tục' : 'Tiếp tục hành trình'}
        </button> : <button className="button primary" type="button" disabled={blocked}
          onClick={() => command('RACE_ASSIST')}>Cùng bé thử lại</button>}
      </>}
    </> : <>
      {phase === 'DRIVING' && <span>Làn {lane + 1}/3</span>}
      {pauseable && <button className="button secondary" type="button" disabled={blocked}
        data-quick-active={paused || undefined} onClick={() => command(paused ? 'RACE_RESUME' : 'RACE_PAUSE')}>{paused ? 'Tiếp tục' : 'Tạm dừng'}</button>}
      {phase === 'DRIVING' && completedStations < stations && <button className="button primary" type="button"
        disabled={blocked || paused || waiting || room.race.adventure.telemetry.roadEvent?.crossing?.stationPending}
        onClick={() => command('RACE_STATION', { roundId: String(completedStations) })}>Ghé trạm ngay</button>}
    </>}
    <button className="button quiet" type="button" disabled={blocked} onClick={() => command('RACE_FINISH')}>Kết thúc cuộc đua</button>
  </div>
}

function AdventureSummary({ adventure, rewards, total, percent }) {
  const count = outcome => adventure.learning.filter(value => value === outcome).length
  return <dl className="wr-summary adventure-summary">
    <div><dt>Quãng đường</dt><dd>{percent}%</dd></div>
    <div><dt>Xu đường đua</dt><dd>{adventure.telemetry.stars}</dd></div>
    <div><dt>Trạm hoàn thành</dt><dd>{adventure.completedStations}/{adventure.stations}</dd></div>
    <div><dt>Đúng lần đầu</dt><dd>{count('FIRST_CORRECT')}/{total}</dd></div>
    <div><dt>Có hỗ trợ</dt><dd>{count('ASSISTED')}</dd></div>
    <div><dt>Chưa đúng</dt><dd>{count('INCORRECT')}</dd></div>
    <div><dt>Bỏ qua</dt><dd>{count('SKIPPED')}</dd></div>
    <div><dt>Chưa hoàn thành</dt><dd>{total - adventure.learning.length}</dd></div>
    <div><dt>Điểm học tập</dt><dd>{rewards?.score ?? 0}</dd></div>
    <div><dt>Sao học tập</dt><dd>{rewards?.gameStars ?? 0}</dd></div>
  </dl>
}

function SmartReviewSummary({ review }) {
  const results = { CORRECT: 'Đúng', INCORRECT: 'Chưa đúng', SKIPPED: 'Đã bỏ qua' }
  return <div>
    <h3>Kết quả ôn tập theo nội dung</h3>
    <dl className="wr-summary adventure-summary">
      <div><dt>Đúng lần đầu</dt><dd>{review.firstCorrect}</dd></div>
      <div><dt>Đúng sau ôn tập</dt><dd>{review.correctAfterReview}</dd></div>
      <div><dt>Có hỗ trợ</dt><dd>{review.assisted}</dd></div>
      <div><dt>Cần luyện thêm</dt><dd>{review.needsPractice}</dd></div>
    </dl>
    {review.practice.length > 0 && <ul>{review.practice.map((target, index) => <li key={index}>
      <strong lang="en">{target.content}</strong> · {raceTypes[target.originalType]}
      {target.reviewType && ` → ${raceTypes[target.reviewType]} · ${results[target.reviewResult] ?? 'Chưa kiểm tra'}`}
      {target.status === 'ASSISTED' && ' · Có hỗ trợ'}
    </li>)}</ul>}
  </div>
}

const countdownClip = '/audio/word-race/sfx/countdown.mp3'

export function AdventureGameplay({ view, connected, choose, steer, pendingChoice, titleRef, liveFinish, onLobby, studentViewport }) {
  const { room, round } = view
  const { adventure } = room.race
  const { telemetry } = adventure
  const { phase, phaseMs, lane, fuel, condition, paused, waiting, impactId, pickup } = telemetry
  const teacher = view.role === 'teacher'
  const pupil = teacher ? view.players.find(player => player.id === room.race.pupilId) : view
  const id = useId()
  const heading = teacher ? 'teacher-stage-title' : id
  const { muted } = useGameAudio()
  const { music: musicEnabled } = useSoundSettings()
  const [listening, setListening] = useState(false)
  const [effect, setEffect] = useState(null)
  const [roadPickups, setRoadPickups] = useState([])
  const [milestone, setMilestone] = useState(null)
  const [requestedLane, setRequestedLane] = useState(null)
  const steeringTarget = useRef(null)
  const reached = useRef(new Set())
  const previous = useRef(null)
  const board = useRef(null)
  const road = useRef(null)
  const pickupTone = useRef(null)
  const countdownPlayed = useRef(false)
  const station = Boolean(round) || phase === 'STATION_COMPLETE'
  const summary = phase === 'SUMMARY'
  const fitDrivingViewport = studentViewport && !station && !summary
  const canDrive = Boolean(steer && connected && !waiting && !paused && phase === 'DRIVING' && telemetry.roadEvent?.crossing?.steering !== false)
  const liveLink = connected && (!choose || Boolean(steer))
  const minimalMotion = useReducedMotion(room.appearance?.reduceMotion)
  const percent = Math.floor(room.race.progress * 100)
  const musicPhase = summary ? 'summary' : phase === 'COUNTDOWN' ? 'countdown' : phase === 'FINISHING' ? 'finish'
    : station || paused || waiting ? 'answering' : telemetry.nitro ? 'nitro' : 'driving'
  const music = useRaceMusic({ enabled: Boolean(choose) && !teacher && !muted && musicEnabled, phase: musicPhase,
    teacherSpeaking: room.teacherSpeaking, listening })
  const countdownSound = music.allowed && connected && phase === 'COUNTDOWN' && !paused && !waiting && !room.teacherSpeaking
  const pickupSound = music.allowed && Boolean(steer) && connected && !paused && !waiting && !room.teacherSpeaking && !listening
  const treasureOpening = telemetry.roadEvent?.opening
  const effects = [effect, ...roadPickups].filter(item => item && (item.eventId == null || item.eventId === telemetry.roadEvent?.id))
  useEffect(preloadAdventureArt, [])
  useEffect(() => { if (music.allowed) loadLocalEffect(countdownClip).catch(() => {}) }, [music.allowed])
  useEffect(() => {
    if (countdownSound && phaseMs < 500 && !countdownPlayed.current) {
      countdownPlayed.current = true
      return playLocalEffect(countdownClip, .12)
    }
  }, [countdownSound])
  useEffect(() => {
    if (pickupSound) return () => pickupTone.current?.()
  }, [pickupSound])

  useEffect(() => {
    const before = previous.current
    const now = performance.now()
    previous.current = { liveLink, waiting, impactId, pickup, finish: telemetry.finish, distance: telemetry.distance, now }
    const live = liveLink && !waiting && before?.liveLink && !before.waiting && now - before.now < 1200
    for (const [index, mark] of adventureMilestones.entries()) {
      if (telemetry.distance < telemetry.finish * mark || reached.current.has(index)) continue
      reached.current.add(index)
      if (live && !station && !summary && telemetry.finish === before.finish && before.distance < telemetry.finish * mark) setMilestone(index)
    }
    if (!live || paused || (phase !== 'DRIVING' && phase !== 'STATION_APPROACH')) return
    if (before.impactId !== impactId) {
      if (!minimalMotion) setEffect({ kind: 'impact', id: impactId, object: telemetry.impact, lane })
    } else if (pickup && before.pickup?.id !== pickup.id) {
      const treasure = treasureOpening?.objectId === pickup.id
      if (pickupSound && pickup.eventId != null) {
        pickupTone.current?.()
        pickupTone.current = playTone(treasure ? 760 : pickup.kind === 'STAR' ? 650 + (Math.abs(pickup.id) % 5) * 35 : 415,
          treasure ? .19 : .12, .019, undefined, true)
      }
      if (minimalMotion) return
      const kind = { STAR: 'star', MINI_FUEL: 'fuel', NITRO: treasure ? 'nitro' : null }[pickup.kind]
      if (!kind || !road.current) return
      const field = kind === 'star' ? '[data-counter=star]' : `[data-meter=${kind === 'nitro' ? 'race' : kind}]`
      const goal = board.current.querySelector(field)?.getBoundingClientRect()
      if (!goal) return
      const bounds = road.current.getBoundingClientRect()
      const point = pickup.eventId == null ? { x: .5 + (pickup.lane - 1) * .28, y: .82 }
        : projectRoad(telemetry.distance, pickup.lane, pickup.distance - telemetry.distance)
      const y = pickup.eventId == null ? point.y : point.y - .16
      const flight = { kind, id: pickup.id, eventId: pickup.eventId, amount: pickup.amount, treasure, x: point.x,
        y: pickup.eventId == null ? null : y,
        dx: goal.left + goal.width / 2 - (bounds.left + bounds.width * point.x),
        dy: goal.top + goal.height / 2 - (bounds.top + bounds.height * y) }
      if (pickup.eventId == null) setEffect(flight)
      else setRoadPickups(current => [...current.filter(item => item.eventId === pickup.eventId).slice(-2), flight])
    }
  }, [liveLink, waiting, paused, impactId, pickup, pickupSound, treasureOpening, lane, phase, station, summary, minimalMotion, telemetry.impact, telemetry.distance, telemetry.finish])

  useEffect(() => {
    if (!requestedLane) return
    if (!canDrive) {
      steeringTarget.current = null
      setRequestedLane(null)
      return
    }
    const timer = setTimeout(() => {
      if (steeringTarget.current !== requestedLane) return
      steeringTarget.current = null
      setRequestedLane(null)
    }, 500)
    return () => clearTimeout(timer)
  }, [requestedLane, canDrive])

  function changeLane(next) {
    if (!canDrive || next < 0 || next > 2 || next === (steeringTarget.current?.lane ?? lane)) return
    const target = { lane: next }
    steeringTarget.current = target
    steer(next)
    setRequestedLane(target)
  }

  useEffect(() => {
    if (!canDrive) return
    function keys(event) {
      const direction = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
      if (!direction || event.repeat || event.altKey || event.ctrlKey || event.metaKey ||
          (event.target !== document.body && !board.current?.contains(event.target))) return
      event.preventDefault()
      changeLane((steeringTarget.current?.lane ?? lane) + direction)
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  }, [canDrive, lane, steer])

  const lowFuel = fuel <= 25
  const lowCondition = condition <= 25
  const entry = telemetry.entry?.type
  const serviceAlert = phase === 'STATION_WARNING' ? {
    icon: entry === 'REPAIR' ? 'condition' : 'fuel',
    label: entry === 'REPAIR' ? 'Xe cần sửa rồi!' : lowFuel ? 'Sắp hết nhiên liệu!' : 'Ghé trạm xăng nhé!',
  } : null
  let title = 'Đua xe phiêu lưu'
  if (paused) title = 'Đang tạm dừng'
  else if (waiting || !connected) title = 'Đang chờ kết nối'
  else if (serviceAlert) title = 'Chuẩn bị ghé trạm'
  else if (phase === 'STATION_APPROACH') title = entry === 'REPAIR' ? 'Đang vào trạm sửa xe' : 'Đang vào trạm tiếp nhiên liệu'
  else if (phase === 'DEPARTING') title = 'Lên đường nào!'
  else if (phase === 'FINISHING') title = 'Về đích!'
  else if (phase === 'COUNTDOWN') title = 'Sẵn sàng'

  return <div className="wr-live adventure-race" ref={board} data-adventure-phase={phase}
    data-fit-driving={fitDrivingViewport || undefined}
    data-adventure-frozen={paused || waiting || !connected || undefined}>
    <div className="adventure-hud">
      <Meter icon="fuel" label="Nhiên liệu" value={Math.ceil(fuel)} warning={fuel <= 25} />
      <Meter icon="condition" label="Tình trạng xe" value={condition} warning={lowCondition} />
      <Meter icon="race" label="Đường đua" value={percent} />
      <span className="adventure-counter" data-counter="star"><AdventureIcon name="coin" /><span>Xu đường đua <strong>{telemetry.stars}</strong></span></span>
      <span className="adventure-counter" data-counter="station"><AdventureIcon name="station" /><span>Trạm <strong>{adventure.completedStations}/{adventure.stations}</strong></span></span>
      {station && pupil?.rewards && <span className="adventure-learning-stars">{pupil.rewards.gameStars} sao học tập</span>}
    </div>
    {summary ? <section className="adventure-finish">
      <h2 id={heading} ref={titleRef} tabIndex={-1}>{adventure.complete ? 'Con đã về đích!' : 'Cuộc đua đã kết thúc'}</h2>
      {!teacher && <QuestMascot variant="inline" expression={adventure.complete ? 'celebrating' : 'thumbs-up'}
        animation={adventure.complete && liveFinish && !minimalMotion ? 'celebrate' : undefined} speechBubble={false} alt="" />}
      <AdventureSummary {...{ adventure, percent }} rewards={pupil?.rewards} total={room.totalRounds} />
      {teacher && room.race.smartReview && <SmartReviewSummary review={room.race.smartReview} />}
      {onLobby && <button type="button" className="button secondary" onClick={onLobby}>Về phòng chờ</button>}
    </section> : station ? <ServiceStation {...{ view, adventure, choose, pendingChoice, titleRef, heading, connected, minimalMotion }}
      avatar={pupil?.avatar} blocked={!connected || waiting || room.teacherSpeaking} onListeningChange={setListening} />
      : <>
        <div className="adventure-road-wrap" ref={road} data-pointer-board="board:adventure-road" data-condition-low={condition <= 25 || undefined}>
          <AdventureScene {...{ telemetry, connected, title, titleRef, heading, serviceAlert }} avatar={pupil?.avatar}
            reduceMotion={minimalMotion} onLane={canDrive ? changeLane : undefined} shownLane={canDrive ? requestedLane?.lane ?? lane : lane} />
          {milestone != null && liveLink && !waiting && <span key={milestone} className="adventure-milestone" role="status" lang="en"
            onAnimationEnd={() => setMilestone(current => current === milestone ? null : current)}>
            {['Great driving!', 'Halfway there!', 'Keep going!', 'Almost there!'][milestone]}
          </span>}
          {effects.map(roadEffect => <span key={roadEffect.kind + roadEffect.id} aria-hidden="true" data-effect={roadEffect.kind}
            data-object={roadEffect.object} data-treasure={roadEffect.treasure || undefined} data-event-pickup={roadEffect.eventId != null || undefined}
            className="adventure-road-effect" style={{ '--effect-x': `${100 * (roadEffect.x ?? (.5 + (roadEffect.lane - 1) * .28))}%`,
              ...(roadEffect.y == null ? {} : { top: `${roadEffect.y * 100}%`, bottom: 'auto' }),
              '--flight-x': `${roadEffect.dx ?? 0}px`, '--flight-y': `${roadEffect.dy ?? 0}px` }}
            onAnimationEnd={event => {
              if (event.target !== event.currentTarget) return
              if (roadEffect.eventId == null) setEffect(current => current === roadEffect ? null : current)
              else setRoadPickups(current => current.filter(item => item !== roadEffect))
            }}>
            {roadEffect.kind === 'impact' ? <><i /><i /><i /></> : <><AdventureIcon name={roadEffect.kind === 'star' ? 'coin' : roadEffect.kind} />
              {roadEffect.kind === 'star' && <b>+{roadEffect.amount ?? 1}</b>}
              {roadEffect.treasure && roadEffect.kind === 'fuel' && roadEffect.amount > 0 && <b>+{roadEffect.amount}%</b>}</>}
          </span>)}
        </div>
        {(steer || fitDrivingViewport) && <div className="adventure-steering">
          <button className="button primary" type="button" disabled={!canDrive || (requestedLane?.lane ?? lane) === 0}
            onClick={() => changeLane((steeringTarget.current?.lane ?? lane) - 1)}>
            <AdventureIcon name="left" /> Trái
          </button>
          <button className="button primary" type="button" disabled={!canDrive || (requestedLane?.lane ?? lane) === 2}
            onClick={() => changeLane((steeringTarget.current?.lane ?? lane) + 1)}>
            Phải <AdventureIcon name="right" />
          </button>
        </div>}
      </>}
  </div>
}
