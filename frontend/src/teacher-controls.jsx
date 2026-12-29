import React, { createContext, useContext, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from './art.jsx'
import './teacher-controls.css'

const ActionsTarget = createContext(undefined)
const ActionScope = createContext(null)

export function TeacherRoundActions({ children }) {
  const target = useContext(ActionsTarget)
  return target === undefined ? children : target && createPortal(children, target)
}

export function TeacherActionMenu({ label, buttonId, buttonClass, popupClass, align = 'end', triggerContent, onOpen, children }) {
  const menuId = useId()
  const scope = useContext(ActionScope)
  const [open, setOpen] = useState(false)
  const trigger = useRef(null)
  const popup = useRef(null)

  function alignPopup() {
    const menu = popup.current
    if (!menu?.matches(':popover-open') || !trigger.current) return
    const anchor = trigger.current.getBoundingClientRect()
    menu.style.left = '8px'
    menu.style.top = '8px'
    const { width, height } = menu.getBoundingClientRect()
    const edge = 8
    const viewportWidth = document.documentElement.clientWidth
    const viewportHeight = document.documentElement.clientHeight
    const below = viewportHeight - anchor.bottom
    const useBelow = below >= height + edge || below >= anchor.top
    menu.style.left = Math.max(edge, Math.min(align === 'start' ? anchor.left : anchor.right - width, viewportWidth - width - edge)) + 'px'
    menu.style.top = Math.max(edge, Math.min(useBelow ? anchor.bottom + 5 : anchor.top - height - 5,
      viewportHeight - height - edge)) + 'px'
  }

  useEffect(() => {
    // A native popover is outside the layout; keep it anchored after scroll/resize.
    const onScroll = event => {
      if (!(event.target instanceof Node && popup.current?.contains(event.target))) alignPopup()
    }
    window.addEventListener('resize', alignPopup)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      window.removeEventListener('resize', alignPopup)
      window.removeEventListener('scroll', onScroll, true)
    }
  }, [])

  useEffect(() => {
    if (popup.current?.matches(':popover-open')) popup.current.hidePopover()
  }, [scope])

  return <>
    <button ref={trigger} id={buttonId} type="button" className={buttonClass} aria-label={label}
      aria-expanded={open} aria-controls={menuId} popoverTarget={menuId}>{triggerContent}</button>
    <div id={menuId} ref={popup} popover="auto" className={popupClass ? 'teacher-actions-popup ' + popupClass : 'teacher-actions-popup'} role="group" aria-label={label}
      onToggle={event => {
        const visible = event.currentTarget.matches(':popover-open')
        setOpen(visible)
        if (visible) {
          alignPopup()
          onOpen?.()
        }
      }} onClickCapture={event => {
        if (event.target.closest('a[href], button:not(:disabled)') && popup.current.matches(':popover-open')) popup.current.hidePopover()
      }}>{children}</div>
  </>
}

export function TeacherPrimaryActions({ children, more }) {
  return <div className="teacher-primary-actions">
    {children}
    {more && <TeacherActionMenu label="Thêm thao tác" buttonClass="button secondary teacher-more-actions"
      triggerContent={<><Icon name="more" size={18} /> Thêm</>}>{more}</TeacherActionMenu>}
  </div>
}

export function TeacherGameplayLayout({ children, roster, pointer, speaking, pronunciation, finishEarly, liveRound, stage, scope }) {
  const [target, setTarget] = useState(null)
  return <ActionScope.Provider value={scope}><ActionsTarget.Provider value={target}>
    <div className="teacher-workspace adaptive-teacher-workspace" data-live-round={liveRound}>
      <div className="teacher-workspace-main">{children}</div>
      <aside className="classroom-sidebar" id="classroom-sidebar" aria-label="Lớp học">
        {roster}
      </aside>
      <section className="ui-panel teacher-control-panel" aria-label="Điều khiển trò chơi">
        <header className="teacher-control-heading">
          <h2>Điều khiển trò chơi</h2>
          {stage && <span className="teacher-control-stage">{stage}</span>}
        </header>
        <div className="teacher-control-actions" ref={setTarget} />
        {(pointer || speaking || pronunciation) && <div className="teacher-control-tools" role="group" aria-label="Thao tác nhanh">
          <h3>Thao tác nhanh</h3>
          {pronunciation}{speaking}{pointer}
        </div>}
        {finishEarly && <div className="teacher-control-secondary">{finishEarly}</div>}
      </section>
    </div>
  </ActionsTarget.Provider></ActionScope.Provider>
}
