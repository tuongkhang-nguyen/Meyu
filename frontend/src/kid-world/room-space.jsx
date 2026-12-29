import React, { memo, useCallback, useEffect, useMemo, useState } from 'react'
import { LoadingState } from '../loading-state.jsx'
import { KidWorld } from './kid-world.jsx'
import { createReporter } from './place-store.js'
import { roomSource, usePupils } from './use-pupils.js'

const retryAfter = 3000

// Không gian của bé trong phòng học, chỉ có mặt khi cô đang mở. wallet: số sao máy chủ vừa báo cho phòng.
// sendPlace: báo cho cô biết bé đang ở đâu, đang xem món nào.
export const RoomSpace = memo(function RoomSpace({ code, wallet, calm, onLeave, sendPlace, connected }) {
  const { pupils, kids, error, change, refresh, retry } = usePupils(true, useMemo(() => roomSource(code), [code]))
  const [comfort, setComfort] = useState({ calm })
  const kid = pupils?.[0] && kids[pupils[0].id]

  const reporter = useMemo(() => createReporter(sendPlace), [sendPlace])
  const move = useCallback(place => reporter.move(place), [reporter])
  const touch = () => reporter.touch()
  useEffect(() => () => reporter.leave(), [reporter])
  useEffect(() => { if (connected) reporter.again() }, [connected])
  useEffect(() => { reporter.saved(pupils?.[0]?.revision) }, [pupils])

  // Cô vừa tặng sao: số trong phòng khác số trên màn hình thì hỏi lại máy chủ. Đang lưu dở thì usePupils tự bỏ qua.
  useEffect(() => {
    if (!kid || kid.wallet === wallet) return
    const timer = setTimeout(refresh, 400)
    return () => clearTimeout(timer)
  }, [wallet, kid?.wallet])
  // Bé không phải tự bấm thử lại khi mạng chập chờn.
  useEffect(() => {
    if (!error?.retry) return
    const timer = setTimeout(retry, retryAfter)
    return () => clearTimeout(timer)
  }, [error])

  if (!kid) return <LoadingState variant="page" student>MeYu đang mở phòng của con…</LoadingState>
  return <section className="room-space" onPointerDownCapture={touch} onKeyDownCapture={touch}>
    {error && <p className="ui-feedback" data-tone="info" role="status">{error.retry ? 'MeYu đang cất đồ cho con. Con chờ một chút nhé!' : 'MeYu vừa cập nhật lại phòng của con.'}</p>}
    <KidWorld kid={kid} onChange={change} comfort={comfort} onComfort={setComfort} full onLeave={onLeave} onPlace={move} />
  </section>
})
