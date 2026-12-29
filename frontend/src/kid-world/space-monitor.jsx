import React, { memo, useDeferredValue, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { Animal } from '../art.jsx'
import { LoadingState } from '../loading-state.jsx'
import { fetchJson } from '../room.js'
import { KidWorld } from './kid-world.jsx'
import { isQuiet, placeText, readPlace } from './places.js'
import { isPupil, pupilEndpoint, toKid } from './pupils.js'

const retryAfter = 3000, checkEvery = 2000
const Screen = memo(KidWorld)
const ignore = () => {}

// Chỉ đọc hồ sơ bé. Đọc lại khi máy bé báo vừa lưu đồ mới, và giữ hình cũ trong lúc chờ.
function useWatchedKid(id, revision) {
  const [pupils, setPupils] = useState({})
  const [attempt, setAttempt] = useState(0)
  const pupil = pupils[id]
  useEffect(() => {
    if (!id || pupil && (!revision || pupil.revision === revision)) return
    const controller = new AbortController()
    let timer
    fetchJson(pupilEndpoint + '/' + id, undefined, controller.signal, undefined, { expected: isPupil })
      .then(found => { if (!controller.signal.aborted) setPupils(old => ({ ...old, [id]: found })) })
      .catch(() => { if (!controller.signal.aborted) timer = setTimeout(() => setAttempt(count => count + 1), retryAfter) })
    return () => { controller.abort(); clearTimeout(timer) }
  }, [id, revision, attempt])
  return useMemo(() => pupil && toKid(pupil), [pupil])
}

// Màn hình của bé trên trang của cô, chỉ để xem. Cô chỉ cho bé bằng Con trỏ của cô, bé vẫn tự bấm.
export function SpaceMonitor({ seats, places, watched, onWatch, pointing, pointerTool, calm }) {
  const all = useSyncExternalStore(places.subscribe, places.get)
  const [, check] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => check(count => count + 1), checkEvery)
    return () => clearInterval(timer)
  }, [])
  const seat = seats.find(item => item.id === watched), frame = all[watched]
  // Vẽ lại cả căn phòng là việc nặng nhất, nên nhường cho con trỏ và các nút của cô chạy trước.
  const later = useDeferredValue(frame), drawn = useDeferredValue(watched) === watched ? later : frame
  const place = useMemo(() => readPlace(drawn), [drawn])
  const kid = useWatchedKid(watched, frame?.v)
  const comfort = useMemo(() => ({ calm }), [calm])
  const describe = item => item.taken ? placeText(all[item.id]) : 'chưa vào phòng'
  const quiet = seats.filter(item => item.taken && isQuiet(all[item.id]))
  if (!seat) return <p className="space-watch-empty">Chưa có bé nào trong phòng.</p>

  return <>
    <div className="space-head">{seats.length > 1 && <div className="space-kids" role="group" aria-label="Chọn bé để xem">
      {seats.map(item => <button key={item.id} type="button" className="space-kid" aria-pressed={item === seat} disabled={!item.taken}
        data-quiet={quiet.includes(item) || undefined} onClick={() => onWatch(item.id)}>
        <Animal animal={item.avatar} />
        <span><strong>{item.name}</strong><small>{quiet.includes(item) ? 'có thể cần giúp' : describe(item)}</small></span>
      </button>)}
    </div>}
    <p className="room-space-open" role="status" data-quiet={quiet.includes(seat) || undefined}>
      {quiet.includes(seat) ? <><strong>{seat.name} có thể cần giúp.</strong> Bé chưa chạm màn hình một lúc rồi. {pointing ? 'Cô bấm vào một món để chỉ cho bé nhé.' : 'Cô bật Con trỏ của cô rồi bấm vào món cần chỉ nhé.'}</>
        : <><strong>{seat.name} {describe(seat)}.</strong> {pointing ? 'Cô bấm vào đâu, máy bé sáng ở đó.' : 'Cô chỉ xem, bé tự bấm.'}</>}
    </p>{pointerTool}</div>
    {place && kid ? <div inert={!pointing}><Screen key={kid.id} kid={kid} watch={place} onChange={ignore} onLeave={ignore} comfort={comfort} onComfort={ignore} /></div>
      : <div className="space-watch-empty">{frame?.o ? <><Animal animal={seat.avatar} /><p>{seat.name} đã xong và đang ở phòng chờ.</p></>
        : <LoadingState variant="page">Đang chờ màn hình của {seat.name}…</LoadingState>}</div>}
  </>
}
