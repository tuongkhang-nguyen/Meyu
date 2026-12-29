// Hướng dẫn trên màn hình của cô, chỉ có ở bản dùng thử. Tên nút phải khớp với nút thật trong phòng.
const waiting = {
  LUCKY_WHEEL: ['Quay và trả lời', 'Quay thay bé hoặc cho phép bé quay trên máy của bé. Vòng dừng thì bé trả lời, rồi bạn đánh giá ở khung Điều khiển trò chơi.'],
  GUESS_PICTURE: ['Mở dần hình bí ẩn', 'Mở từng ô để bé đoán. Bé đoán xong, bạn chấm ở khung Điều khiển trò chơi hoặc bấm Công bố đáp án.'],
  FIND_OBJECTS: ['Tìm đồ vật trong cảnh', 'Sang màn hình học sinh và chạm vào đồ vật được yêu cầu. Lượt chạm của bé hiện lại ở đây.'],
  MISSING_LETTERS: ['Ghép chữ còn thiếu', 'Sang màn hình học sinh, chạm chữ để điền ô trống. Bé bí thì bấm Hiện gợi ý.'],
}

export function roomGuide({ room, round, players, intro }) {
  if (room.spaceOpen) return ['Không gian của bé đang mở', 'Bé dùng sao để đổi trang phục và đồ dùng trên máy của mình, còn bạn xem ở đây. Xong thì bấm Đóng không gian của bé.']
  if (room.state === 'LOBBY') return players.length
    ? ['Học sinh đã vào phòng', 'Bấm Bắt đầu để chơi. Nên đặt hai cửa sổ cạnh nhau để thấy màn hình của cô và của bé cùng thay đổi.']
    : ['Bạn muốn đóng vai học sinh?', 'Sao chép link mời rồi mở bằng điện thoại hoặc cửa sổ ẩn danh (Ctrl + Shift + N, Firefox là Ctrl + Shift + P).']
  if (room.state === 'FINISHED') return ['Đã xong một trò', 'Xem kết quả của lớp, rồi chơi lại hoặc đổi trò ngay trong phòng này. Học sinh không cần vào lại.']
  if (intro) return ['Giới thiệu từ trước khi chơi', 'Cô đọc mẫu, bé nhìn cùng một thẻ trên máy của mình. Chuyển từng thẻ hoặc bấm Bỏ qua giới thiệu.']
  if (room.race?.adventure) return ['Đường đua từ vựng', 'Bé lái xe trên máy của mình và trả lời câu hỏi ở mỗi trạm. Bạn theo dõi, tạm dừng hoặc gợi ý ở khung Điều khiển trò chơi.']
  if (room.state === 'ROUND_REVEALED') return ['Đáp án đã hiện trên cả hai màn hình', 'Bé làm đúng được cộng sao. Chuyển tiếp khi bạn sẵn sàng.']
  if (waiting[room.mode]) return waiting[room.mode]
  return room.playerCount > 0 && room.submittedCount >= room.playerCount
    ? ['Học sinh đã trả lời', 'Bấm Hiện đáp án để cả hai màn hình cùng hiện kết quả.']
    : ['Đến lượt học sinh', 'Sang màn hình học sinh và chọn một đáp án. Trong lúc chờ, thử bật Con trỏ của cô rồi rê chuột trên hình để chỉ cho bé.']
}
