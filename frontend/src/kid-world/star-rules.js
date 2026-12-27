// Luật tính sao mới: đúng ngay 2, sửa đúng 1, sai 0 và không bao giờ trừ sao.
export const starRules = { first: 2, fixed: 1, streakLength: 3, streakBonus: 1, finish: 3, cap: 30, replay: 3 }

// answers: 'first' đúng ngay, 'fixed' sai rồi sửa đúng, 'wrong' sai, 'skipped' bỏ qua.
export function gameStars(answers, { replay = false } = {}) {
  if (replay) return { first: 0, fixed: 0, streak: 0, finish: starRules.replay, total: starRules.replay, capped: false }
  let first = 0, fixed = 0, streak = 0, run = 0
  for (const answer of answers) {
    run = answer === 'first' ? run + 1 : 0
    if (answer === 'first') first += starRules.first
    if (answer === 'fixed') fixed += starRules.fixed
    if (run && run % starRules.streakLength === 0) streak += starRules.streakBonus
  }
  const sum = first + fixed + streak + starRules.finish
  return { first, fixed, streak, finish: starRules.finish, total: Math.min(starRules.cap, sum), capped: sum > starRules.cap }
}
