import { isPlayerName } from './room.js'

const defaultsKey = 'little-english-quest.teaching-defaults'
const soundKey = 'little-english-quest.wheel-sound'

export function teachingDefaults() {
  try {
    const saved = JSON.parse(localStorage.getItem(defaultsKey))
    return { teacherName: typeof saved?.teacherName === 'string' && isPlayerName(saved.teacherName) ? saved.teacherName : '',
      oneToOne: saved?.oneToOne !== false }
  } catch {
    return { teacherName: '', oneToOne: true }
  }
}

export const saveTeachingDefaults = defaults => localStorage.setItem(defaultsKey, JSON.stringify(defaults))

export function wheelSoundEnabled() {
  try {
    return (localStorage.getItem(soundKey) ?? sessionStorage.getItem(soundKey)) !== 'off'
  } catch { return true }
}

export const setWheelSound = value => localStorage.setItem(soundKey, value ? 'on' : 'off')

const musicKey = 'little-english-quest.game-music'
export function gameMusicEnabled() {
  try { return localStorage.getItem(musicKey) !== 'off' } catch { return true }
}
export const setGameMusic = value => localStorage.setItem(musicKey, value ? 'on' : 'off')

const rewardMotionKey = 'little-english-quest.reward-motion'

export function rewardMotion() {
  try {
    const value = localStorage.getItem(rewardMotionKey)
    return value === 'light' || value === 'off' ? value : 'full'
  } catch { return 'full' }
}

export const setRewardMotion = value => localStorage.setItem(rewardMotionKey, value)

export function findSoundEnabled() {
  try { return sessionStorage.getItem('little-english-quest.find-sound') !== 'off' } catch { return true }
}
