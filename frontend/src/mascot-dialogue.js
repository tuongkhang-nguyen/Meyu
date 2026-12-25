// Feedback lines: a short English cheer the pupil learns to recognise, then Vietnamese.
// Instructions stay fixed in teaching-classroom.jsx so pupils always know what to do.
const feedbackLines = Object.freeze({
  correct: [
    ['Great job', 'Con chọn đúng rồi!'],
    ['Well done', 'Con giỏi quá!'],
    ['Excellent', 'Con nhớ từ “{word}” rồi!'],
    ['Amazing', 'Con làm đúng rồi!'],
    ['Fantastic', 'Đúng rồi con!'],
  ],
  'spoken-correct': [
    ['Great job', 'Con nói đúng rồi!'],
    ['Well done', 'Con nói rõ lắm!'],
    ['Excellent', 'Con nói hay quá!'],
  ],
  'wheel-correct': [
    ['Great job', 'Con trả lời đúng rồi!'],
    ['Well done', 'Con giỏi quá!'],
    ['Excellent', 'Con làm đúng rồi!'],
  ],
  effort: [
    ['Nice try', 'Không sao đâu con!'],
    ['Good effort', 'Con đã cố gắng rồi!'],
    ['Keep going', 'Mình học thêm một chút nhé!'],
  ],
  'spoken-effort': [
    ['Nice try', 'Mình luyện thêm cùng cô nhé!'],
    ['Good effort', 'Mình nói lại cùng cô nhé!'],
    ['Keep going', 'Con nghe cô rồi nói theo nhé!'],
  ],
  'wheel-wrong': [
    ['Nice try', 'Cùng cô ôn lại nhé!'],
    ['Good effort', 'Mình ôn lại một chút nhé!'],
    ['Keep going', 'Mình học lại cùng cô nhé!'],
  ],
  retry: [
    ['Try again', 'Con thử lại nhé!'],
    ['You can do it', 'Con thử thêm lần nữa nhé!'],
    ['Take your time', 'Con cứ từ từ nhé!'],
  ],
  teacher: [
    ['Wonderful', 'Cô tặng con một ngôi sao!'],
    ['Good job', 'Cô tặng con một ngôi sao!'],
    ['Well done', 'Cô tặng con một ngôi sao!'],
  ],
  combo: [
    ['Amazing', 'Combo ×{combo}!'],
    ['Fantastic', 'Combo ×{combo}!'],
    ['Wonderful', 'Combo ×{combo}!'],
  ],
  complete: [
    ['You did it', 'Con đã học xong rồi!'],
    ['Wonderful work', 'Con đã học xong rồi!'],
    ['Great job', 'Con đã học xong rồi!'],
  ],
  'wheel-finished': [
    ['You did it', 'Con đã hoàn thành vòng quay!'],
    ['Wonderful work', 'Con đã hoàn thành vòng quay!'],
    ['Great job', 'Con đã hoàn thành vòng quay!'],
  ],
  'race-correct': [
    ['Great job', 'Xe chạy tiếp nào!'],
    ['Well done', 'Xe được tiếp sức rồi!'],
    ['Excellent', 'Xe tiến lên rồi!'],
  ],
  'race-incorrect': [
    ['Nice try', 'Cùng cô xem lại đáp án nhé!'],
    ['Good effort', 'Mình xem lại rồi đi tiếp nhé!'],
    ['Keep going', 'Xe vẫn đang chờ con!'],
  ],
  'race-nitro': [
    ['Wow', 'Nitro Boost!'],
    ['Amazing', 'Xe tăng tốc rồi!'],
    ['Fantastic', 'Xe chạy nhanh quá!'],
  ],
  'race-complete': [
    ['You did it', 'Con đã về đích!'],
    ['Wonderful work', 'Con đã về đích!'],
  ],
  'race-partial': [
    ['Good job', 'Con đã đi được một đoạn đường rồi!'],
    ['Good effort', 'Con đã đi được một đoạn đường rồi!'],
  ],
  'station-correct': [
    ['Great job', 'Xe khỏe hơn rồi!'],
    ['Well done', 'Sắp chạy tiếp được rồi!'],
    ['Excellent', 'Con giúp xe giỏi quá!'],
  ],
  'station-remembered': [
    ['You remembered it', 'Con nhớ giỏi quá!'],
    ['Excellent', 'Con nhớ ra rồi!'],
  ],
  'station-incorrect': [
    ['Nice try', 'Mình cùng xem lại nhé!'],
    ['Good effort', 'Cùng cô thử lại nhé!'],
    ['Keep going', 'Xe vẫn đang chờ con!'],
  ],
  'station-complete': [
    ['Ready to go', 'Mình đi tiếp nào!'],
    ['All done', 'Xe sẵn sàng rồi!'],
  ],
})

const nameEvery = 3
const maxNameLength = 14
const maxWordLength = 14

export const hasFeedbackLine = state => Object.hasOwn(feedbackLines, state)

// Repeated calls with the same state and key return the same line, so rendering twice is safe.
// A new key moves on to the next line, and every third new line addresses the pupil by name.
export function createFeedbackLines(random = Math.random) {
  const last = new Map()
  let count = 0
  return function feedbackLine(state, key, { name, word, combo } = {}) {
    if (!hasFeedbackLine(state)) return null
    const fits = word && word.length <= maxWordLength
    let current = last.get(state)
    if (!current || key != null && current.key !== key) {
      const lines = feedbackLines[state]
      let index = current ? (current.index + 1) % lines.length : Math.floor(random() * lines.length)
      if (lines[index][1].includes('{word}') && !fits) index = (index + 1) % lines.length
      count += 1
      current = { key, index, named: count % nameEvery === 0, word }
      last.set(state, current)
    }
    const [cheer, text] = feedbackLines[state][current.index]
    const calledName = current.named && name && name.length <= maxNameLength ? ', ' + name : ''
    return { cheer: cheer + calledName + '!', text: text.replace('{word}', () => current.word).replace('{combo}', combo) }
  }
}
