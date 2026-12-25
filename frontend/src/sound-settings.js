import { createContext, useContext } from 'react'
import { defaultSound, useWebsiteBranding } from './website.jsx'

const RoomSound = createContext(null)

// Rooms keep the sound the teacher chose when opening them. Pupils have no control over it.
export const RoomSoundProvider = RoomSound.Provider

// Outside a room, previews follow the website settings.
export function useSoundSettings() {
  const room = useContext(RoomSound)
  const website = useWebsiteBranding().sound
  return room ?? website ?? defaultSound
}
