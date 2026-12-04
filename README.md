# Little English Quest

Little English Quest là trò chơi tiếng Anh trực tiếp cho một cô và 1–6 bé. Cô lưu các bài tự soạn trong **Thư viện bài học** rồi mở phòng **Khu vườn ngôi sao** để chơi cùng lớp. **Bài chơi thử** mở phòng Farm Animals có sẵn.

## Chạy cục bộ

Cần JDK 21, Node.js 22.12 trở lên và npm. Dự án được thử trên Windows với Java 21.0.8, Node.js 22.17.1 và npm 10.9.2. Maven Wrapper tải Maven 3.9.11 trong lần chạy đầu. Lần cài đầu cần mạng để tải các thư viện.

Mở hai terminal tại thư mục dự án. Khởi động backend trước.

**Windows (PowerShell)**

```powershell
cd backend
$env:QUEST_LOCAL_DEVELOPMENT = 'true'
$env:QUEST_DATA_DIR = [IO.Path]::GetFullPath((Join-Path (Get-Location) '..\data'))
.\mvnw.cmd spring-boot:run
```

**macOS/Linux**

```sh
cd backend
QUEST_LOCAL_DEVELOPMENT=true QUEST_DATA_DIR="$(pwd)/../data" sh ./mvnw spring-boot:run
```

**Frontend (cả hai hệ điều hành)**

```sh
cd frontend
npm ci
npm run dev
```

Mở [http://127.0.0.1:5173](http://127.0.0.1:5173). Vite chuyển tiếp REST và WebSocket tới backend cục bộ ở cổng 8080.

Với cấu hình local ở trên, nếu chưa đặt `TEACHER_ACCESS_CODE`, nút **Bắt đầu buổi học** tự mở phiên giáo viên. Chỉ dùng cấu hình này khi thử trên máy local.

Nếu cổng 5173 bận, chạy `npm run dev -- --port 5174` trong `frontend/` và mở [http://127.0.0.1:5174](http://127.0.0.1:5174).
Trong PowerShell, có thể dùng `npm.cmd run dev -- --port 5174` để truyền tham số cổng trực tiếp.

## Soạn bài và mở phòng

1. Mở **Thư viện bài học**, nhập mã giáo viên nếu server đã cấu hình, rồi bấm **Bài học mới**. Cô có thể mở lại, nhân bản hoặc xóa bài ngay trong thư viện.
2. Đặt tên bài và thêm ghi chú nếu cần. Bấm **Nhập nhanh từ vựng** để dán một từ hoặc cụm từ trên mỗi dòng. Cô cũng có thể **Thêm thẻ** từng dòng. Trên mỗi thẻ, mở **Nghĩa và câu đọc** để điền các trường tùy chọn. Dùng nút lên/xuống để đổi thứ tự.
3. Chọn hình hoặc emoji có sẵn, hoặc tải ảnh JPG, PNG hay WebP, tối đa 5 MB và 16 triệu điểm ảnh. Ảnh hiện ngay trong thẻ để cô đổi hoặc gỡ. Một bài lưu tối đa 30 thẻ.
4. Chọn kiểu chơi. Mặc định là **Nghe và chạm hình** với 2 phương án. Cô có thể chọn 3 phương án nếu bài có đủ thẻ. Các kiểu dùng hình yêu cầu hình riêng cho mỗi thẻ. Kiểu đọc nghĩa yêu cầu nghĩa tiếng Việt riêng cho mỗi thẻ. Với kiểu nghe, câu đọc có thể để trống để màn cô hiện từ tiếng Anh. **Tiếp sức thắp đèn** dùng ít nhất 4 thẻ có hình và cần ít nhất 2 bé.
5. Bấm **Lưu bài** bất kỳ lúc nào, kể cả khi còn thẻ thiếu dữ liệu. **Xem trước** cho cô thử vòng đầu dưới giao diện của bé. Trên màn soạn, **Tạo phòng** kiểm tra nội dung trước khi hỏi tên cô. Nếu một thẻ chưa hợp lệ, màn hình nêu tên thẻ và đưa con trỏ đến mục cần sửa. Nút **Lưu và tạo phòng** xuất hiện khi bài đang có thay đổi chưa lưu.

Server mở một vòng chính cho mỗi thẻ theo thứ tự cô đã sắp xếp và xáo các lựa chọn trong từng vòng. Phòng giữ phiên bản bài tại lúc mở, vì vậy cô có thể tiếp tục sửa bài gốc cho nhóm khác trong thư viện.

### Điền chữ còn thiếu

Trong thư viện bài học, bấm **Tạo phòng** rồi chọn **Điền chữ còn thiếu**. Trong trình soạn, trò nằm trong nhóm **Đánh vần** của **Thư viện trò chơi**. Cô chọn mức **Dễ**, **Vừa** hoặc **Khó** và số câu theo thứ tự thẻ. Mức Dễ cần hình cho các thẻ được chọn. Mức Vừa dùng hình nếu có. Mức Khó cho cô tắt hình trong câu hỏi.

Cô đọc từ qua Meet. Bé chọn ô trống rồi chạm khối chữ để điền. Bé có thể thử lại và đọc cả từ sau khi ghép xong. Màn cô hiện tiến độ từng bé. **Hiện gợi ý** đánh dấu hai chữ để bé cân nhắc cho từng ô. Cô dùng các nút hiện đáp án, bỏ qua, chuyển câu và chơi lại của phòng.

### Cài đặt website

Trong **Thư viện bài học → Cài đặt website → Giao diện**, chọn **Mặc định**, **Tết**, **Trung Thu**, **Halloween dễ thương** hoặc **Giáng sinh**. Chọn theo dịp lễ sẽ tải màu gợi ý. Cô có thể chọn bảng màu khác hoặc bấm **Đặt lại màu của mẫu**. Trên điện thoại, bấm **Xem trước màn bé**. Bấm **Áp dụng giao diện** để dùng mẫu cho trang chủ và phòng mới, hoặc **Hủy** để trở lại mẫu đang dùng. Các phòng đã mở giữ màu và hình trang trí lúc tạo, kể cả khi tải lại trang.

**Khôi phục giao diện mặc định** đặt lại màu và hình trang trí. Cô chỉnh tên, lời chào và logo trong **Nhận diện website**, rồi bấm **Lưu thay đổi**.

Các mẫu theo dịp lễ có họa tiết riêng ở thanh đầu phòng của cô và bé, cùng tranh trang trí bên dưới khu chơi của bé. Bản xem trước hiển thị cả họa tiết và bảng màu đã chọn.

**Mặc định buổi học** điền sẵn khi cô mở phòng mới từ bài học. **Dạy 1–1** giữ một chỗ cho bé. Cô vẫn đổi được kiểu chơi, số phương án, giới thiệu từ và vòng ôn khi tạo từng phòng. Cô có thể sắp xếp và ẩn trò trong menu bài học. Bài chơi thử Farm Animals có lối mở riêng ở trang chủ. **Dùng 2D** áp dụng cho bàn học trong phòng mở sau khi lưu. Máy bé tiếp tục dùng lựa chọn giảm chuyển động và âm thanh riêng.

Cấu hình nằm trong `QUEST_DATA_DIR/website-settings.json`, logo nằm trong `QUEST_DATA_DIR/website-logos/`. Sao lưu cả hai cùng dữ liệu bài học. **Khôi phục mặc định** chỉ đặt lại cấu hình website.

### Nhập từ Excel

Tải [mẫu nhập từ vựng](frontend/public/Mau_nhap_tu_vung_Little_English_Quest.xlsx) từ nút **Tải mẫu Excel**. Trong tab `Tu_vung`, giữ nguyên tiêu đề dòng 1 và điền dữ liệu từ dòng 2. Cột **Từ tiếng Anh** bắt buộc. **Nghĩa tiếng Việt** và **Câu cô đọc qua Meet** có thể để trống. Tab `Vi_du` có sáu dòng Colors để cô chép thử sang `Tu_vung`.

Trong **Thư viện bài học**, bấm **Nhập từ Excel** để tạo bản nháp. Trong **Soạn bài**, dùng cùng nút để thêm thẻ vào bài đang mở. Chọn file `.xlsx`, xem số dòng Excel, sửa hoặc bỏ qua các dòng có lỗi rồi bấm **Thêm vào bản nháp**. Một bài có tối đa 30 thẻ và giữ nguyên các thẻ đã có. Khi thấy **Dùng lại hình**, cô xem hình gợi ý và đánh dấu nếu muốn gắn vào thẻ. Bấm **Lưu bài** khi đã xem lại bản nháp. Có thể mở mục kiểm tra của trình soạn để tìm thẻ còn thiếu hình hoặc nội dung cần cho kiểu chơi.

## Giới thiệu, ôn và tổng kết

- Khi cô tạo phòng từ thư viện, **Giới thiệu từ trước khi chơi** bật mặc định với bài có từ 3 thẻ. **Tự chèn vòng ôn** bật mặc định cho phòng bài học. Bài thử Farm và yêu cầu API cũ bỏ qua hai tùy chọn sẽ bắt đầu chơi ngay và chạy số vòng chính.
- Trong phần giới thiệu, cô chuyển thẻ hoặc bỏ qua để vào chơi. Bé có thể bấm loa trên thẻ để nghe từ tiếng Anh.
- Một vòng đạt khi ít nhất 50% số bé trong vòng chọn đúng, làm tròn lên. Khi bật tự ôn, mỗi từ chưa đạt được thêm tối đa một vòng sau hai vòng kế tiếp, hoặc ở cuối bài nếu còn ít vòng hơn. Vòng ôn dùng chung quỹ sao và có thể thêm một sao. **Cho cả lớp thử lại** vẫn dùng cùng vòng hiện tại.
- Màn tổng kết của cô tính lần trả lời **đầu tiên đã gửi** cho mỗi từ. Lượt bỏ qua được tính là chưa trả lời. Chip từ nhầm ghi một từ mỗi bé từng chọn sai. Danh sách từ khó gồm các từ từng chưa đạt, xếp theo số bé khác nhau chọn sai. Cô có thể **Sao chép tóm tắt** hoặc tạo bài ôn chỉ gồm các thẻ khó, với ảnh của thẻ được giữ lại. Bài ôn có một thẻ vẫn lưu được và mở trong trình soạn bài. Cô có thể thêm thẻ trước khi tạo phòng cho bài đó.
  Đầu bảng tổng kết hiển thị tối đa ba từ khó nhất và nút tạo bài ôn. Cột **Đã tham gia** tính các câu bé đã gửi lựa chọn hoặc tham gia luyện nói, gồm cả vòng ôn. Thử lại cùng câu chỉ tính một lần.
- Lựa chọn, tên bé và kết quả chỉ nằm trong RAM. Sau khi đổi trò, cô mở **Tổng kết các trò trước** để xem, sao chép hoặc tạo bài ôn từ trò đã chơi. Các tổng kết còn đến khi cô đóng phòng hoặc phòng hết hạn. Bài ôn được cô tạo chỉ lưu từ vựng, nghĩa, hình và câu đọc.
- Khi hoàn thành, mỗi bé xem số câu mình trả lời đúng và các câu có lần trả lời cuối bị sai. Mỗi câu tính lần nộp cuối, và câu bỏ qua vẫn nằm trong tổng số câu. **Về phòng chờ** giữ bé trong phòng để đợi trò tiếp theo. Bé cũng có thể mở lại kết quả trong lúc chờ.
- Trong **Tiếp sức thắp đèn**, hai thẻ đầu của bài là hai mốc trên bảng. Mỗi thẻ còn lại là một lượt, lần lượt dùng mốc trái rồi mốc phải. Một bé tìm hình qua câu cô đọc. Khi hình vào giỏ, cô bấm **Trao lượt** để bạn thứ hai đặt hình cạnh mốc theo chỉ dẫn. Hình đặt đúng hiện trên bảng của cả lớp. Cô bấm **Lượt tiếp theo** để đổi vai, hoặc **Bỏ qua lượt** khi cần. Tổng kết của trò tiếp sức là bảng chung và số sao của lớp.

### Bàn học cho một cô và một bé

Mở bài **Nghe và chạm hình** và bật **Giới thiệu từ trước khi chơi**. Ví dụ, với thẻ `umbrella`, bấm **Chọn hình có sẵn** và chọn ☂️. Dùng một ảnh tải lên cho thẻ khác. Vào phòng bằng một trình duyệt cho cô và một hồ sơ trình duyệt khác cho bé. Màn bé có bàn 3D ở phần giới thiệu có hình và trong trò nghe, còn màn cô dùng giao diện điều khiển hiện tại.

1. Trong phần giới thiệu, cô bấm **Chỉ vào hình** rồi đọc mẫu qua Meet. Bé thấy dấu chỉ trên thẻ.
2. Cô dùng **Thẻ tiếp theo** đến thẻ cuối, bấm **Vào chơi** rồi đọc câu yêu cầu. Bé chạm hình hoặc dùng Tab và Enter. Khi phòng nhận lượt, hai màn cập nhật lựa chọn. Cô bấm **Hiện đáp án** để công bố.
3. Cô có thể **Chỉ vào hình** hoặc bấm **Nói về hình này** sau khi công bố. Bé giữ nguyên hình để trả lời qua Meet, rồi bấm **Con nói xong rồi**. Cô bấm **Kết thúc lượt nói** hoặc chuyển thẳng sang câu tiếp theo.

Bàn dùng bản tĩnh 2D khi trình duyệt thiếu WebGL hoặc bật giảm chuyển động. Các nút chọn vẫn nằm trên trang web. Tải lại trang giữ bước học và lời nhắc hiện tại. Hiệu ứng vẫy chào và chỉ hình phát khi bé nhận cập nhật trực tiếp.

## Thử vai cô và hai bé

1. Trong trình duyệt thường, tạo bài **Colors**. Dùng **Nhập nhanh từ vựng** để dán `red`, `blue` và `yellow` trên ba dòng. Gắn một hình cho mỗi từ và bấm **Lưu bài**. Khi **Tạo phòng**, nhập tên giáo viên rồi bấm **Sao chép link mời** ở đầu trang. **Bài chơi thử** trên trang chủ mở trò nông trại.
2. Mở link trong hai hồ sơ trình duyệt độc lập. Hai tab cùng hồ sơ dùng chung phiên. Bé điền tên rồi chạm vào con vật để vào phòng. Hai bé có thể cùng chọn **Thỏ**. Nếu tên hiển thị trùng, màn cô thêm số thứ tự để phân biệt từng bé. Bé có thể đổi tên và con vật trong phòng chờ. Cô bấm vào tên của từng bé để sửa hoặc chọn **Mời bạn ra** nếu cần. Bé được mời ra vẫn có thể vào lại bằng link.
   Khi bé đổi máy hoặc trình duyệt, cô bấm tên bé rồi chọn **Tạo mã vào lại** và gửi riêng mã cho bé. Trên link mời, bé mở **Con có mã vào lại** và nhập mã. Mã dùng một lần trong tối đa ba phút, kể cả khi phòng đủ sáu chỗ. Chỗ được chuyển sang trình duyệt mới cùng tên, con vật và kết quả. Ở màn tổng kết, cô mở **Xem màn hình** của bé để cấp mã.
3. Cô bấm **Bắt đầu** và giới thiệu thẻ nếu đã bật tùy chọn. Con vật bé chọn xuất hiện cạnh câu hỏi. Trong các bài chọn đáp án, câu hỏi hiện lớn trước rồi thu nhỏ khi các thẻ trượt vào. Cả lớp bắt đầu chọn cùng lúc sau khoảng chuẩn bị, mặc định 3 giây và có thể chỉnh bằng `ROUND_PREVIEW_TIME`. Các bé có thể chọn cho tới khi cô bấm **Hiện đáp án** hoặc **Bỏ qua câu**. Trong **Nói theo**, cô công bố kết quả bằng **Xong vòng này**.
4. Phòng giữ màn đáp án cho đến khi cô bấm **Câu tiếp theo** hoặc **Hoàn thành bài** ở câu cuối. Cô có thể bấm **Bỏ qua câu** khi vòng đang mở. **Hiện đáp án** cho phép công bố sớm và có xác nhận khi còn bé chưa chọn. Mỗi vòng đã công bố được tối đa một sao nếu ít nhất một nửa số bé chọn đúng, làm tròn lên. **Cho cả lớp thử lại** giữ các sao đã nhận. Khi hoàn thành, con vật bé chọn nhảy chúc mừng một lần rồi cả lớp chờ trong cùng phòng. Cô bấm **Chọn trò tiếp theo**, hoặc **Đổi bài hoặc kiểu chơi** trong phòng chờ, để chọn chơi lại nội dung hiện tại, mở Nông trại hoặc chọn một bài trong thư viện. Mã phòng, link mời, tên và avatar của các bé được giữ. Trò mới bắt đầu từ 0 sao khi cô bấm **Bắt đầu**. **Đóng phòng** kết thúc cả buổi và làm link mời hết hiệu lực.
5. Bé nghe hiệu ứng ngắn khi chọn. Hiệu ứng đúng hoặc sai phát khi cô công bố kết quả. Trong **Nghe và chạm hình**, bé dùng nút **Nghe câu đọc** khi cần. Dấu tick hiện trên hình khi server ghi nhận lựa chọn. Sau công bố, loa dưới mỗi hình đọc từ tiếng Anh của riêng hình đó. Cô có thể ẩn dòng chữ bằng **Hiện câu đọc trên màn bé**. Nút **Âm thanh** bật hoặc tắt cả hiệu ứng và giọng đọc trên trình duyệt đang dùng. Trên màn cô, nút này nằm ở cuối trang cùng khu tùy chọn phòng.
6. Thu hẹp cửa sổ cô đến khoảng 800 px để thử bố cục cạnh Meet. Câu cần đọc, số bé đã chọn và nút chính nằm trên danh sách bé. Khi chưa nhận cập nhật khoảng 9 giây, cả hai màn hiện **Đang kiểm tra kết nối…** và tạm khóa thao tác. Khi mất kết nối, màn giữ câu gần nhất và hiện **Mất kết nối · Đang nối lại…**. Sau khi nối lại, lớp tiếp tục ở câu hiện tại của phòng. Lựa chọn đã được máy chủ nhận vẫn có dấu tick.

Khi dạy thật, cô gửi **link HTTPS trên domain của lớp** vào Google Meet. Link `127.0.0.1` hoặc `localhost` chỉ mở được trên máy đang chạy app. Trên điện thoại, bé có thể mở link ở trình duyệt rồi dùng bộ chuyển ứng dụng để quay lại Meet khi cần nghe cô. Nếu Meet hỗ trợ thu nhỏ trên thiết bị, bé có thể dùng chế độ đó. Với lớp có hai thiết bị mỗi bé, một thiết bị mở Meet và thiết bị kia mở link trò chơi.

### Trước giờ dạy

- Mở Meet và phòng chơi cạnh nhau, thử kết nối bằng thiết bị và mạng bé sẽ dùng.
- Gửi link mời cho một bé thử vào, chọn một hình và kiểm tra dấu tick trên cả hai màn.
- Cho bé chạm loa để thử giọng tiếng Anh. Nếu bé thấy **Nghe cô đọc qua Meet**, cô đọc trực tiếp qua Meet. Với bài nghe và chạm hình, cô có thể bật **Hiện câu đọc trên màn bé** để hiện câu bằng chữ lớn.

Khi cần cả lớp nghe hướng dẫn qua Meet, cô bấm **Cô đang nói** trong phần giới thiệu từ hoặc ở vòng chọn đang mở. Màn bé vẫn hiện bài và có lời nhắc **Cô đang nói, các con nghe cô nhé**. Các nút chọn và loa đọc trong bài tạm khóa, còn nút **Âm thanh** vẫn dùng được. Bấm lại hoặc chuyển bước để mở màn chơi. Phòng cũng tự mở lại sau hai phút, hoặc sau 30 giây không nhận tín hiệu từ tab điều khiển của cô. Nhịp mở thẻ của vòng tiếp tục theo thời gian đã định. Trong lượt **Nói theo** và **Tiếp sức thắp đèn**, cô tiếp tục điều phối qua Meet bằng các nút của lượt đó.

## Hỗ trợ từng bé khi dạy qua Meet

Trong **Nói theo**, cô bấm **Mời bé nói** cạnh tên một bé rồi hỏi qua Meet. Bé được mời thấy **Đến lượt con nói!**, các bạn khác thấy lời nhắc lắng nghe. Bé có thể bấm **Con nói xong rồi!** sau khi trả lời. Cô nghe qua Meet và đánh giá bằng **Đã nói được** hoặc **Thử thêm**.

Bấm **Đổi bạn** cạnh tên bạn tiếp theo để mời bạn đó, hoặc bấm **Xong lượt** để dừng lời mời và tiếp tục ở cùng câu. Khi cô chốt đánh giá, sang câu, đổi trò hoặc mời bé đó ra khỏi phòng, lời mời tự kết thúc. Tải lại trang vẫn hiện lượt mà phòng đang giữ.

Khi đang chơi, bấm **Quan sát bé** trên thanh điều khiển để mở bản xem, ưu tiên một bé chưa gửi lượt. Cô cũng có thể bấm dòng tên bé trong danh sách hoặc trong bảng tổng kết. Bảng quan sát nằm cạnh khu điều khiển ở cửa sổ rộng. Khi cửa sổ khoảng 800 px hoặc hẹp hơn, bảng nằm dưới danh sách lớp và thanh điều khiển câu vẫn bám theo khi cuộn.

Cô có thể đổi bé trong bảng, bấm **Hiện đáp án** hoặc **Câu tiếp theo** mà vẫn giữ bản xem. Dùng **Thu gọn bản xem** để giữ trạng thái, lựa chọn đã gửi và các nút hỗ trợ.

Khi dùng bàn phím, nhấn Enter ở **Bắt đầu** sẽ đưa focus tới tiêu đề của bước mới. Cô có thể bấm tiêu đề bài để đọc đầy đủ trên màn hẹp.

Bản xem cập nhật khi bé gửi lượt hoặc cô chuyển câu. Trạng thái tab và các bảng bé mở riêng cập nhật sau vài giây. **Tab ẩn** nghĩa là trang trò chơi vừa báo đang ở nền. **Chưa nhận tín hiệu** xuất hiện khi trang đã lâu không gửi cập nhật. Khi còn bé chưa chọn, thanh điều khiển gợi ý cô chờ thêm hoặc nhắc. Nếu âm thanh game vọng vào Meet, cô nhắc bé bấm **Âm thanh** đến khi nút hiện **Đã tắt**.

- **Gửi hướng dẫn** hiện lời nhắc phù hợp với bước của riêng bé.
- **Đưa bé về màn chơi** đóng bảng sửa tên hoặc đổi con vật trong phòng chờ và trở về phần trò chơi hiện tại.
- **Đã hiện trên màn bé** xác nhận lời nhắc đã được trang trò chơi hiển thị trong tab đang mở.

Bản xem được dựng từ dữ liệu phòng và chỉ có cô đang điều khiển phòng mới mở được. Trạng thái hiển thị và lời nhắc nằm trong RAM, theo vòng đời phòng chơi.

## Kiểm thử và đóng gói

Từ `backend/` trên Windows:

```powershell
.\mvnw.cmd test
.\mvnw.cmd package
```

Từ `backend/` trên macOS/Linux:

```sh
sh ./mvnw test
sh ./mvnw package
```

Từ `frontend/` trên cả hai hệ điều hành:

```sh
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Playwright dùng JAR đã đóng gói trong `backend/target/`. Bộ kiểm thử tự chạy server và Vite ở các cổng riêng 18080 và 15173. Mỗi lượt kiểm thử dùng thư mục dữ liệu bài học riêng bên dưới `frontend/test-results/`. Có thể đặt `QUEST_BROWSER_PATH` thành đường dẫn đến Chromium hoặc Google Chrome đã sẵn có để dùng trình duyệt đó cho bài kiểm thử.

Nếu Windows đang giữ JAR của phiên dạy, có thể đóng gói riêng bằng `.\mvnw.cmd '-Dquest.build-directory=target/test-build' package` trong `backend/` và đặt `QUEST_TEST_BACKEND_JAR` thành đường dẫn tuyệt đối đến JAR mới trước khi chạy Playwright.

## Dữ liệu bài học

Backend mặc định lưu tệp JSON trong `./data/lessons` và ảnh đã chuẩn hóa thành PNG trong `./data/images`, tính từ thư mục chạy backend. Ảnh được thu nhỏ nếu cạnh dài vượt 1200 px. Để dữ liệu sống qua lần build hoặc triển khai mới, đặt `QUEST_DATA_DIR` thành đường dẫn tuyệt đối tới thư mục có quyền ghi hoặc volume bền vững.

```powershell
$env:QUEST_DATA_DIR = 'D:\Little English Quest Data'
.\mvnw.cmd spring-boot:run
```

Sao lưu cả hai thư mục con. Ảnh được đặt tên bằng ID ngẫu nhiên và lưu bất biến. Gỡ hình hoặc xóa bài loại bỏ tham chiếu trong bài. Tệp ảnh được giữ lại để các bản sao và phòng đang chơi tiếp tục truy cập. Thư mục dữ liệu mặc định đã được bỏ qua trong Git. Nếu chọn thư mục khác trong repo, hãy bỏ qua đường dẫn đó hoặc dùng thư mục ngoài repo.

## Chạy trên một domain

Nếu dùng máy Windows cá nhân làm server, xem [chạy qua VS Code Public Port hoặc Cloudflare Tunnel](docs/hosting-windows.md) để build, bật/tắt và thử bằng điện thoại dùng 4G/5G.

1. Đóng gói backend và build frontend theo hướng dẫn trên. Đặt `TEACHER_ACCESS_CODE` trong môi trường server và cấp mã riêng cho giáo viên. Bản cục bộ cho phép để trống. Link mời chỉ mang mã phòng.
   Nếu nhập sai nhiều lần liên tiếp, cô chờ một phút rồi thử lại. Nhiều cô có thể dùng cùng mạng và sửa lỗi gõ thông thường.
2. Khi reverse proxy kết thúc TLS, đặt `SESSION_COOKIE_SECURE=true` và `FORWARD_HEADERS_STRATEGY=framework`. Giữ backend ở loopback nếu proxy chạy cùng máy. Proxy cần loại bỏ header `Forwarded` do client gửi và tự đặt các header `X-Forwarded-*` từ request thực để Spring xác định đúng origin.
3. Đặt `QUEST_DATA_DIR` tới volume bền vững rồi chạy một tiến trình backend bằng `java -jar backend/target/little-english-quest-1.0.0.jar`. Dùng cùng một domain HTTPS để phục vụ `frontend/dist/` và chuyển nguyên đường dẫn `/api/*`, `/ws/*` tới backend. Cần bật WebSocket upgrade và fallback `index.html` cho `/lessons`, `/lessons/{id}`, `/website-settings`, `/join/{roomCode}`, `/teacher/{roomCode}` và bản xem **Quan sát bé** tại `/teacher/{roomCode}/screen/{playerId}`.

Ví dụ với Caddy chạy cùng máy. Thay domain và đường dẫn bằng giá trị của máy chủ. [Tài liệu Caddy về reverse proxy](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy)

```caddyfile
quest.example.com {
    @backend path /api/* /ws/*
    handle @backend {
        reverse_proxy 127.0.0.1:8080 {
            header_up -Forwarded
        }
    }
    handle {
        root * /srv/little-english-quest/frontend/dist
        try_files {path} /index.html
        file_server
    }
}
```

Phòng và lựa chọn nằm trong RAM của một instance backend. Khởi động lại server làm mất phòng và yêu cầu cô mở lại phiên thư viện. Bài và ảnh đã lưu vẫn nằm trong thư mục dữ liệu. Mỗi phòng mặc định hết hạn sau hai giờ kể từ lúc tạo. Khi còn 10 phút, cô thấy nút **Gia hạn** và bé thấy lời nhắc nhẹ. Mỗi lần bấm thêm một giờ, tối đa hai giờ gia hạn cho một phòng.
