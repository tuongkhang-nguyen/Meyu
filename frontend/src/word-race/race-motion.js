export const courseLength = 2700
const finishRunoff = 166

export const clampProgress = value => Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0
export function nitroTier(combo) {
  return combo >= 10 ? 'gold' : combo >= 5 ? 'orange' : combo >= 3 ? 'blue' : 'none'
}

const smoothstep = t => t * t * (3 - 2 * t)
const integral = t => t ** 3 * (1 - t / 2)
const px = value => `${value.toFixed(3)}px`
const translate = x => `translate3d(${px(x)}, 0, 0)`

function setSceneState(scene, key, value) {
  if (scene.dataset[key] !== value) scene.dataset[key] = value
}

// Integrate the eased velocity ramps so every animation covers the exact checkpoint distance.
function motionAt(time, boost) {
  const acceleration = boost ? .17 : .25
  const braking = .31
  const coastEnd = 1 - braking
  const area = 1 - (acceleration + braking) / 2
  if (time < acceleration) {
    const t = time / acceleration
    return { position: acceleration * integral(t) / area, speed: smoothstep(t), phase: 'accelerating' }
  }
  if (time < coastEnd) {
    return { position: (time - acceleration / 2) / area, speed: 1, phase: 'driving' }
  }
  const t = (1 - time) / braking
  return { position: 1 - braking * integral(t) / area, speed: smoothstep(t), phase: 'decelerating' }
}

function cameraAt(distance, width, scale) {
  const approach = Math.min(690, width / scale * .66)
  const finishBlend = smoothstep(clampProgress((distance - courseLength + approach) / (approach + finishRunoff)))
  return distance * scale - finishBlend * Math.min(width * .23, 300 * scale)
}

function worldTarget(progress) {
  return progress === 1 ? courseLength + finishRunoff : progress * courseLength
}

export function createRaceMotion(scene, layers, initialProgress, onSettled, onPhaseChange) {
  const kart = scene.querySelector('[data-race-kart]')
  const start = scene.querySelector('[data-race-marker="start"]')
  const finish = scene.querySelector('[data-race-marker="finish"]')
  const scenery = layers.map(layer => ({ ...layer, node: scene.querySelector(`[data-race-layer="${layer.name}"]`) }))
  let distance = worldTarget(initialProgress)
  let requestedProgress = initialProgress
  let requestedTier = 'none'
  let wheelTurn = distance / 29.5 * 180 / Math.PI
  let width = 0
  let scale = 1
  let ready = false
  let reduced = false
  let frame = 0
  let motion = null
  scene.removeAttribute('data-celebrate')

  function paint(speed, tilt, phase) {
    const camera = cameraAt(distance, width, scale)
    const anchor = width * .30
    kart.style.transform = translate(anchor + distance * scale - camera)
    start.style.transform = translate(anchor + 151 * scale - camera)
    finish.style.transform = translate(anchor + courseLength * scale - camera)
    for (const { node, tile, rate } of scenery) {
      node.style.transform = translate(-(camera * rate % (tile * scale)))
    }
    kart.style.setProperty('--wr-wheel-turn', `${(wheelTurn % 360).toFixed(3)}deg`)
    kart.style.setProperty('--wr-tilt', `${tilt.toFixed(2)}deg`)
    kart.style.setProperty('--wr-dust', speed)
    if (scene.dataset.phase !== phase) {
      setSceneState(scene, 'phase', phase)
      onPhaseChange?.(phase)
    }
    setSceneState(scene, 'camera', phase === 'finishing' || phase === 'finished' ? 'finish' : distance > 1 ? 'follow' : 'start')
    setSceneState(scene, 'nitro', motion?.tier ?? 'none')
  }

  function resize({ width: newWidth, height }) {
    if (newWidth <= 0 || height <= 0) return
    width = newWidth
    scale = Math.max(.40, Math.min(height / 388, width / 620, 1.45))
    scene.style.setProperty('--wr-kart-width', px(286 * scale))
    scene.style.setProperty('--wr-gate-width', px(261 * scale))
    scene.style.setProperty('--wr-line-width', px(73 * scale))
    for (const { node, tile } of scenery) node.style.setProperty('--wr-tile', px(tile * scale))
    if (!motion) paint(0, 0, stillPhase())
  }

  function stillPhase() {
    return distance > courseLength ? 'finished' : ready ? 'ready' : 'idle'
  }

  function settle() {
    const completed = motion.progress
    if (completed === 1) scene.dataset.celebrate = 'true'
    motion = null
    paint(0, 0, stillPhase())
    if (requestedProgress > completed) startMotion()
    else onSettled(completed)
  }

  function tick(now) {
    const boost = motion.tier !== 'none'
    motion.elapsed += motion.lastTime == null ? 0 : Math.min(now - motion.lastTime, 48)
    motion.lastTime = now
    const time = clampProgress(motion.elapsed / motion.duration)
    const { position, speed, phase } = motionAt(time, boost)
    const nextDistance = motion.from + (motion.to - motion.from) * position
    wheelTurn += (nextDistance - distance) / 29.5 * 180 / Math.PI * (boost ? 1 + speed * .37 : 1)
    distance = nextDistance
    if (time === 1) {
      frame = 0
      settle()
      return
    }
    const tilt = phase === 'accelerating' ? -2.2 * Math.sin(Math.PI * speed)
      : phase === 'decelerating' ? 1.35 * Math.sin(Math.PI * speed) : 0
    const visualPhase = motion.progress === 1 && distance >= courseLength - 280 ? 'finishing' : boost ? 'nitro' : phase
    paint(speed, tilt, visualPhase)
    frame = requestAnimationFrame(tick)
  }

  function startMotion() {
    const to = worldTarget(requestedProgress)
    const finishing = requestedProgress === 1
    const tier = requestedTier
    const duration = Math.min(3900, Math.max(finishing ? 1580 : tier === 'none' ? 1440 : 1300, (to - distance) * 1.65))
    motion = { progress: requestedProgress, from: distance, to, tier, duration, elapsed: 0, lastTime: null }
    if (reduced) {
      distance = to
      settle()
    } else {
      frame = requestAnimationFrame(tick)
    }
  }

  const observer = new ResizeObserver(([entry]) => resize(entry.contentRect))
  observer.observe(scene)
  resize({ width: scene.clientWidth, height: scene.clientHeight })

  return {
    update(progress, combo, isReady, reduceMotion) {
      ready = isReady
      reduced = reduceMotion
      if (progress > requestedProgress) {
        requestedProgress = progress
        requestedTier = nitroTier(combo)
      }
      if (motion && reduced) {
        cancelAnimationFrame(frame)
        frame = 0
        distance = motion.to
        settle()
      } else if (!motion && worldTarget(requestedProgress) > distance) {
        startMotion()
      } else if (!motion) {
        paint(0, 0, stillPhase())
      }
    },
    dispose() {
      cancelAnimationFrame(frame)
      observer.disconnect()
    },
  }
}
