const messages = {
  ROOM_NOT_FOUND: 'Không tìm thấy phòng. Hãy kiểm tra lại link mời.',
  ROOM_FULL: 'Phòng đã đủ 6 bé. Hãy báo cô nhé!',
  ROOM_CLOSED: 'Cô đã đóng phòng chơi.',
  ROOM_EXPIRED: 'Phòng chơi đã hết hạn.',
  ROOM_EXTENSION_LIMIT: 'Phòng đã đạt thời gian tối đa. Cô có thể mở phòng mới.',
  ROOM_FINISHED: 'Lớp đã chơi xong rồi!',
  INVALID_AVATAR: 'Con hãy chọn một con vật trong phòng nhé!',
  PLAYER_NOT_FOUND: 'Cô hãy chọn lại bé từ danh sách trong phòng.',
  PLAYER_REMOVED: 'Cô đã mời con ra khỏi phòng, con có thể chọn con vật để vào lại nhé!',
  REJOIN_INVALID: 'Mã vào lại đã hết hạn hoặc chưa đúng. Con nhờ cô cấp mã mới nhé!',
  REJOIN_LIMIT: 'Phòng đã thử nhiều mã. Con chờ một phút rồi nhờ cô thử lại nhé!',
  REJOIN_ALREADY_JOINED: 'Trình duyệt này đã có một chỗ trong phòng.',
  TEACHER_ONLY: 'Cô mở link điều khiển trong trình duyệt đã dùng để tạo phòng nhé.',
  ORIGIN_DENIED: 'Cô mở lại link trên địa chỉ web của lớp rồi thử thao tác lại nhé.',
  TEACHER_SESSION: 'Đây là phiên giáo viên. Hãy mở link mời trong trình duyệt khác để thử vai bé.',
  CHILD_ONLY: 'Con cần tham gia phòng trước.',
  TEACHER_ACCESS_CODE: 'Mã giáo viên chưa đúng. Cô kiểm tra lại nhé.',
  TEACHER_ACCESS_LIMIT: 'Cô chờ một phút rồi nhập lại mã giáo viên nhé.',
  NO_PLAYERS: 'Cô mời ít nhất một bé vào phòng rồi bấm Bắt đầu nhé.',
  RELAY_NEEDS_PLAYERS: 'Cần ít nhất hai bé để bắt đầu tiếp sức.',
  RELAY_NEEDS_CARDS: 'Cần ít nhất bốn thẻ có hình để chơi tiếp sức.',
  RELAY_WAIT_TURN: 'Chờ đến lượt con nhé!',
  RELAY_TRY_AGAIN: 'Thử một hình khác nhé!',
  INVALID_DISPLAY_NAME: 'Tên hiển thị cần có từ 1 đến 32 ký tự trên một dòng.',
  PLAYER_NAME_REQUIRED: 'Con điền tên trước nhé!',
  LIBRARY_TEACHER_ONLY: 'Cô mở thư viện bằng trình duyệt của mình rồi vào phiên giáo viên nhé.',
  LESSON_NOT_FOUND: 'Cô về Thư viện bài học và chọn lại bài cần mở nhé.',
  LESSON_INVALID: 'Cô kiểm tra các ô được đánh dấu nhé.',
  LESSON_SIZE: 'Một bài có thể lưu tối đa 30 thẻ.',
  LESSON_NAME: 'Tên bài dài tối đa 100 ký tự.',
  LESSON_NOTE: 'Chủ đề hoặc ghi chú dài tối đa 500 ký tự.',
  READ_PROMPT: 'Câu đọc cần nằm trên một dòng và dài tối đa 240 ký tự.',
  SENTENCE_FRAME_BLANK: 'Câu cần đúng một chỗ trống gồm ba dấu gạch dưới (___).',
  REQUIRED_NAME: 'Cô hãy đặt tên bài.',
  REQUIRED_WORD: 'Nhập một từ hoặc cụm từ tiếng Anh.',
  REQUIRED_PICTURE: 'Chọn hoặc tải lên một hình cho thẻ này.',
  REQUIRED_MEANING: 'Nhập nghĩa tiếng Việt cho thẻ này.',
  NOT_ENOUGH_CARDS: 'Số thẻ phải ít nhất bằng số phương án mỗi vòng.',
  INVALID_GAME_SETTINGS: 'Cô hãy chọn kiểu chơi và số phương án mỗi vòng.',
  DUPLICATE_PROMPT: 'Hai thẻ có câu đọc giống nhau. Cô hãy đổi câu đọc.',
  IMAGE_FORMAT: 'Hãy chọn một ảnh JPG, PNG hoặc WebP hợp lệ.',
  IMAGE_SIZE: 'Ảnh tải lên cần nhỏ hơn hoặc bằng 5 MB.',
  EXCEL_FORMAT: 'Cô chọn một file Excel .xlsx hợp lệ hoặc tải lại mẫu.',
  EXCEL_TOO_LARGE: 'File Excel quá lớn. Cô chia từ vựng thành các file .xlsx nhỏ hơn, tối đa 5 MB.',
  EXCEL_SHEET: 'File thiếu tab Tu_vung. Cô đổi đúng tên tab hoặc tải lại mẫu.',
  EXCEL_HEADER: 'Dòng 1 của Tu_vung cần đúng ba tiêu đề theo mẫu. Cô kiểm tra thứ tự cột A, B và C.',
  EXCEL_EMPTY: 'Tab Tu_vung chưa có dữ liệu. Cô điền từ vựng từ dòng 2.',
  IMAGE_DIMENSIONS: 'Ảnh vượt quá 16 triệu điểm ảnh. Cô hãy giảm kích thước ảnh.',
  IMAGE_NOT_FOUND: 'Ảnh này không còn trong thư viện. Cô hãy chọn ảnh khác.',
  STORAGE_ERROR: 'Cô thử mở hoặc lưu bài lại. Nếu vẫn lỗi, báo người quản trị kiểm tra thư mục dữ liệu.',
  VOCABULARY_UNAVAILABLE: 'Cô tải lại trang. Nếu vẫn chưa mở được thư viện, báo người quản trị.',
  VOCABULARY_SIZE: 'Cô hãy nhập từ 3 đến 10 từ cho bộ từ vựng.',
  VOCABULARY_WORD: 'Từ tiếng Anh cần nằm trên một dòng và dài tối đa 100 ký tự.',
  VOCABULARY_MEANING: 'Nghĩa tiếng Việt cần nằm trên một dòng và dài tối đa 160 ký tự.',
  VOCABULARY_PICTURE: 'Cô hãy chọn một hình có sẵn hoặc tải lên một ảnh.',
  DUPLICATE_WORD: 'Hai dòng đang dùng cùng một từ tiếng Anh. Cô hãy đổi một từ.',
  DUPLICATE_PICTURE: 'Hai từ đang dùng cùng một hình. Cô hãy chọn hình khác.',
  DUPLICATE_MEANING: 'Hai từ đang dùng cùng một nghĩa. Cô hãy chọn nghĩa khác.',
  STALE_ATTEMPT: 'Cô vừa sang lượt mới. Mình tiếp tục ở màn hiện tại nhé!',
  STALE_PAUSE: 'Trạng thái “Cô đang nói” vừa đổi. Cô xem lại nút rồi thử tiếp nhé.',
  STALE_GAME: 'Bài trong phòng vừa thay đổi. Cô mở lại phần chọn bài nhé.',
  ROUND_NOT_READY: 'Chờ các thẻ sẵn sàng rồi chọn nhé!',
  INVALID_CHOICE: 'Con nhìn lại các thẻ đang hiện rồi chạm một đáp án nhé!',
  ALREADY_CHOSEN: 'Con đã chọn hình cho lượt này rồi.',
  WAITING_FOR_CHOICES: 'Cô có thể chờ thêm hoặc mở đáp án ngay.',
  INVALID_STATE: 'Phòng vừa chuyển bước. Hãy thử lại ở màn hình hiện tại.',
  INVALID_REQUEST: 'Tải lại trang rồi thử thao tác một lần nữa nhé.',
  NETWORK: 'Chưa nhận được xác nhận. Kiểm tra mạng và chờ phòng nối lại rồi thử tiếp nhé.',
  SPEECH_UNAVAILABLE: 'Thiết bị chưa phát được giọng tiếng Anh.',
  NO_HARD_WORDS: 'Bài này chưa có từ cần tạo bài ôn.',
  REPORT_NOT_FOUND: 'Không tìm thấy tổng kết của trò này.',
}

export const connectionMessages = {
  connecting: 'Đang kết nối…',
  connected: 'Đã kết nối',
  checking: 'Đang kiểm tra kết nối…',
  reconnecting: 'Mất kết nối · Đang nối lại…',
}

export const maxDisplayName = 32

export function isPlayerName(name) {
  const value = name.trim()
  return value.length <= maxDisplayName && /[^\p{White_Space}\p{Cf}]/u.test(value) && !/[\p{Cc}\u2028\u2029]/u.test(value)
}
const audioKey = 'little-english-quest.audio'

export function audioPreference() {
  try {
    return globalThis.localStorage?.getItem(audioKey) !== 'off'
  } catch {
    return true
  }
}

export function saveAudioPreference(enabled) {
  try {
    globalThis.localStorage?.setItem(audioKey, enabled ? 'on' : 'off')
  } catch {
    // The in-memory setting still applies.
  }
}

export function choiceAudioText(round, mode, choice) {
  if (mode === 'LISTEN_PICTURE') return round.choiceWords?.[choice]
  if (mode === 'FARM') return choice
  return round.labels?.[choice]
}

export function messageFor(code) {
  return messages[code] || 'Tải lại trang rồi thử lại nhé. Nếu vẫn lỗi, báo người hỗ trợ kiểm tra.'
}

export class RequestError extends Error {
  constructor(code, issues) {
    super(messageFor(code))
    this.code = code
    this.issues = issues
  }
}

export async function fetchJson(path, body, signal) {
  const isUpload = body instanceof FormData
  const controller = new AbortController()
  const cancel = () => controller.abort()
  const timeout = setTimeout(cancel, isUpload ? 60_000 : 8000)
  if (signal?.aborted) cancel()
  signal?.addEventListener('abort', cancel, { once: true })
  const options = { signal: controller.signal }
  if (body !== undefined) {
    Object.assign(options, {
      method: 'POST',
      ...(isUpload
        ? { body }
        : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    })
  }
  try {
    const response = await fetch(path, options)
    const data = await response.json()
    if (!response.ok) throw new RequestError(data.code || 'NETWORK', data.issues)
    return data
  } catch (error) {
    if (error instanceof RequestError) throw error
    throw new RequestError('NETWORK')
  } finally {
    clearTimeout(timeout)
    signal?.removeEventListener('abort', cancel)
  }
}

export function acceptSnapshot(current, incoming) {
  return current && (current.room.code !== incoming.room.code ||
    current.room.revision >= incoming.room.revision) ? current : incoming
}

export function attemptKey(round) {
  return round ? round.attemptId : 'lobby'
}

export function roomRoute(path) {
  const match = /^\/(join|teacher)\/([A-HJ-NP-Z2-9]{8})\/?$/i.exec(path)
  return match ? { page: match[1].toLowerCase(), code: match[2].toUpperCase() } : null
}

export function screenRoute(path) {
  const match = /^\/teacher\/([A-HJ-NP-Z2-9]{8})\/screen\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\/?$/i.exec(path)
  return match ? { code: match[1].toUpperCase(), playerId: match[2].toLowerCase() } : null
}

export function roomReportText({ report, lessonName, nameFor }) {
  const termText = ({ word, meaning }) => meaning ? word + ' (' + meaning + ')' : word
  const lines = ['Tổng kết · ' + lessonName]
  for (const player of report.players) {
    const score = player.firstCorrect + '/' + report.totalWords + ' từ đúng ngay lần đầu'
    const participation = player.participatedRounds + '/' + report.totalRounds + ' câu đã tham gia'
    const mistakes = player.mistakes.length ? ' · Từ nhầm: ' + player.mistakes.map(termText).join(', ') : ''
    lines.push(nameFor(player) + ' · ' + score + ' · ' + participation + mistakes)
  }
  if (report.hardWords.length) {
    lines.push('Từ khó của cả lớp: ' + report.hardWords.map(item => termText(item.term)).join(', '))
  }
  return lines.join('\n')
}
