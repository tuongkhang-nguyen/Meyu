import React, { useLayoutEffect, useRef } from 'react'
import { AdventureKart } from './adventure-kart.jsx'
import { RaceCountdown } from './race-countdown.jsx'
import { AdventureIcon } from './adventure-icons.jsx'
import { Animal } from '../art.jsx'
import { QuestMascot } from '../mascot.jsx'
import { adventureArt, adventureArtReady, createAdventurePainter, projectRoad, roadLaneAt } from './adventure-world.js'

const unit = value => Math.max(0, Math.min(1, value))
const ease = value => value * value * (3 - 2 * value)
const finishGuests = [
  { avatar: 'rabbit', lane: -.85, offset: -82 },
  { avatar: 'duck', lane: 2.90, offset: -76 },
  { avatar: 'dragon', lane: -1.08, offset: -24 },
  { avatar: 'robot', lane: 3.19, offset: -19 },
  { avatar: 'chick', lane: -.91, offset: 29 },
  { avatar: 'cow', lane: 3, offset: 30 },
  { lane: -1.22, offset: 4 },
]

function placeFinishGuests(node, distance, finish, width, height) {
  finishGuests.forEach(({ avatar, lane, offset }, index) => {
    const relative = finish + offset - distance
    const point = projectRoad(distance, lane, relative)
    const verge = projectRoad(distance, lane < 1 ? -.58 : 2.58, relative)
    const guest = node.children[index]
    const size = Math.min(height * (avatar ? .24 : .45) * (.19 + point.scale * .81),
      Math.abs(point.x - verge.x) * width * 1.7)
    guest.style.left = `${point.x * 100}%`
    guest.style.top = `${point.y * 100}%`
    guest.style.width = `${size / width * 100}%`
    guest.style.height = `${size / height * 100}%`
    guest.style.zIndex = String(Math.floor(point.y * 100))
    guest.style.opacity = String(unit((430 - relative) / 100) * unit((relative + 26) / 26))
  })
}

export function AdventureScene({ avatar, telemetry, reduceMotion, connected, onLane, titleRef, heading, title, shownLane, serviceAlert }) {
  const canvas = useRef(null)
  const stationPhoto = useRef(null)
  const alertBadge = useRef(null)
  const latest = useRef(null)
  const controls = useRef({ connected, shownLane })
  const kart = useRef(null)
  const welcome = useRef(null)
  const renderedDistance = useRef(telemetry.distance)
  const { nitro, phase, entry } = telemetry
  // A local lane change must never rebase the server's forward-motion sample.
  useLayoutEffect(() => {
    latest.current = { telemetry, time: performance.now() }
  }, [telemetry])
  useLayoutEffect(() => {
    controls.current = { connected, shownLane }
  }, [connected, shownLane])

  useLayoutEffect(() => {
    const node = canvas.current
    const ctx = node.getContext('2d')
    if (!ctx) return
    const paintWorld = createAdventurePainter(ctx)
    let frame
    let visual = latest.current.telemetry.distance
    let kartX = projectRoad(visual, controls.current.shownLane, 12).x * 100
    let steeringVelocity = 0
    let tilt = 0
    let pitch = 0
    let lastImpact = latest.current.telemetry.impactId
    let impactAt = -Infinity
    let depth = 1
    let alertProgress = 0
    let photoOpacity = 0
    let worldState
    let previous = 0
    let width = 0
    let height = 0
    let paintedTick = -1
    let loadedAssets = -1
    let lastPaint = -Infinity
    let presentationTime = 0
    let sampleAdvance = 0
    function resize() {
      const ratio = Math.min(1.5, window.devicePixelRatio || 1, 2048 / Math.max(1, node.clientWidth))
      node.width = width = Math.max(1, Math.round(node.clientWidth * ratio))
      node.height = height = Math.max(1, Math.round(node.clientHeight * ratio))
      paintedTick = -1
    }
    const observer = new ResizeObserver(resize)
    observer.observe(node)
    resize()
    function paint(now) {
      const { telemetry: state, time } = latest.current
      const { connected: active, shownLane: lane } = controls.current
      const dt = previous ? Math.min(34, now - previous) : 0
      const frozen = !active || state.waiting || state.paused || document.hidden
      const animated = !reduceMotion && !frozen
      if (!frozen || worldState?.phase !== state.phase) {
        const freshPhase = worldState?.phase !== state.phase
        const elapsed = animated ? Math.min(state.phase === 'DRIVING' ? 450 : 250, Math.max(0, now - time)) : 0
        sampleAdvance = elapsed
        const phaseTime = state.phaseMs + elapsed
        const crossing = state.roadEvent?.crossing
        const stop = crossing && (crossing.phase === 'BRAKING' || !crossing.steering) ? crossing.stop
          : state.phase === 'STATION_APPROACH' && state.entry ? state.entry.distance : state.finish
        const target = Math.min(stop, state.distance + state.speed * elapsed / 1000)
        const blend = animated && !freshPhase ? Math.min(1, dt / 86) : 1
        visual = !animated || Math.abs(target - visual) > 90 ? state.distance
          : Math.min(stop, visual + Math.max(0, target - visual) * blend)

        const entry = state.entry
        const progress = unit(entry?.phaseDurationMs ? phaseTime / entry.phaseDurationMs : entry?.approach ?? 0)
        const arriving = state.phase === 'STATION_APPROACH' ? ease(unit((progress - .10) / .82)) : 0
        const leaving = state.phase === 'DEPARTING' ? 1 - ease(progress) : 0
        const turnout = Math.max(arriving, leaving)
        const laneX = projectRoad(visual, lane, 12).x * 100
        const turnX = laneX + turnout * (76 - laneX)
        const steering = state.phase === 'DRIVING' && crossing?.steering !== false && animated && !freshPhase
        if (steering) {
          // Critically damped steering keeps lane changes responsive without overshooting the lane.
          const offset = kartX - turnX
          const spring = 1 / 64
          const drift = steeringVelocity + offset * spring
          const decay = Math.exp(-spring * dt)
          kartX = turnX + (offset + drift * dt) * decay
          steeringVelocity = (steeringVelocity - drift * spring * dt) * decay
        } else {
          steeringVelocity = 0
          kartX += (turnX - kartX) * blend
        }
        const turn = steering ? Math.max(-8, Math.min(8, steeringVelocity * 36))
          : Math.sin(turnout * Math.PI) * (leaving ? -8 : 9)
        tilt += (turn - tilt) * blend
        const braking = crossing?.phase === 'BRAKING' || state.phase === 'STATION_WARNING' || state.phase === 'STATION_APPROACH'
        const pitchTarget = braking ? 9 : state.nitro ? -7 * (state.boostStrength ?? 0) : state.startCue?.value === 'go' ? -3 : 0
        pitch += (pitchTarget - pitch) * blend
        depth = 1 - turnout * .16
        if (animated) presentationTime += dt
        if (state.impactId !== lastImpact) {
          lastImpact = state.impactId
          if (animated) impactAt = presentationTime
        }
        if (state.phase === 'STATION_WARNING') alertProgress = freshPhase ? progress : Math.max(alertProgress, progress)
        if (stationPhoto.current && entry) {
          const fade = state.phase === 'STATION_APPROACH' ? 1 - (entry.distance - visual) / 16
            : 1 - (visual - entry.distance) / 38
          photoOpacity = reduceMotion ? 0 : unit(fade)
        }
        worldState = state
      }
      previous = now
      const loaded = adventureArtReady()
      if ((animated && now - lastPaint >= 28) || paintedTick !== worldState.tick || loadedAssets !== loaded) {
        renderedDistance.current = Math.min(worldState.finish, visual)
        paintWorld(width, height, renderedDistance.current, worldState, presentationTime, sampleAdvance)
        if (welcome.current) placeFinishGuests(welcome.current, renderedDistance.current, worldState.finish, width, height)
        paintedTick = worldState.tick
        loadedAssets = loaded
        lastPaint = now
      }
      kart.current.style.transform = `translateX(-50%) scale(${depth})`
      kart.current.style.left = `${kartX}%`
      kart.current.style.setProperty('--kart-bank', `${reduceMotion ? 0 : tilt}deg`)
      kart.current.style.setProperty('--kart-pitch', String(reduceMotion ? 0 : pitch))
      kart.current.style.setProperty('--driver-bank', `${reduceMotion ? 0 : tilt * -.50}deg`)
      const contact = unit((presentationTime - impactAt) / 360)
      kart.current.style.setProperty('--kart-contact', `${-3.6 * Math.sin(contact * Math.PI * 2) * (1 - contact)}px`)
      if (stationPhoto.current) stationPhoto.current.style.opacity = String(photoOpacity)
      if (alertBadge.current) {
        const enter = ease(unit(alertProgress / .20))
        const exit = ease(unit((alertProgress - .73) / .27))
        const bounce = Math.sin(unit((alertProgress - .10) / .27) * Math.PI) * .11
        alertBadge.current.style.opacity = String((reduceMotion ? 1 : enter) * (1 - exit))
        alertBadge.current.style.scale = String(reduceMotion ? 1 : .77 + .23 * enter + bounce - .10 * exit)
      }
      frame = requestAnimationFrame(paint)
    }
    frame = requestAnimationFrame(paint)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [reduceMotion])

  function tap(event) {
    if (!onLane) return
    const bounds = event.currentTarget.getBoundingClientRect()
    const lane = roadLaneAt(renderedDistance.current, (event.clientX - bounds.left) / bounds.width,
      (event.clientY - bounds.top) / bounds.height)
    if (lane !== undefined) onLane(lane)
  }

  return <div className="adventure-road" onClick={onLane ? tap : undefined} data-nitro={nitro || undefined} data-driving-phase={phase}
    data-start-cue={telemetry.startCue?.value}
    data-braking={(phase === 'STATION_WARNING' || phase === 'STATION_APPROACH'
      || telemetry.roadEvent?.crossing?.phase === 'BRAKING' || telemetry.roadEvent?.crossing?.steering === false) || undefined}
    style={{ '--boost-strength': telemetry.boostStrength ?? 0 }}
    data-moving={(!reduceMotion && telemetry.roadEvent?.crossing?.steering !== false
      && ['DRIVING', 'STATION_WARNING', 'STATION_APPROACH', 'DEPARTING', 'FINISHING'].includes(phase)) || undefined}>
    <canvas ref={canvas} aria-hidden="true" />
    {telemetry.finish - telemetry.distance < 505 && <div className="adventure-finish-welcome" ref={welcome} aria-hidden="true">
      {finishGuests.map(({ avatar }) => <div className="adventure-finish-guest" key={avatar ?? 'coach'}>
        {avatar ? <Animal animal={avatar} /> : <>
          <QuestMascot variant="inline" expression="waving" animation="none" speechBubble={false} alt="" />
          <strong>Con làm tốt lắm!</strong>
        </>}
      </div>)}
    </div>}
    {entry && (phase === 'STATION_APPROACH' || phase === 'DEPARTING') &&
      <img ref={stationPhoto} className="adventure-station-crossfade" aria-hidden="true" alt=""
        src={`${adventureArt}${entry.type === 'REPAIR' ? 'repair' : 'fuel'}-station.webp`} />}
    <h2 id={heading} ref={titleRef} tabIndex={-1}><span aria-live="polite">{title}</span></h2>
    <div className="adventure-road-kart" ref={kart}>
      <AdventureKart avatar={avatar} rear />
    </div>
    {telemetry.startCue && <RaceCountdown cue={telemetry.startCue.value} elapsedMs={telemetry.startCue.elapsedMs} />}
    {serviceAlert && <div className="adventure-service-alert">
      <div className="adventure-service-alert-badge" ref={alertBadge} data-service={serviceAlert.icon} role="status">
        <AdventureIcon name={serviceAlert.icon} />
        <strong>{serviceAlert.label}</strong>
      </div>
    </div>}
  </div>
}
