// Máy bé báo cho cô biết bé đang ở đâu trong không gian, bằng vài tên ngắn. Máy cô tự vẽ lại màn hình từ các tên đó.
// Tên các trường khớp với RoomSockets.Place trên máy chủ.
const longest = 480, spacing = 160, touchSpacing = 2500, retryAfter = 600

const kept = place => Object.fromEntries(Object.entries(place).filter(([, value]) => value != null && value !== '' && value.length !== 0))

// send trả về false khi mạng chưa sẵn sàng, lúc đó thử lại sau với vị trí mới nhất.
export function createReporter(send, clock = () => performance.now()) {
  let place = null, revision, touched = false, dirty = false, timer = null, due = 0, last = -Infinity
  function flush() {
    timer = null
    if (!place) return
    const frame = { ...place, v: revision, ...(touched && { q: true }) }
    if (JSON.stringify(frame).length > longest) return
    if (!send(frame)) return plan(retryAfter)
    touched = dirty = false
    last = clock()
  }
  function plan(wait) {
    const at = clock() + wait
    if (timer != null && due <= at) return
    clearTimeout(timer)
    due = at
    timer = setTimeout(flush, wait)
  }
  const soon = gap => plan(Math.max(0, gap - (clock() - last)))
  return {
    move(next) { place = kept(next); dirty = true; soon(spacing) },
    saved(next) { if (next !== revision) { revision = next; if (place) soon(spacing) } },
    touch() { touched = true; if (!dirty) soon(touchSpacing) },
    again() { if (place) soon(spacing) },
    leave() { clearTimeout(timer); timer = null; place = null; last = -Infinity; send({ o: true }) },
  }
}

// Vị trí mới nhất của từng bé trên máy cô. Để riêng ngoài trang của cô nên bé di chuyển không làm cả trang vẽ lại.
export function createPlaces(clock = () => performance.now()) {
  let all = {}
  const listeners = new Set()
  const tell = next => { all = next; listeners.forEach(listener => listener()) }
  return {
    get: () => all,
    set: ({ p, a, f }) => tell({ ...all, [p]: { ...f, touchedAt: clock() - a } }),
    clear: () => { if (Object.keys(all).length) tell({}) },
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener) },
  }
}
