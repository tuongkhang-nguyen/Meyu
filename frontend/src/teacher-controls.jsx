import React, { createContext, useContext, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from './art.jsx'
import './teacher-controls.css'

const ActionsTarget = createContext(undefined)

export function TeacherRoundActions({ children }) {
  const target = useContext(ActionsTarget)
  return target === undefined ? children : target && createPortal(children, target)
}

export function TeacherActionMenu({ label, buttonId, buttonClass, popupClass, triggerContent, children }) {
  const menuId = useId()
  const trigger = useRef(null)
  const popup = useRef(null)

  function alignPopup() {
    const menu = popup.current
    const anchor = trigger.current.getBoundingClientRect()
    const { width, height } = menu.getBoundingClientRect()
    const edge = 8
    const viewportWidth = document.documentElement.clientWidth
    const viewportHeight = document.documentElement.clientHeight
    const below = viewportHeight - anchor.bottom
    const useBelow = below >= height + edge || below >= anchor.top
    menu.style.left = Math.max(edge, Math.min(anchor.right - width, viewportWidth - width - edge)) + 'px'
    menu.style.top = Math.max(edge, Math.min(useBelow ? anchor.bottom + 5 : anchor.top - height - 5,
      viewportHeight - height - edge)) + 'px'
  }

  return <>
    <button ref={trigger} id={buttonId} type="button" className={buttonClass} aria-label={label}
      popoverTarget={menuId}>{triggerContent}</button>
    <div id={menuId} ref={popup} popover="auto" className={popupClass ? 'teacher-actions-popup ' + popupClass : 'teacher-actions-popup'} role="group" aria-label={label}
      onToggle={event => { if (event.currentTarget.matches(':popover-open')) alignPopup() }} onClickCapture={event => {
        if (event.target.closest('a[href], button:not(:disabled)') && popup.current.matches(':popover-open')) popup.current.hidePopover()
      }}>{children}</div>
  </>
}

export function TeacherPrimaryActions({ children, more }) {
  return <div className="teacher-primary-actions">
    {children}
    {more && <TeacherActionMenu label="Thao tác khác" buttonClass="button secondary teacher-more-actions"
      triggerContent={<Icon name="more" />}>{more}</TeacherActionMenu>}
  </div>
}

export function TeacherGameplayLayout({ children, roster, pointer, speaking, finishEarly, liveRound }) {
  const [target, setTarget] = useState(null)
  return <ActionsTarget.Provider value={target}>
    <div className="teacher-workspace adaptive-teacher-workspace" data-live-round={liveRound}>
      <div className="teacher-workspace-main">{children}</div>
      <aside className="classroom-sidebar" id="classroom-sidebar" aria-label="Lớp học">
        {roster}
      </aside>
      <section className="teacher-control-panel" aria-label="Điều khiển trò chơi">
        <div className="teacher-control-actions" ref={setTarget} />
        {(pointer || speaking || finishEarly) && <div className="teacher-control-tools">
          {speaking}{pointer}{finishEarly}
        </div>}
      </section>
    </div>
  </ActionsTarget.Provider>
}
