let context
let status
let resuming
let rewardStop
let effectUntil = 0
const listeners = new Set()

function getContext() {
  const Audio = globalThis.AudioContext ?? globalThis.webkitAudioContext
  if (Audio && (!context || context.state === 'closed')) context = new Audio()
  return context
}

export function connectMusic(player) {
  const audio = getContext()
  if (!audio) return null
  const gain = audio.createGain()
  gain.gain.value = 0
  const source = audio.createMediaElementSource(player)
  source.connect(gain)
  gain.connect(audio.destination)
  return { audio, gain: gain.gain, disconnect: () => { source.disconnect(); gain.disconnect() } }
}

export function playLocalEffect(url, level) {
  if (context?.state !== 'running') return
  const player = new Audio(url)
  let graph
  try { graph = connectMusic(player) } catch { return }
  if (!graph) return
  graph.gain.value = level
  function stop() {
    player.removeEventListener('ended', stop)
    player.removeEventListener('error', stop)
    player.pause()
    if (!graph) return
    graph.disconnect()
    graph = null
    player.removeAttribute('src')
    player.load()
  }
  player.addEventListener('ended', stop)
  player.addEventListener('error', stop)
  void player.play().catch(stop)
  return stop
}

function report(next) {
  if (status === next) return
  status = next
  listeners.forEach(listener => listener(next))
}

export function watchEffects(listener) {
  listeners.add(listener)
  listener(status)
  return () => listeners.delete(listener)
}

export function unlockEffects() {
  const Audio = globalThis.AudioContext ?? globalThis.webkitAudioContext
  if (!Audio) return Promise.resolve('unsupported')
  try {
    getContext()
    if (context.state === 'running') {
      report('ready')
      return Promise.resolve('ready')
    }
    const current = context
    const resumed = Promise.resolve(current.resume()).then(() => {
      const outcome = current.state === 'running' ? 'ready' : 'blocked'
      if (outcome === 'ready') report(outcome)
      return outcome
    }, () => {
      report('blocked')
      return 'blocked'
    })
    let timer
    const timeout = new Promise(resolve => { timer = setTimeout(() => resolve('blocked'), 700) })
    const pending = resuming = Promise.race([resumed, timeout]).then(outcome => {
      clearTimeout(timer)
      if (resuming === pending) {
        resuming = null
        report(outcome)
      }
      return outcome
    })
    return pending
  } catch {
    report('unavailable')
    return Promise.resolve('unavailable')
  }
}

export function stopRewardChime() {
  rewardStop?.()
  rewardStop = null
}

export function playRewardChime(kind, milestone) {
  if (context?.state !== 'running' || performance.now() < effectUntil) return
  stopRewardChime()
  const frequency = { correct: 660, effort: 490, teacher: 740, combo: 784, complete: 880 }[kind] ?? 660
  const pitch = milestone === 10 ? 988 : milestone === 5 ? 880 : frequency
  const stop = playTone(pitch, kind === 'effort' ? .13 : .22, .023, undefined, true)
  rewardStop = stop
  return () => { if (rewardStop === stop) stopRewardChime() }
}

export function playTone(frequency = 540, duration = .1, level = .055, onResult, reward = false) {
  let stop
  let cancelled = false
  function notify(outcome) { onResult?.(outcome) }
  function start() {
    if (cancelled) return
    try {
      if (!reward) {
        stopRewardChime()
        effectUntil = performance.now() + duration * 1000
      }
      const audio = context
      const tone = audio.createOscillator()
      const gain = audio.createGain()
      const time = audio.currentTime
      tone.frequency.value = frequency
      if (reward) tone.frequency.exponentialRampToValueAtTime?.(frequency * 1.25, time + duration * .65)
      gain.gain.setValueAtTime(level, time)
      const ramp = gain.gain.exponentialRampToValueAtTime ?? gain.gain.linearRampToValueAtTime
      ramp.call(gain.gain, .001, time + duration * .9)
      tone.connect(gain)
      gain.connect(audio.destination)
      const disconnect = () => { tone.disconnect(); gain.disconnect() }
      tone.onended = () => { stop = null; disconnect() }
      stop = () => { tone.onended = null; tone.stop(); disconnect() }
      tone.start(time)
      tone.stop(time + duration)
      report('ready')
      notify('played')
    } catch {
      report('unavailable')
      notify('unavailable')
    }
  }
  if (context?.state === 'running') start()
  else if (globalThis.navigator?.userActivation?.isActive || resuming) {
    const requestedAt = performance.now()
    const resume = resuming ?? unlockEffects()
    void resume.then(result => {
      if (cancelled) return
      if (result === 'ready' && performance.now() - requestedAt < 500) start()
      else notify(result === 'ready' ? 'blocked' : result)
    })
  } else {
    const outcome = globalThis.AudioContext || globalThis.webkitAudioContext ? 'blocked' : 'unsupported'
    report(outcome)
    notify(outcome)
  }
  return () => { cancelled = true; stop?.(); stop = null }
}
