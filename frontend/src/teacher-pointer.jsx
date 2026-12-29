import React, { useEffect, useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import './teacher-pointer.css'

const selector = '[data-pointer-target]'
const boardSelector = '[data-pointer-board]'
const trailSize = 5
const sendInterval = 40
const blockedArea = '[hidden], [inert], [data-preparing], [data-pointer-block], dialog, [role="menu"], .classroom-sidekick, .quest-mascot, .question-mascot'
const localControls = '.speaker-control, .speaker-button, a, input, select, textarea'

function containsPoint(box, x, y) {
  return box && box.width > 0 && box.height > 0 &&
    x >= box.left && x <= box.left + box.width && y >= box.top && y <= box.top + box.height
}

function fractions(box, x, y) {
  return {
    x: Math.round((x - box.left) / box.width * 1000) / 1000,
    y: Math.round((y - box.top) / box.height * 1000) / 1000,
  }
}

export function pointerScope(view) {
  const { gameId: g, state: r, race } = view?.room ?? {}
  const phase = race?.adventure?.telemetry?.phase
  const onRoad = (r === 'ROUND_OPEN' || r === 'ROUND_REVEALED') && phase &&
    !['FUEL_STATION', 'REPAIR_STATION', 'STATION_COMPLETE', 'SUMMARY', 'CLOSED'].includes(phase)
  // Trong không gian của bé, mỗi lúc cô chỉ cho một bé: bé cô đang xem.
  if (view?.room?.spaceOpen) return { g, s: view.savings?.pupilId ?? view.watching, r }
  return { g, s: view?.intro?.stepId ?? view?.round?.attemptId ?? (onRoad ? g : undefined), r }
}
export function samePointerScope(frame, { g, s, r }) {
  return frame.g === g && frame.s === s && frame.r === r
}

function artBox(target) {
  if (!target.hasAttribute('data-pointer-art')) return null
  const art = Array.from(target.querySelectorAll('canvas, img, svg, .choice-picture'))
    .find(node => !node.closest(localControls) && getComputedStyle(node).visibility === 'visible' && node.getClientRects().length)
  if (!art) return null
  const box = art.getBoundingClientRect()
  if (art.tagName !== 'IMG') return box
  if (!art.naturalWidth || !art.offsetWidth || !art.offsetHeight) return null
  const style = getComputedStyle(art)
  const { objectFit: fit, objectPosition } = style
  if (fit !== 'contain' && fit !== 'scale-down') return box
  const paddingLeft = parseFloat(style.paddingLeft)
  const paddingTop = parseFloat(style.paddingTop)
  const contentWidth = art.clientWidth - paddingLeft - parseFloat(style.paddingRight)
  const contentHeight = art.clientHeight - paddingTop - parseFloat(style.paddingBottom)
  const scale = Math.min(contentWidth / art.naturalWidth, contentHeight / art.naturalHeight, fit === 'scale-down' ? 1 : Infinity)
  const width = art.naturalWidth * scale
  const height = art.naturalHeight * scale
  const [x, y] = objectPosition.split(' ')
  const offset = (value, remaining) => value?.endsWith('px') ? parseFloat(value)
    : value?.endsWith('%') ? remaining * parseFloat(value) / 100 : remaining / 2
  const sx = box.width / art.offsetWidth
  const sy = box.height / art.offsetHeight
  return {
    left: box.left + sx * (art.clientLeft + paddingLeft + offset(x, contentWidth - width)),
    top: box.top + sy * (art.clientTop + paddingTop + offset(y, contentHeight - height)),
    width: width * sx, height: height * sy,
  }
}

function anchor(target) {
  return target.querySelector(':scope > [data-pointer-anchor]') ?? target
}

function readPosition(root, { target: hit, clientX: x, clientY: y }) {
  if (!hit.closest || hit.closest(blockedArea)) return null
  const board = hit.closest(boardSelector)
  const target = hit.closest(selector)
  const control = hit.closest(localControls)
  if (target && root.contains(target) && (!control || target === control && target.matches('.speaker-button'))) {
    const key = target.dataset.pointerTarget
    const onTarget = fractionsAt(artBox(target), x, y, 'art:' + key) ??
      fractionsAt(anchor(target).getBoundingClientRect(), x, y, key)
    if (onTarget) return onTarget
  }
  if (control?.closest('.speaker-control')) return null
  return board?.dataset.pointerBoard && root.contains(board) && !hit.closest('.teacher-answer-bar')
    ? fractionsAt(board.getBoundingClientRect(), x, y, board.dataset.pointerBoard) : null
}

function fractionsAt(box, x, y, t) {
  return containsPoint(box, x, y) ? { t, ...fractions(box, x, y) } : null
}

function project(root, { t, x, y }) {
  const free = t === 'board' || t.startsWith('board:')
  const art = t.startsWith('art:')
  const key = art ? t.slice(4) : t === 'speaker:teacher-prompt' ? 'speaker:prompt' : t
  const attribute = free ? 'data-pointer-board' : 'data-pointer-target'
  const target = root?.querySelector('[' + attribute + '="' + CSS.escape(key) + '"]')
  if (!target || target.closest(blockedArea)) return null
  const board = target.closest(boardSelector)
  const box = art ? artBox(target) : anchor(target).getBoundingClientRect()
  if (!board || !box?.width || !box.height) return null
  return { x: box.left + x * box.width, y: box.top + y * box.height, board, target }
}

const glowTime = 2600

// Cô bấm vào một món trong không gian của bé thì món đó sáng lên trên cả hai máy. Bé vẫn là người bấm.
function createGlow() {
  let target, timer
  function clear() {
    clearTimeout(timer)
    target?.removeAttribute('data-pointed')
    target = null
  }
  return { clear, show(root, name, reach, still) {
    clear()
    target = name?.startsWith('kid:') ? root?.querySelector('[data-pointer-target="' + CSS.escape(name) + '"]') : null
    if (!target) return
    target.setAttribute('data-pointed', '')
    timer = setTimeout(clear, glowTime)
    if (reach) target.scrollIntoView({ block: 'nearest', behavior: still ? 'auto' : 'smooth' })
  } }
}

function visibleOn(board, x, y) {
  const hit = document.elementFromPoint(x, y)
  return board.contains(hit) && !hit.closest(blockedArea)
}

export function useTeacherPointer(view, enabled, send, stage, local) {
  const lastSent = useRef(0)
  const pendingClear = useRef(null)
  const { g, s, r } = pointerScope(view)
  useEffect(() => {
    const root = stage.current
    if (!enabled || !g || !s || !root || !send) return
    const scope = { g, s, r }
    let position = null, tap = null, sent = null, timer, raf, latest
    function flush() {
      timer = undefined
      if (performance.now() - lastSent.current < sendInterval) { queue(); return }
      const next = tap ?? position
      if (!next && !sent) return
      const heartbeat = !tap && next && next === sent
      const message = { ...scope, ...(next ?? { t: null }), ...(tap ? { p: true } : heartbeat ? { h: true } : {}) }
      if (!send(message)) return
      clearTimeout(pendingClear.current)
      lastSent.current = performance.now()
      sent = next
      tap = null
      if (next !== position) queue()
    }
    function queue() {
      if (timer == null) timer = setTimeout(flush, Math.max(0, sendInterval - (performance.now() - lastSent.current)))
    }
    function preview(next, event, pulse = false) {
      local(next ? { ...scope, ...next, clientX: event.clientX, clientY: event.clientY, p: pulse } : null)
    }
    function sample() {
      raf = undefined
      position = readPosition(root, latest)
      preview(position, latest)
      queue()
    }
    function move(event) {
      latest = event
      if (raf == null) raf = requestAnimationFrame(sample)
    }
    function hide() {
      cancelAnimationFrame(raf)
      raf = undefined
      position = tap = latest = null
      local(null)
      queue()
    }
    function click(event) {
      if (event.detail === 0) return
      const next = readPosition(root, event)
      if (!next) return
      if (!event.target.closest?.(localControls)) {
        event.preventDefault()
        event.stopPropagation()
      }
      tap = position = next
      preview(tap, event, true)
      queue()
    }
    const keep = setInterval(() => { if (!document.hidden && (position || sent)) queue() }, 750)
    const listeners = [[root, 'pointermove', move], [root, 'pointerleave', hide], [root, 'pointercancel', hide],
      [root.ownerDocument, 'click', click, true], [window, 'blur', hide], [window, 'scroll', hide, true], [window, 'resize', hide], [document, 'visibilitychange', hide]]
    listeners.forEach(([node, type, fn, capture]) => node.addEventListener(type, fn, capture))
    return () => {
      local(null)
      clearInterval(keep)
      clearTimeout(timer)
      cancelAnimationFrame(raf)
      if (sent) {
        clearTimeout(pendingClear.current)
        pendingClear.current = setTimeout(() => {
          if (send({ ...scope, t: null })) lastSent.current = performance.now()
        }, Math.max(0, sendInterval - (performance.now() - lastSent.current)))
      }
      listeners.forEach(([node, type, fn, capture]) => node.removeEventListener(type, fn, capture))
    }
  }, [g, s, r, enabled, send, stage, local])
}

export function TeacherPointerOverlay({ view, connected, listener, stage, immediate = false }) {
  const pointer = useRef(null)
  const pulse = useRef(null)
  const trail = useRef(null)
  const { g, s, r } = pointerScope(view)
  useLayoutEffect(() => {
    const marker = pointer.current
    const ring = pulse.current
    const dots = Array.from(trail.current.children)
    const trails = Array(trailSize)
    let frame, timeout, focusTimer, animation, location, lastTrail = 0, dotIndex = 0
    const glow = createGlow()
    let current, raf, moving, pulsing, measuredBoard, measuredTarget
    const reduced = () => stage.current?.closest('[data-reduce-motion]') || matchMedia('(prefers-reduced-motion: reduce)').matches
    const transform = (x, y) => 'translate3d(' + x + 'px,' + y + 'px,0)'
    function resetMotion() {
      clearTimeout(focusTimer)
      marker.removeAttribute('data-focused')
      animation?.cancel()
      trails.forEach(motion => motion?.cancel())
      location = null
    }
    function moveEffects(x, y) {
      const now = performance.now()
      const previous = location
      if (previous && Math.hypot(x - previous.x, y - previous.y) < 2) return
      location = { x, y, now }
      clearTimeout(focusTimer)
      marker.removeAttribute('data-focused')
      focusTimer = setTimeout(() => { if (!marker.hidden) marker.setAttribute('data-focused', '') }, 240)
      if (reduced() || !previous || now - lastTrail < 25 || now - previous.now > 150 ||
          Math.hypot(x - previous.x, y - previous.y) < (now - previous.now) * .32) return
      lastTrail = now
      const dot = dots[dotIndex]
      trails[dotIndex]?.cancel()
      dot.style.transform = transform(previous.x, previous.y)
      trails[dotIndex] = dot.animate([{ opacity: .7 }, { opacity: 0 }], { duration: 145, easing: 'ease-out' })
      dotIndex = (dotIndex + 1) % trailSize
    }
    function hide() {
      clearTimeout(timeout)
      cancelAnimationFrame(raf)
      raf = undefined
      frame = null
      current = null
      moving = pulsing = false
      marker.hidden = true
      resetMotion()
      track(null)
    }
    const resize = new ResizeObserver(schedule)
    const mutations = new MutationObserver(schedule)
    function track(next) {
      if (measuredBoard === next?.board && measuredTarget === next?.target) return
      resize.disconnect()
      measuredBoard = next?.board
      measuredTarget = next?.target
      if (measuredBoard) resize.observe(measuredBoard)
      if (measuredTarget && measuredTarget !== measuredBoard) resize.observe(measuredTarget)
    }
    function paint() {
      raf = undefined
      if (!frame || document.hidden) return
      const next = project(stage.current, frame)
      track(next)
      if (!next || !visibleOn(next.board, next.x, next.y)) {
        marker.hidden = true
        current = null
        moving = pulsing = false
        resetMotion()
        return
      }
      if (!moving && current?.board === next.board && current.x === next.x && current.y === next.y) return
      display(next, moving, pulsing)
      moving = pulsing = false
    }
    function schedule() {
      if (frame && raf == null) raf = requestAnimationFrame(paint)
    }
    function display(next, motion, tapped) {
      const { x, y, board } = next
      const still = reduced()
      // Keep nearby movement continuous across nested boards and their surrounding padding.
      const sharedBoard = !immediate && current && (board.contains(current.board) ? board
        : current.board.contains(board) ? current.board : null)
      const slides = motion && !still && sharedBoard &&
        Math.hypot(x - current.x, y - current.y) <= 100 &&
        visibleOn(sharedBoard, (x + current.x) / 2, (y + current.y) / 2)
      if (!immediate && !slides && motion) resetMotion()
      marker.toggleAttribute('data-sliding', Boolean(slides))
      marker.style.transform = transform(x, y)
      marker.dataset.target = frame.t.replace(/^art:/, '')
      marker.hidden = false
      current = next
      if (motion || !location) moveEffects(x, y)
      if (!tapped) return
      animation?.cancel()
      const origin = transform(x, y)
      animation = ring.animate([{ opacity: .8, transform: origin + ' scale(.65)' },
        { opacity: 0, transform: origin + (still ? ' scale(.65)' : ' scale(2.1)') }],
        { duration: still ? 130 : 360, easing: 'ease-out' })
    }
    function receive(next) {
      if (!next || document.hidden) { hide(); return }
      if (!samePointerScope(next, { g, s, r })) return
      if (!next.t) { hide(); return }
      if (next.h && (!frame || next.t !== frame.t || next.x !== frame.x || next.y !== frame.y)) return
      frame = next
      if (next.p) glow.show(stage.current, next.t, !immediate, reduced())
      if (immediate) {
        display({ x: next.clientX, y: next.clientY }, true, next.p)
        return
      }
      clearTimeout(timeout)
      timeout = setTimeout(hide, 1800)
      if (next.h) return
      moving = true
      pulsing ||= next.p
      schedule()
    }
    if (!connected || !g || !s) return hide
    listener.current = receive
    const root = stage.current
    if (!immediate && root) {
      mutations.observe(root, { subtree: true, childList: true, attributes: true,
        attributeFilter: ['data-pointer-target', 'data-pointer-board', 'hidden', 'inert', 'data-preparing'] })
      root.addEventListener('load', schedule, true)
    }
    window.addEventListener('resize', schedule)
    window.addEventListener('scroll', schedule, true)
    document.addEventListener('visibilitychange', hide)
    return () => {
      listener.current = null
      hide()
      glow.clear()
      mutations.disconnect()
      resize.disconnect()
      root?.removeEventListener('load', schedule, true)
      window.removeEventListener('resize', schedule)
      window.removeEventListener('scroll', schedule, true)
      document.removeEventListener('visibilitychange', hide)
    }
  }, [g, s, r, connected, listener, stage, immediate])
  return createPortal(<div className="teacher-pointer-overlay" aria-hidden="true">
    <div ref={trail} className="teacher-pointer-trail">
      {Array.from({ length: trailSize }, (_, index) => <i key={index} />)}
    </div>
    <span className="teacher-pointer-pulse" ref={pulse} />
    <div className="live-teacher-pointer" ref={pointer} hidden>
      <svg viewBox="0 0 24 26" width="24" height="26"><path d="M2 2 21 12 12 14 8 23Z" /></svg>
      <span className="teacher-pointer-label">Cô</span>
    </div>
  </div>, document.body)
}
