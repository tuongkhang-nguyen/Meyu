// Where a dragged card lands: it swaps with a neighbour once its leading edge passes that neighbour's middle.
export function dropIndex(boxes, from, offset) {
  const top = boxes[from].top + offset
  const bottom = top + boxes[from].height
  const middle = index => boxes[index].top + boxes[index].height / 2
  let to = from
  while (to < boxes.length - 1 && bottom > middle(to + 1)) to++
  if (to === from) while (to > 0 && top < middle(to - 1)) to--
  return to
}

const startDistance = 5
const scrollZone = { top: 84, bottom: 44 }
const scrollStep = 6

// Drags one list item by its handle. Only styles change while dragging; React reorders after the drop.
export function startCardDrag(event, onDrop) {
  if (event.button) return
  const handle = event.currentTarget
  const item = handle.closest('li')
  const list = item.parentElement
  const items = [...list.children]
  const from = items.indexOf(item)
  const boxes = items.map(element => ({ top: element.offsetTop, height: element.offsetHeight }))
  const step = boxes[from].height + (boxes.length > 1 ? Math.max(0, boxes[1].top - boxes[0].top - boxes[0].height) : 0)
  const startY = event.clientY + window.scrollY
  let y = event.clientY
  let to = from
  let dragging = false
  let frame

  function place() {
    const offset = y + window.scrollY - startY
    if (!dragging) {
      if (Math.abs(offset) < startDistance) return
      dragging = true
      item.classList.add('is-dragged')
      list.classList.add('is-sorting')
    }
    item.style.transform = `translateY(${offset}px)`
    to = dropIndex(boxes, from, offset)
    items.forEach((element, index) => {
      if (index === from) return
      element.style.transform = index > from && index <= to ? `translateY(-${step}px)`
        : index < from && index >= to ? `translateY(${step}px)` : ''
    })
  }

  function tick() {
    if (!item.isConnected) return finish(false)
    if (dragging) {
      const speed = y < scrollZone.top ? -scrollStep : y > window.innerHeight - scrollZone.bottom ? scrollStep : 0
      if (speed) { window.scrollBy({ top: speed, behavior: 'instant' }); place() }
    }
    frame = requestAnimationFrame(tick)
  }

  function finish(accepted) {
    cancelAnimationFrame(frame)
    handle.removeEventListener('pointermove', onMove)
    handle.removeEventListener('pointerup', onUp)
    handle.removeEventListener('pointercancel', onCancel)
    handle.removeEventListener('lostpointercapture', onCancel)
    document.removeEventListener('keydown', onKey, true)
    if (!dragging) return
    list.classList.remove('is-sorting')
    item.classList.remove('is-dragged')
    items.forEach(element => { element.style.transform = '' })
    if (accepted && to !== from) onDrop(to - from)
  }

  const onMove = move => { y = move.clientY; place() }
  const onUp = () => finish(true)
  const onCancel = () => finish(false)
  const onKey = key => {
    if (key.key !== 'Escape') return
    key.preventDefault()
    finish(false)
  }

  handle.setPointerCapture(event.pointerId)
  handle.addEventListener('pointermove', onMove)
  handle.addEventListener('pointerup', onUp)
  handle.addEventListener('pointercancel', onCancel)
  handle.addEventListener('lostpointercapture', onCancel)
  document.addEventListener('keydown', onKey, true)
  frame = requestAnimationFrame(tick)
}
