export const mascotExpressions = Object.freeze({
  welcome: { label: 'Chào đón', fallback: 'waving', animation: 'fade', messageGroup: 'WELCOME' },
  reading: { label: 'Đọc sách', fallback: 'default' },
  'sentence-reading': { label: 'Đọc câu', fallback: 'happy' },
  'point-right': { label: 'Chỉ sang phải', fallback: 'encouraging' },
  'point-left': { label: 'Chỉ sang trái', fallback: 'encouraging' },
  listening: { label: 'Lắng nghe', fallback: 'happy', messageGroup: 'LISTENING' },
  teaching: { label: 'Giảng bài', fallback: 'encouraging' },
  clapping: { label: 'Vỗ tay', fallback: 'celebrating', animation: 'pop', messageGroup: 'CORRECT' },
  'thumbs-up': { label: 'Giơ ngón cái', file: 'proud.webp', animation: 'pop', messageGroup: 'CORRECT' },
  trophy: { label: 'Trao cúp', fallback: 'thumbs-up', animation: 'celebrate', messageGroup: 'COMPLETED' },
  magic: { label: 'Phép thuật', fallback: 'excited', animation: 'sparkle' },
  cheering: { label: 'Cổ vũ', fallback: 'celebrating', animation: 'bounce', messageGroup: 'CORRECT' },
  goodbye: { label: 'Tạm biệt', fallback: 'waving', animation: 'sway', messageGroup: 'GOODBYE' },
  default: { label: 'Mặc định', file: 'happy.webp' },
  excited: { label: 'Hào hứng', file: 'excited.webp', animation: 'bounce' },
  celebrating: { label: 'Ăn mừng', file: 'celebrating.webp', animation: 'celebrate', messageGroup: 'CORRECT' },
  encouraging: { label: 'Động viên', file: 'encouraging.webp', animation: 'fade', messageGroup: 'INCORRECT' },
  wink: { label: 'Nháy mắt', file: 'playful_wink_.webp', compact: true, animation: 'pop' },
  concerned: { label: 'Lo lắng', file: 'sad.webp', compact: true },
  happy: { label: 'Vui vẻ', file: 'happy.webp', animation: 'fade' },
  heart: { label: 'Yêu thương', file: 'loving.webp', animation: 'pop', messageGroup: 'INCORRECT' },
  waving: { label: 'Vẫy tay', file: 'waving.webp', animation: 'sway', messageGroup: 'WELCOME' },
  laughing: { label: 'Cười lớn', file: 'laughing.webp', compact: true },
  surprised: { label: 'Ngạc nhiên', file: 'surprised.webp' },
  sleeping: { label: 'Đang ngủ', file: 'sleeping.webp' },
  thinking: { label: 'Đang suy nghĩ', fallback: 'happy', messageGroup: 'THINKING' },
  sad: { fallback: 'concerned' },
  winking: { fallback: 'wink' },
  loving: { fallback: 'heart' },
  proud: { fallback: 'thumbs-up' },
})

export const mascotExpressionByState = Object.freeze({
  IDLE: 'default',
  WELCOME: 'welcome',
  READING: 'reading',
  LISTENING: 'listening',
  TEACHING: 'teaching',
  WAITING: 'happy',
  THINKING: 'thinking',
  HINT: 'wink',
  GAME_START: 'magic',
  CORRECT: 'celebrating',
  INCORRECT: 'encouraging',
  STREAK: 'excited',
  CELEBRATING: 'celebrating',
  COMPLETED: 'trophy',
  GOODBYE: 'goodbye',
})

export const mascotMessages = Object.freeze({
  WELCOME: ['Hello!', 'Welcome!', 'Ready to learn?', 'Nice to see you!'],
  LISTENING: ['Listen carefully!', 'Can you hear it?'],
  THINKING: ['Take your time!', "Let's think!"],
  CORRECT: ['Great job!', 'Amazing!', 'Well done!', 'Fantastic!', 'Excellent!'],
  INCORRECT: ['Nice try!', 'Keep going!', 'You can do it!', 'Good effort!'],
  COMPLETED: ['You did it!', 'Wonderful work!', "I'm proud of you!"],
  GOODBYE: ['See you next time!', 'Bye-bye!'],
})

export function mascotExpressionFor(id) {
  return Object.hasOwn(mascotExpressions, id) ? mascotExpressions[id] : mascotExpressions.default
}

export function mascotArtworkFor(id) {
  const expression = mascotExpressionFor(id)
  const substitute = mascotExpressionFor(expression.fallback)
  const { file, compact } = expression.file ? expression : substitute
  return { src: '/mascots/' + (file ?? mascotExpressions.default.file), compact }
}
