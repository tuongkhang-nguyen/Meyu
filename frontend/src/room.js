import { maxLessonCards } from './lesson.js'

const messages = {
  BACKUP_BUSY: 'Meyu đang xử lý hoặc có thay đổi dữ liệu. Cô thử lại sau nhé.',
  BACKUP_INVALID: 'Tệp sao lưu không hợp lệ hoặc có dữ liệu, hình ảnh bị thiếu.',
  BACKUP_VERSION: 'Phiên bản tệp sao lưu này chưa tương thích với Meyu.',
  BACKUP_CHECKSUM: 'Nội dung tệp sao lưu đã thay đổi hoặc bị lỗi.',
  BACKUP_LIMIT: 'Tệp sao lưu vượt giới hạn dung lượng hoặc số tệp.',
  BACKUP_DISK: 'Máy chủ không còn đủ dung lượng trống cho thao tác này.',
  BACKUP_IO: 'Meyu gặp lỗi khi đọc hoặc ghi dữ liệu sao lưu.',
  BACKUP_TIMEOUT: 'Thao tác sao lưu hoặc khôi phục đã quá thời gian.',
  BACKUP_TICKET: 'Lượt tải hoặc kiểm tra tệp đã hết hạn. Cô thử lại nhé.',
  BACKUP_CONFIRM: 'Cô cần xác nhận thay thế dữ liệu hiện tại.',
  BACKUP_ACTIVE_WORK: 'Cô đóng các phòng học đang mở và hoàn tất hoặc hủy lượt nhập PDF trước khi khôi phục.',
  BACKUP_ROLLED_BACK: 'Khôi phục chưa hoàn tất. Máy chủ đã trả lại dữ liệu cũ.',
  BACKUP_RECOVERY_REQUIRED: 'Một lượt khôi phục bị gián đoạn. Cô vào Sao lưu & Khôi phục để xử lý trước khi chỉnh sửa.',
  CLOUD_BACKUP_DISABLED: 'Sao lưu Google Drive đang tắt.',
  CLOUD_BACKUP_NOT_CONFIGURED: 'Máy chủ chưa có đủ cấu hình Google Drive.',
  CLOUD_BACKUP_BUSY: 'Một thao tác với Google Drive đang diễn ra.',
  CLOUD_BACKUP_ACTIVE_WORK: 'Cô đóng phòng học và hoàn tất hoặc hủy lượt nhập PDF trước khi sao lưu lên Google Drive.',
  CLOUD_BACKUP_AUTH: 'Google không chấp nhận quyền hiện tại. Quản trị viên cần cấp lại quyền cho Meyu.',
  CLOUD_BACKUP_PERMISSION: 'Tài khoản Google chưa có quyền ghi vào thư mục sao lưu.',
  CLOUD_BACKUP_FOLDER: 'Cần thư mục Meyu Backups riêng tư mà tài khoản Google được phép ghi.',
  CLOUD_BACKUP_QUOTA: 'Google Drive đã chạm giới hạn dung lượng hoặc số lượt truy cập.',
  CLOUD_BACKUP_NETWORK: 'Kết nối với Google Drive bị gián đoạn. Cô thử lại sau nhé.',
  CLOUD_BACKUP_TIMEOUT: 'Kết nối với Google Drive đã quá thời gian.',
  CLOUD_BACKUP_REMOTE: 'Google Drive chưa xử lý được yêu cầu.',
  CLOUD_BACKUP_RESPONSE: 'Google Drive trả về thông tin không hợp lệ.',
  CLOUD_BACKUP_INTEGRITY: 'Meyu chưa xác minh được tệp trên Google Drive. Không ghi nhận lượt sao lưu này.',
  CLOUD_BACKUP_INTERRUPTED: 'Lượt sao lưu đã bị gián đoạn.',
  CLOUD_BACKUP_DELETE_TARGET: 'Không tìm thấy bản sao lưu hợp lệ do Meyu quản lý.',
  CLOUD_BACKUP_LAST: 'Cần giữ lại ít nhất một bản sao lưu đã xác minh.',
  CLOUD_BACKUP_DELETE_CONFIRM: 'Cô cần xác nhận trước khi xóa vĩnh viễn.',
  CLOUD_BACKUP_DELETED_TRASH: 'Đã chuyển bản sao lưu vào thùng rác Google Drive.',
  CLOUD_BACKUP_DELETED_PERMANENT: 'Đã xóa vĩnh viễn bản sao lưu khỏi Google Drive.',
  CLOUD_BACKUP_RETENTION_SAVED: 'Đã lưu cách dọn bản sao lưu cũ.',
  PDF_SIZE: 'Tệp PDF vượt quá 100 MB. Cô chọn tệp nhỏ hơn nhé.',
  PDF_FORMAT: 'Tệp PDF không hợp lệ hoặc bị lỗi. Cô thử mở tệp trên máy rồi chọn lại.',
  PDF_PASSWORD: 'PDF đang được bảo vệ. Cô chọn bản PDF có thể mở mà không cần mật khẩu.',
  PDF_PAGES: 'Tệp PDF cần có từ 1 đến 300 trang.',
  PDF_RANGE: 'Cô kiểm tra số trang PDF. Phạm vi thủ công có tối đa 100 trang.',
  PDF_SCOPE: 'Phạm vi này cần có từ vựng. Nếu có hơn 800 từ, cô chọn một chủ đề.',
  PDF_LIMIT: 'Đã đạt giới hạn xử lý. Cô thử chọn ít trang hơn hoặc chia thành nhiều lượt.',
  PDF_TIMEOUT: 'Đã hết thời gian xử lý PDF. Cô thử chọn một chủ đề hoặc thu hẹp phạm vi trang.',
  PDF_RESOURCE: 'Máy chủ gặp lỗi khi xử lý PDF. Cô thử lại sau ít phút.',
  PDF_BUSY: 'Máy chủ đang xử lý PDF. Cô chờ một chút rồi thử lại nhé.',
  PDF_SESSION: 'Bản xem trước đã hết hạn hoặc không còn mở. Cô phân tích PDF lại nhé.',
  PDF_CANDIDATE: 'Ảnh đã chọn không còn hợp lệ cho từ này. Cô chọn lại ảnh nhé.',
  PDF_PAGE_RENDER: 'Chưa thể xem trang PDF này. Cô thử chọn trang khác.',
  PDF_CROP: 'Vùng cắt quá nhỏ hoặc nằm ngoài trang. Cô khoanh ảnh lại nhé.',
  WHEEL_SETTINGS: 'Cô kiểm tra số ô, số lượt và câu hỏi gợi ý nhé.',
  WHEEL_NEEDS_WORDS: 'Cần ít nhất hai từ hợp lệ cho chế độ vòng quay này.',
  WHEEL_CONFIRM_FEWER: 'Cô xác nhận dùng số ô hiện có hoặc chọn thêm từ nhé.',
  WHEEL_SPIN_DENIED: 'Con chờ cô cho phép quay nhé!',
  WHEEL_PICK_PUPIL: 'Cô chọn bé thực hiện lượt này nhé.',
  FIND_SCENE_CONFIRM_FALLBACK: 'Cô xác nhận dùng Sân chơi phép thuật hoặc chọn lại bối cảnh nhé.',
  FIND_SCENE_CHANGED: 'Nội dung hoặc ảnh đã thay đổi. Cô bấm Tạo lại bố cục rồi thử lại nhé.',
  SCENE_TEMPLATE_UNAVAILABLE: 'Chưa mở được sân chơi. Cô thử lại sau nhé.',
  FIND_ALREADY_ANSWERED: 'Con đã chọn rồi, mình chờ câu tiếp theo nhé!',
  FIND_AWAITING_REVEAL: 'Còn bé đang chờ công bố. Cô công bố kết quả hoặc xác nhận tiếp tục nhé.',
  FIND_NEEDS_IMAGES: 'Cần ít nhất 2 từ có ảnh thật và khác nhau. Cô chọn thêm từ hoặc đổi ảnh nhé.',
  FIND_CONFIRM_FEWER: 'Số ảnh hợp lệ thấp hơn số đồ vật cô chọn. Cô giảm số đồ vật hoặc xác nhận dùng số ảnh còn lại.',
  ROOM_NOT_FOUND: 'Không tìm thấy phòng. Hãy kiểm tra lại link mời.',
  ROOM_FULL: 'Phòng đã đủ 6 bé. Hãy báo cô nhé!',
  ROOM_FULL_ONE_TO_ONE: 'Phòng học 1–1 đã có một bé. Hãy báo cô nhé!',
  WEBSITE_SETTINGS_INVALID: 'Kiểm tra tên website, lời chào và các lựa chọn rồi lưu lại.',
  WEBSITE_LOGO_INVALID: 'Tải lại logo trước khi lưu.',
  ROOM_CLOSED: 'Cô đã đóng phòng chơi.',
  ROOM_EXPIRED: 'Phòng chơi đã hết hạn.',
  ROOM_EXTENSION_LIMIT: 'Phòng đã đạt thời gian tối đa. Cô có thể mở phòng mới.',
  ROOM_FINISHED: 'Lớp đã chơi xong rồi!',
  INVALID_AVATAR: 'Con hãy chọn một nhân vật trong phòng nhé!',
  PLAYER_NOT_FOUND: 'Cô hãy chọn lại bé từ danh sách trong phòng.',
  PLAYER_REMOVED: 'Cô đã mời con ra khỏi phòng, con có thể chọn nhân vật để vào lại nhé!',
  REJOIN_INVALID: 'Mã vào lại đã hết hạn hoặc chưa đúng. Con nhờ cô cấp mã mới nhé!',
  REJOIN_LIMIT: 'Con chờ một phút rồi thử lại hoặc nhờ cô giúp nhé!',
  ROOM_ENTRY_LIMIT: 'Con chờ một phút rồi thử vào phòng lại nhé!',
  ROOM_CREATE_LIMIT: 'Đã đạt giới hạn phòng học. Cô hãy đóng phòng không còn sử dụng hoặc thử lại sau.',
  REJOIN_ALREADY_JOINED: 'Trình duyệt này đã có một chỗ trong phòng.',
  TEACHER_ONLY: 'Cô mở link điều khiển trong trình duyệt đã dùng để tạo phòng nhé.',
  ORIGIN_DENIED: 'Cô mở lại link trên địa chỉ web của lớp rồi thử thao tác lại nhé.',
  TEACHER_SESSION: 'Đây là phiên giáo viên. Hãy mở link mời trong trình duyệt khác để thử vai bé.',
  CHILD_ONLY: 'Con cần tham gia phòng trước.',
  TEACHER_ACCESS_CODE: 'Mã giáo viên chưa đúng. Cô kiểm tra lại nhé.',
  TEACHER_ACCESS_UNCONFIGURED: 'Quyền giáo viên chưa được cấu hình. Cô liên hệ người quản lý nhé.',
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
  LESSON_CHANGED: 'Bài học đã được cập nhật ở nơi khác. Bản nháp của cô vẫn ở đây.',
  STORAGE_GENERATION_CONFLICT: 'Dữ liệu hệ thống đã thay đổi. Cô vui lòng tải lại dữ liệu trước khi tiếp tục chỉnh sửa.',
  LESSON_INVALID: 'Cô kiểm tra các ô được đánh dấu nhé.',
  CURRICULUM_INVALID: 'Cô kiểm tra các mục bên dưới.',
  CURRICULUM_NOT_FOUND: 'Giáo trình này không còn trong thư viện.',
  CURRICULUM_CODE: 'Mã giáo trình không hợp lệ.',
  CURRICULUM_CODE_USED: 'Mã này đang được sử dụng. Cô chọn mã khác nhé.',
  CURRICULUM_CHANGED: 'Giáo trình đã thay đổi. Cô mở lại giáo trình hoặc xem trước tệp một lần nữa.',
  CURRICULUM_PREVIEW_REQUIRED: 'Cô xem trước tệp Excel rồi xác nhận lại nhé.',
  CURRICULUM_IMAGE_FIELDS: 'Cô nhập tên ảnh và kiểm tra mã ảnh.',
  CURRICULUM_SELECTION: 'Cô kiểm tra lại bài học và nội dung phù hợp với trò đã chọn.',
  LESSON_SIZE: `Một bài có thể lưu tối đa ${maxLessonCards} thẻ.`,
  LESSON_NAME: 'Tên bài dài tối đa 100 ký tự.',
  LESSON_NOTE: 'Chủ đề hoặc ghi chú dài tối đa 500 ký tự.',
  READ_PROMPT: 'Câu đọc cần nằm trên một dòng và dài tối đa 240 ký tự.',
  SENTENCE_NO_QUESTIONS: 'Chưa có câu hợp lệ cho chế độ này. Cô thêm câu hoặc đổi chế độ nhé.',
  SENTENCE_FRAME_BLANK: 'Câu cần đúng một chỗ trống gồm ba dấu gạch dưới (___).',
  REQUIRED_NAME: 'Cô hãy đặt tên bài.',
  REQUIRED_WORD: 'Nhập một từ hoặc cụm từ tiếng Anh.',
  REQUIRED_PICTURE: 'Chọn hoặc tải lên một hình cho thẻ này.',
  REQUIRED_MEANING: 'Nhập nghĩa tiếng Việt cho thẻ này.',
  NOT_ENOUGH_CARDS: 'Số thẻ phải ít nhất bằng số phương án mỗi vòng.',
  MYSTERY_NEEDS_OPTIONS: 'Cô chọn thêm từ khác nhau, giảm số phương án hoặc chọn Nói đáp án.',
  INVALID_GAME_SETTINGS: 'Cô hãy chọn kiểu chơi và số phương án mỗi vòng.',
  GAME_RETIRED: 'Trò này đã ngừng mở lượt mới. Cô chọn trò khác nhé.',
  RACE_SOLO_ONLY: 'Word Race hiện chỉ hỗ trợ một bé.',
  RACE_NEEDS_VOCABULARY: 'Word Race cần ít nhất hai từ vựng và một hình hợp lệ.',
  RACE_SELECT_TYPES: 'Cô chọn ít nhất một dạng thử thách cho Word Race.',
  RACE_NO_QUESTIONS: 'Các dạng Word Race đã chọn chưa có câu hợp lệ trong bài này. Cô chọn lại dạng thử thách hoặc đổi nội dung.',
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
  LETTERS_INVALID_WORD: 'Dùng chữ cái tiếng Anh. Có thể giữ khoảng trắng, dấu nối hoặc dấu nháy giữa các chữ.',
  LETTERS_QUESTION_COUNT: 'Chọn ít nhất một câu và không vượt quá số thẻ của bài.',
  STALE_LETTER: 'Ô chữ vừa thay đổi. Con chọn ô đang trống nhé!',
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
  fallback: 'Phòng vẫn hoạt động · Đang cập nhật định kỳ',
  offline: 'Chưa kết nối được với phòng · Đang thử lại…',
}

export const maxDisplayName = 32

export function isPlayerName(name) {
  const value = name.trim()
  return value.length <= maxDisplayName && /[^\p{White_Space}\p{Cf}]/u.test(value) && !/[\p{Cc}\u2028\u2029]/u.test(value)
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

export const storageGenerationHeader = 'X-Storage-Generation'
const generations = new WeakMap()
export const generationOf = value => generations.get(value)
export function rememberGeneration(value, generation) {
  if (value && typeof value === 'object' && generation) generations.set(value, generation)
  return value
}

export async function fetchJson(path, body, signal, generation) {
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
  if (generation) options.headers = { ...options.headers, [storageGenerationHeader]: generation }
  try {
    const response = await fetch(path, options)
    const data = await response.json()
    if (!response.ok) throw new RequestError(data.code || 'NETWORK', data.issues)
    return rememberGeneration(data, response.headers.get(storageGenerationHeader))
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

export function teachingBoardView(view) {
  const { room, intro, round, players, revealedCard } = view
  const pupil = players[0]
  if (!pupil || (!intro && !round)) return null
  const listening = room.mode === 'LISTEN_PICTURE' || room.mode === 'FARM'
  const revealed = room.state === 'ROUND_REVEALED'
  const letters = pupil.letters && { ...pupil.letters, hints: round.letters.hints }
  return {
    room, intro,
    round: letters ? { ...round, letters } : round,
    avatar: pupil.avatar, selection: pupil.selection, correct: pupil.correct,
    spokenReady: pupil.spokenReady, rewards: pupil.rewards,
    spokenPrompt: listening && !revealed ? view.prompt : null,
    answer: view.answer, answerWord: revealedCard?.word, answerMeaning: revealedCard?.meaning,
    answerPrompt: revealedCard?.prompt, answerPicture: revealedCard?.picture,
    readiness: room.state === 'ROUND_OPEN' ? players.map(player => ({
      id: player.id, avatar: player.avatar,
      submitted: player.letters?.complete ?? player.spokenReady ?? (player.selection != null),
    })) : null,
  }
}

export function attemptKey(round) {
  return round ? round.attemptId : 'lobby'
}

export function roomRoute(path) {
  const match = /^\/(join|teacher)\/([A-HJ-NP-Z2-9]{8})\/?$/i.exec(path)
  return match ? { page: match[1].toLowerCase(), code: match[2].toUpperCase() } : null
}

export function roomReportText({ report, lessonName, nameFor }) {
  const termText = ({ word, meaning }) => meaning ? word + ' (' + meaning + ')' : word
  const lines = ['Tổng kết · ' + lessonName]
  const early = Number.isInteger(report.completedRounds)
  if (early) lines.push(completedRoundsText(report))
  for (const player of report.players) {
    const score = player.firstCorrect + (early ? '' : '/' + report.totalWords) + ' từ đúng ngay lần đầu'
    const participation = player.participatedRounds + (early ? '' : '/' + report.totalRounds) + ' câu đã tham gia'
    const mistakes = player.mistakes.length ? ' · Từ nhầm: ' + player.mistakes.map(termText).join(', ') : ''
    lines.push(nameFor(player) + ' · ' + score + ' · ' + participation + mistakes)
  }
  if (report.hardWords.length) {
    lines.push('Từ khó của cả lớp: ' + report.hardWords.map(item => termText(item.term)).join(', '))
  }
  return lines.join('\n')
}
export function completedRoundsText({ completedRounds, totalRounds }) {
  return `${completedRounds} câu đã hoàn thành · ${totalRounds - completedRounds} câu bỏ qua`
}
