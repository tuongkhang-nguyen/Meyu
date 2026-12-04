const comboMessages = { 3: 'Great!', 5: 'Amazing!', 10: 'Super Star!' }

export function rewardChange(previous, next, id, complete = false) {
  if (!previous || !next || (!complete && next.sessionStars <= previous.sessionStars)) return null
  const manual = next.manualStars > previous.manualStars
  const milestone = next.combo > previous.combo && Object.hasOwn(comboMessages, next.combo) ? next.combo : null
  const correct = next.correct > previous.correct
  const wrong = next.evaluated > previous.evaluated && !correct
  const kind = complete ? 'complete' : manual ? 'teacher' : milestone ? 'combo' : correct ? 'correct' : 'effort'
  const message = complete ? 'You did it!' : manual ? 'Good effort!' : milestone ? comboMessages[milestone]
    : correct ? 'Great job!' : wrong ? 'Nice try!' : 'Well done!'
  return { id, kind, message, milestone, combo: correct && next.combo > previous.combo ? next.combo : null, correctDelta: next.correct - previous.correct,
    points: Math.max(0, next.score - previous.score), stars: Math.max(0, next.sessionStars - previous.sessionStars),
    before: { gameStars: previous.gameStars, sessionStars: previous.sessionStars },
    to: { gameStars: next.gameStars, sessionStars: next.sessionStars } }
}
