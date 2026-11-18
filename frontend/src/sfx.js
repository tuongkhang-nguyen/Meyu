const melodies = {
  ding: [[659, 0, .13], [880, .10, .18]],
  soft: [[440, 0, .14], [523, .11, .20]],
  star: [[784, 0, .09], [988, .08, .09], [1319, .16, .17]],
  fanfare: [[523, 0, .16], [659, .14, .16], [784, .28, .16], [1047, .42, .32]],
  tap: [[392, 0, .07]],
}
const volume = 0.075
let context
let master
let enabled = true

export function isSfxSupported() {
  return typeof (globalThis.AudioContext ?? globalThis.webkitAudioContext) === 'function'
}

export function unlockSfx() {
  if (!isSfxSupported()) return
  try {
    if (!context) {
      const Audio = globalThis.AudioContext ?? globalThis.webkitAudioContext
      const audio = new Audio()
      master = audio.createGain()
      master.gain.value = enabled ? volume : 0
      master.connect(audio.destination)
      context = audio
    }
    if (context.state !== 'running') context.resume().catch(() => {})
  } catch {
    // Audio may be unavailable on the current device.
  }
}

export function setSfxEnabled(next) {
  enabled = next
  if (master) master.gain.value = next ? volume : 0
}

export function playSfx(sound, delay = 0) {
  const melody = melodies[sound]
  if (!enabled || context?.state !== 'running' || !melody) return
  const start = context.currentTime + delay
  for (const [frequency, offset, duration] of melody) {
    const noteStart = start + offset
    const noteEnd = noteStart + duration
    const oscillator = context.createOscillator()
    const envelope = context.createGain()
    oscillator.frequency.value = frequency
    envelope.gain.setValueAtTime(0, noteStart)
    envelope.gain.linearRampToValueAtTime(0.6, noteStart + 0.02)
    envelope.gain.linearRampToValueAtTime(0, noteEnd)
    oscillator.connect(envelope).connect(master)
    oscillator.onended = () => {
      oscillator.disconnect()
      envelope.disconnect()
    }
    oscillator.start(noteStart)
    oscillator.stop(noteEnd)
  }
}
