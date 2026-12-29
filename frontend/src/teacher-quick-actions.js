// Presentation policy only. The server remains authoritative for all commands.
export function teacherQuickActions(view, pointerStep, connection) {
  const { room, round, intro } = view
  const lobby = room.state === 'LOBBY'
  const finished = room.state === 'FINISHED'
  const open = room.state === 'ROUND_OPEN'
  const revealed = room.state === 'ROUND_REVEALED'
  const live = Boolean(round && (open || revealed))
  const adventure = room.race?.adventure
  const stage = room.spaceOpen ? 'Đổi sao' : lobby ? 'Phòng chờ' : finished ? 'Tổng kết' : intro ? 'Giới thiệu từ' :
    revealed ? 'Đã công bố' : adventure && !round ? 'Đang trên đường' : 'Đang chơi'
  // Mirror RoomService.canPause(), including the adventure station restriction.
  const canSpeak = Boolean(intro || (open && round && room.mode !== 'SAY_IT'))
  const canPoint = Boolean(pointerStep && (room.spaceOpen || !lobby && !finished))
  const pointerConnected = connection === 'connected'
  let speechText = null
  if (intro) speechText = intro.word
  else if (live) {
    if (round.mystery) speechText = round.mystery.correct != null ? round.mystery.word : null
    else if (round.wheel) speechText = round.wheel.phase === 'REVIEWED' && round.wheel.mark ? round.wheel.answer?.word : null
    else if (round.findObjects) speechText = round.findObjects.prompt
    else if (!adventure || round) speechText = view.prompt
  }
  return { stage, canSpeak, canPoint, pointerConnected, speechText: typeof speechText === 'string' ? speechText.trim() : '',
    scope: JSON.stringify([room.code, room.gameId, room.state, Boolean(room.spaceOpen), intro?.stepId ?? round?.attemptId,
      round?.mystery?.clock?.phase, round?.wheel?.phase, round?.findObjects?.phase, adventure?.telemetry?.phase, connection]) }
}
