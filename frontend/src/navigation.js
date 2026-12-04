import { useEffect, useSyncExternalStore } from 'react'

const eventName = 'quest:navigate'
const promptText = 'Cô có thay đổi chưa lưu. Rời trang này?'
const scrollPositions = new Map()
const currentUrl = () => location.pathname + location.search
let current = currentUrl()
let position = history.state?.questPosition ?? 0
let dirty = 0
history.replaceState({ ...history.state, questPosition: position }, '')
history.scrollRestoration = 'manual'

function update(next) {
  current = currentUrl()
  position = next
  window.dispatchEvent(new Event(eventName))
  return current
}

export function go(url, { replace = false, saved = false } = {}) {
  if (url === current) return
  if (dirty && !saved && !window.confirm(promptText)) return
  scrollPositions.set(current, window.scrollY)
  if (replace) scrollPositions.set(url, window.scrollY)
  const next = replace ? position : position + 1
  history[replace ? 'replaceState' : 'pushState']({ questPosition: next }, '', url)
  update(next)
  if (!replace) window.scrollTo(0, 0)
}

export function restoreScroll(url = current) {
  window.scrollTo(0, scrollPositions.get(url) ?? 0)
}

export function useNavigationGuard(active) {
  useEffect(() => {
    if (!active) return
    dirty++
    const beforeUnload = event => {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', beforeUnload)
    return () => { dirty--; window.removeEventListener('beforeunload', beforeUnload) }
  }, [active])
}

window.addEventListener('popstate', event => {
  const next = event.state?.questPosition
  if (next === position && currentUrl() === current) return
  if (dirty && next != null && next !== position && !window.confirm(promptText)) {
    history.go(position - next)
    return
  }
  scrollPositions.set(current, window.scrollY)
  const url = update(next ?? position)
  requestAnimationFrame(() => restoreScroll(url))
})

document.addEventListener('click', event => {
  if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
  const link = event.target.closest('a[href]')
  if (!link || link.target || link.hasAttribute('download')) return
  const url = new URL(link.href)
  if (url.origin !== location.origin || url.hash ||
      !/^\/(?:$|lessons(?:\/|$)|website-settings\/?$|teacher\/|vocabulary\/?$)/.test(url.pathname)) return
  event.preventDefault()
  go(url.pathname + url.search)
})

const subscribe = listener => {
  window.addEventListener(eventName, listener)
  return () => window.removeEventListener(eventName, listener)
}

export function useRouteUrl() {
  return useSyncExternalStore(subscribe, currentUrl)
}
