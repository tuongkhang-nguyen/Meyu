import { isPlayerName } from './room.js'

const defaultsKey = 'little-english-quest.teaching-defaults'

export const initialTeachingDefaults = { teacherName: '', oneToOne: true }

export function teachingDefaults() {
  try {
    const saved = JSON.parse(localStorage.getItem(defaultsKey))
    return { teacherName: typeof saved?.teacherName === 'string' && isPlayerName(saved.teacherName) ? saved.teacherName : '',
      oneToOne: saved?.oneToOne !== false }
  } catch {
    return { ...initialTeachingDefaults }
  }
}

export const saveTeachingDefaults = defaults => localStorage.setItem(defaultsKey, JSON.stringify(defaults))
