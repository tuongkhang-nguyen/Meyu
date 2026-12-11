// Presentation only: correctness is never inferred or exposed before the authoritative reveal.
export function answerCue(revealed, selected, correct) {
  if (revealed && correct) return { kind: 'right', icon: 'check', description: 'Đáp án đúng' }
  if (revealed && selected) return { kind: 'wrong', icon: 'close', description: 'Con chọn chưa đúng' }
  if (selected) return { kind: 'chosen', icon: 'picked', description: 'Lựa chọn hiện tại' }
  return null
}
