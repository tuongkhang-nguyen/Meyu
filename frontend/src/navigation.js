import { base } from './base.js'
import { useLayoutEffect, useSyncExternalStore } from 'react'
import { isLessonList, isLocalRoute, libraryReturnUrl, workspaceRoute } from './navigation-routes.js'

const eventName = 'quest:navigate'
const promptText = 'Cô có thay đổi chưa lưu. Rời trang này?'
const currentUrl = () => location.pathname + location.search
const entryId = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`
const scrollPositions = new Map()
const urlPositions = new Map()
let current = currentUrl()
let state = { ...history.state, questPosition: history.state?.questPosition ?? 0, questEntry: history.state?.questEntry ?? entryId() }
let dirty = 0
let approvedReload = false
let returning = false
let pendingScroll = null
history.replaceState(state, '')
history.scrollRestoration = 'manual'

function remember(map, key, value) {
  map.delete(key)
  map.set(key, value)
  if (map.size > 150) map.delete(map.keys().next().value)
}
function scrollKey(url) {
  const parsed = new URL(url, location.origin)
  parsed.searchParams.sort()
  return parsed.pathname + parsed.search
}
function rememberScroll() {
  remember(scrollPositions, state.questEntry, window.scrollY)
  remember(urlPositions, scrollKey(current), window.scrollY)
}

export function confirmNavigation() {
  return !dirty || window.confirm(promptText)
}

// Only close transient menus, not dialogs that own form state. Feature owners
// unmount their dialogs after an accepted route change.
function closeMenus() {
  for (const menu of document.querySelectorAll('details.lesson-menu[open]')) menu.open = false
  for (const menu of document.querySelectorAll('[popover]')) {
    if (typeof menu.hidePopover === 'function' && menu.matches(':popover-open')) menu.hidePopover()
  }
}

function update(nextState) {
  closeMenus()
  current = currentUrl()
  state = nextState
  window.dispatchEvent(new Event(eventName))
}

function scheduleScroll(top) {
  pendingScroll = { entry: state.questEntry, url: current, top }
  requestAnimationFrame(() => {
    if (pendingScroll?.entry !== state.questEntry || returning) return
    // A loading skeleton may not yet be as tall as the destination. Its
    // resource owner calls restoreScroll again when real content is ready.
    if (document.documentElement.scrollHeight - window.innerHeight >= top - 1 || top === 0) restoreScroll()
  })
}

export function go(url, { replace = false, saved = false, restore = false } = {}) {
  if (returning) return false
  const destination = new URL(url, location.origin)
  if (destination.origin !== location.origin || destination.hash) return false
  const nextUrl = destination.pathname + destination.search
  if (nextUrl === current) return true
  if (!saved && !confirmNavigation()) return false
  rememberScroll()
  pendingScroll = null
  const previousRoute = workspaceRoute(current)
  const nextRoute = workspaceRoute(nextUrl)
  const parent = nextRoute?.detail && nextRoute.section === 'lessons'
    ? isLessonList(current) ? current : previousRoute?.detail ? libraryReturnUrl(state) : base + '/lessons'
    : undefined
  const next = { ...(replace ? state : {}), questPosition: state.questPosition + (replace ? 0 : 1),
    questEntry: replace ? state.questEntry : entryId(), questLibrary: parent }
  history[replace ? 'replaceState' : 'pushState'](next, '', nextUrl)
  update(next)
  if (!replace) {
    window.scrollTo(0, 0)
    scheduleScroll(restore ? urlPositions.get(scrollKey(nextUrl)) ?? 0 : 0)
  }
  return true
}

export function lessonLibraryPath() {
  return isLessonList(current) ? current : libraryReturnUrl(state)
}

export function restoreScroll(url = current) {
  if (returning || !pendingScroll || pendingScroll.entry !== state.questEntry || pendingScroll.url !== url || url !== current) return
  const top = pendingScroll.top
  pendingScroll = null
  window.scrollTo(0, top)
}

// A user's deliberate scroll or interaction takes precedence over a delayed restore.
for (const event of ['wheel', 'touchstart', 'pointerdown', 'keydown']) {
  window.addEventListener(event, () => { pendingScroll = null }, { passive: true })
}

export function reloadWorkspace() {
  if (returning || !confirmNavigation()) return false
  approvedReload = true
  location.reload()
  setTimeout(() => { approvedReload = false }, 0)
  return true
}

export function registerNavigationGuard() {
  dirty++
  const beforeUnload = event => {
    if (approvedReload) return
    event.preventDefault()
    event.returnValue = true
  }
  window.addEventListener('beforeunload', beforeUnload)
  let registered = true
  return () => {
    if (!registered) return
    registered = false
    dirty--
    window.removeEventListener('beforeunload', beforeUnload)
  }
}

export function useNavigationGuard(active) {
  useLayoutEffect(() => active ? registerNavigationGuard() : undefined, [active])
}

window.addEventListener('popstate', event => {
  const nextUrl = currentUrl()
  const incoming = event.state
  const next = incoming?.questPosition
  if (returning && nextUrl === current && incoming?.questEntry === state.questEntry) {
    returning = false
    return // Corrective traversal is not a second navigation or confirmation.
  }
  if (nextUrl === current && incoming?.questEntry === state.questEntry) return
  if (nextUrl === current && next == null) return // Native fragment navigation.
  if (nextUrl !== current && (returning || !confirmNavigation())) {
    if (Number.isInteger(next) && next !== state.questPosition) {
      returning = true
      history.go(state.questPosition - next)
    } else {
      // Unknown legacy/fragment history entry: keep the draft instead of
      // committing the rejected route. No reliable traversal delta exists.
      history.pushState(state, '', current)
      returning = false
    }
    return
  }
  returning = false
  rememberScroll()
  const accepted = { ...incoming, questPosition: next ?? state.questPosition, questEntry: incoming?.questEntry ?? entryId() }
  if (!incoming?.questEntry) history.replaceState(accepted, '')
  update(accepted)
  scheduleScroll(scrollPositions.get(accepted.questEntry) ?? urlPositions.get(scrollKey(nextUrl)) ?? 0)
})

document.addEventListener('click', event => {
  if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
  const link = event.target instanceof Element ? event.target.closest('a[href]') : null
  if (!link || link.target || link.hasAttribute('download')) return
  const url = new URL(link.href)
  if (url.origin !== location.origin || url.hash || !isLocalRoute(url.pathname)) return
  event.preventDefault()
  go(url.pathname + url.search, { restore: link.hasAttribute('data-restore-scroll') })
})

const subscribe = listener => {
  window.addEventListener(eventName, listener)
  return () => window.removeEventListener(eventName, listener)
}

export function useRouteUrl() {
  // During a rejected popstate the address bar temporarily points elsewhere;
  // React must continue to see the last accepted route.
  return useSyncExternalStore(subscribe, () => current)
}
