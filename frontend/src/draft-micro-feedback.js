import { useEffect, useRef } from 'react'

// Compare the committed history state, not button clicks: rejected/blocked
// actions never animate. Keep the DOM identity of inputs and cards unchanged.
export function draftFeedbackKeys(previous, next) {
  const old = new Map(previous.map((card, index) => [card.key, { card, index }]))
  const changed = next.filter((card, index) => {
    const before = old.get(card.key)
    return !before || before.index !== index || before.card.picture !== card.picture
  })
  return changed.slice(0, 3).map(card => card.key)
}

export function useDraftMicroFeedback(editorRef, cards, notice) {
  const previous = useRef({ cards, notice })
  useEffect(() => {
    const before = previous.current
    previous.current = { cards, notice }
    if (!notice || notice === before.notice || !notice.text.startsWith('Đã ')) return
    const editor = editorRef.current
    if (!editor || editor.closest('[data-reduce-motion]:not([data-reduce-motion="false"])')) return
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    if (media.matches) return
    const animations = []
    const play = (element, frames) => {
      if (!element?.animate) return
      const duration = parseFloat(getComputedStyle(element).getPropertyValue('--micro-feedback'))
      if (!Number.isFinite(duration) || duration <= 0) return
      animations.push(element.animate(frames, { duration, easing: 'ease-out' }))
    }
    const color = getComputedStyle(editor).getPropertyValue('--brand').trim()
    if (!color) return
    // Use only border/color, not motion of rows, focus, or scroll position.
    const keys = new Set(draftFeedbackKeys(before.cards, cards).map(String))
    for (const element of editor.querySelectorAll('.lesson-card[data-draft-card]')) {
      if (keys.has(element.dataset.draftCard)) play(element, [{ borderColor: color }, { borderColor: getComputedStyle(element).borderTopColor }])
    }
    const count = editor.querySelector('.lesson-section-heading > span')
    if (count) play(count, [{ color }, { color: getComputedStyle(count).color }])
    const direction = notice.text.startsWith('Đã hoàn tác:') ? 'Hoàn tác' : notice.text.startsWith('Đã làm lại:') ? 'Làm lại' : null
    if (direction) play(editor.querySelector(`.draft-history-button[aria-label="${direction}"] svg`), [{ opacity: .55 }, { opacity: 1 }])
    const cancel = () => animations.forEach(animation => animation.cancel())
    const onMotion = () => { if (media.matches) cancel() }
    media.addEventListener('change', onMotion)
    const observer = new MutationObserver(() => {
      if (editor.closest('[data-reduce-motion]:not([data-reduce-motion="false"])')) cancel()
    })
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-reduce-motion'] })
    return () => { cancel(); media.removeEventListener('change', onMotion); observer.disconnect() }
  }, [editorRef, cards, notice])
}
