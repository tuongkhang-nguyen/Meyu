import { base } from './base.js'
import React, { createContext, useContext, useEffect, useRef, useState } from 'react'
import { BRAND_NAME } from './brand.js'
import { lessonGameGroups, roomDefaults } from './lesson.js'
import { useRouteUrl } from './navigation.js'
import { fetchJson, roomRoute } from './room.js'
import { teachingDefaults } from './website-preferences.js'

const endpoint = base + '/api/website-settings'
export const websiteManageUrl = endpoint + '/manage'
export const lessonGames = lessonGameGroups.flatMap(group => group.modes)
export const teachingGames = [...lessonGames, 'FIND_OBJECTS']
export const defaultSound = { effects: true, music: true, rewardMotion: 'FULL' }
export const defaultBranding = { name: BRAND_NAME, welcome: 'Cô dạy sáng tạo, bé học say mê', logoUrl: null, palette: 'GARDEN', theme: 'DEFAULT', reduceMotion: false, sound: defaultSound }
const Branding = createContext(defaultBranding)

export function WebsiteBrandingProvider({ children }) {
  const [branding, setBranding] = useState(defaultBranding)
  const reading = useRef(null)
  const pathname = useRouteUrl().split('?')[0]
  useEffect(() => {
    const controller = new AbortController()
    let timer
    let delay = 2000
    const stop = () => { controller.abort(); clearTimeout(timer); window.removeEventListener('online', readBrand) }
    reading.current = stop
    async function readBrand() {
      window.removeEventListener('online', readBrand)
      clearTimeout(timer)
      try {
        const appearance = await fetchJson(endpoint, undefined, controller.signal)
        if (!controller.signal.aborted) setBranding({ ...appearance, logoUrl: appearance.logoUrl ? base + appearance.logoUrl : null })
      } catch {
        // The server may still be waking up or restoring a backup. Without a retry the default theme would stay.
        if (controller.signal.aborted) return
        window.addEventListener('online', readBrand)
        timer = setTimeout(readBrand, delay)
        delay = Math.min(delay * 2, 30_000)
      }
    }
    void readBrand()
    return stop
  }, [])
  useEffect(() => {
    const inRoom = roomRoute(pathname)
    document.documentElement.dataset.websitePalette = inRoom ? 'GARDEN' : branding.palette
    document.documentElement.toggleAttribute('data-reduce-motion', !inRoom && Boolean(branding.reduceMotion))
  }, [pathname, branding.palette, branding.reduceMotion])
  function applySettings({ branding: { name, welcome, logoId, palette }, theme, reduceMotion, sound }) {
    reading.current?.() // A slower first read must not replace these newer settings.
    setBranding({ name, welcome, logoUrl: logoId ? endpoint + '/logo?v=' + logoId : null, palette, theme, reduceMotion, sound })
  }
  return <Branding.Provider value={{ ...branding, applySettings }}>
    {children}
  </Branding.Provider>
}

export const useWebsiteBranding = () => useContext(Branding)
export function roomOpeningOptions() {
  return { oneToOne: teachingDefaults().oneToOne, ...roomDefaults }
}
