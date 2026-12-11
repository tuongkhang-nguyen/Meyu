// Presentation policy only. The server remains authoritative for all commands.
export function teacherQuickActions(view, pointerStep, connection) {
  const { room, round, intro, relay } = view
  const lobby = room.state === 'LOBBY'
  const finished = room.state === 'FINISHED'
  const open = room.state === 'ROUND_OPEN'
  const revealed = room.state === 'ROUND_REVEALED'
  const live = Boolean(round && (open || revealed))
  const adventure = room.race?.adventure
  const stage = lobby ? 'Phòng chờ' : finished ? 'Tổng kết' : intro ? 'Giới thiệu từ' :
    revealed ? 'Đã công bố' : adventure && !round ? 'Đang trên đường' : 'Đang chơi'
  // Mirror RoomService.canPause(), including adventure station and relay restrictions.
  const canSpeak = Boolean(intro || (open && round && room.mode !== 'SAY_IT' && !relay && room.mode !== 'RELAY'))
  const canPoint = Boolean(pointerStep && !lobby && !finished)
  const pointerConnected = connection === 'connected'
  let speechText = null
  if (intro) speechText = intro.word
  else if (live) {
    if (round.mystery) speechText = round.mystery.correct != null ? round.mystery.word : null
    else if (round.wheel) speechText = round.wheel.phase === 'REVIEWED' && round.wheel.mark ? round.wheel.answer?.word : null
    else if (round.findObjects) speechText = round.findObjects.prompt
    else if (!relay && room.mode !== 'RELAY' && (!adventure || round)) speechText = view.prompt
  }
  return { stage, canSpeak, canPoint, pointerConnected, speechText: typeof speechText === 'string' ? speechText.trim() : '',
    scope: JSON.stringify([room.code, room.gameId, room.state, intro?.stepId ?? round?.attemptId,
      round?.mystery?.clock?.phase, round?.wheel?.phase, round?.findObjects?.phase, relay?.stage, adventure?.telemetry?.phase, connection]) }
}
