# Little English Quest

Little English Quest là trò chơi tiếng Anh trực tiếp cho một cô và 1–6 bé. Cô lưu các bài tự soạn trong **Thư viện bài học** rồi mở phòng **Khu vườn ngôi sao** để chơi cùng lớp. **Bài chơi thử** mở phòng Farm Animals có sẵn.

## Chạy cục bộ

Cần JDK 21, Node.js 22.12 trở lên và npm. Dự án được thử trên Windows với Java 21.0.8, Node.js 22.17.1 và npm 10.9.2. Maven Wrapper tải Maven 3.9.11 trong lần chạy đầu. Lần cài đầu cần mạng để tải các thư viện.

Mở hai terminal tại thư mục dự án. Khởi động backend trước.

**Windows (PowerShell)**

```powershell
cd backend
.\mvnw.cmd spring-boot:run
```

**macOS/Linux**

```sh
cd backend
sh ./mvnw spring-boot:run
```

**Frontend (cả hai hệ điều hành)**

```sh
cd frontend
npm ci
npm run dev
```

Mở [http://127.0.0.1:5173](http://127.0.0.1:5173). Vite chuyển tiếp REST và WebSocket tới backend cục bộ ở cổng 8080.

Nếu cổng 5173 bận, chạy `npm run dev -- --port 5174` trong `frontend/` và mở [http://127.0.0.1:5174](http://127.0.0.1:5174).
Trong PowerShell, có thể dùng `npm.cmd run dev -- --port 5174` để truyền tham số cổng trực tiếp.

## Soạn bài và mở phòng

1. Mở **Thư viện bài học**, nhập mã giáo viên nếu server đã cấu hình, rồi bấm **Bài học mới**. Cô có thể mở lại, nhân bản hoặc xóa bài ngay trong thư viện.
2. Đặt tên bài và thêm ghi chú nếu cần. Bấm **Nhập nhanh từ vựng** để dán một từ hoặc cụm từ trên mỗi dòng. Cô cũng có thể **Thêm thẻ** từng dòng. Trên mỗi thẻ, mở **Nghĩa và câu đọc** để điền các trường tùy chọn. Dùng nút lên/xuống để đổi thứ tự.
3. Chọn hình hoặc emoji có sẵn, hoặc tải ảnh JPG, PNG hay WebP, tối đa 5 MB và 16 triệu điểm ảnh. Ảnh hiện ngay trong thẻ để cô đổi hoặc gỡ. Một bài lưu tối đa 30 thẻ.
4. Chọn **Nghe và chạm hình**, **Nhìn hình, chọn từ** hoặc **Đọc nghĩa, chọn từ**. Mặc định là **Nghe và chạm hình** với 2 phương án. Cô có thể chọn 3 phương án nếu bài có đủ thẻ. Hai kiểu dùng hình yêu cầu hình riêng cho mỗi thẻ. Kiểu đọc nghĩa yêu cầu nghĩa tiếng Việt riêng cho mỗi thẻ. Với kiểu nghe, câu đọc có thể để trống để màn cô hiện từ tiếng Anh.
5. Bấm **Lưu bài** bất kỳ lúc nào, kể cả khi còn thẻ thiếu dữ liệu. **Xem trước** cho cô thử vòng đầu dưới giao diện của bé. Cô có thể **Tạo phòng** ngay trong thư viện hoặc trên màn soạn. Nút **Lưu và tạo phòng** xuất hiện khi bài đang có thay đổi chưa lưu.

Server mở một vòng chính cho mỗi thẻ theo thứ tự cô đã sắp xếp và xáo các lựa chọn trong từng vòng. Phòng giữ phiên bản bài tại lúc mở, vì vậy cô có thể tiếp tục sửa bài gốc cho nhóm khác trong thư viện.

## Giới thiệu, ôn và tổng kết

- Khi cô tạo phòng từ thư viện, **Giới thiệu từ trước khi chơi** bật mặc định với bài có từ 3 thẻ. **Tự chèn vòng ôn** bật mặc định cho phòng bài học. Bài thử Farm và yêu cầu API cũ bỏ qua hai tùy chọn sẽ bắt đầu chơi ngay và chạy số vòng chính.
- Trong phần giới thiệu, cô chuyển thẻ hoặc bỏ qua để vào chơi. Màn bé phát từ tiếng Anh khi chuyển thẻ sau khi bé đã tương tác với trang.
- Một vòng đạt khi ít nhất 50% số bé trong vòng chọn đúng, làm tròn lên. Khi bật tự ôn, mỗi từ chưa đạt được thêm tối đa một vòng sau hai vòng kế tiếp, hoặc ở cuối bài nếu còn ít vòng hơn. Vòng ôn dùng chung quỹ sao và có thể thêm một sao. **Cho cả lớp thử lại** vẫn dùng cùng vòng hiện tại.
- Màn tổng kết của cô tính lần trả lời **đầu tiên đã gửi** cho mỗi từ. Lượt bỏ qua được tính là chưa trả lời. Chip từ nhầm ghi một từ mỗi bé từng chọn sai. Danh sách từ khó gồm các từ từng chưa đạt, xếp theo số bé khác nhau chọn sai. Cô có thể **Sao chép tóm tắt** hoặc tạo bài ôn chỉ gồm các thẻ khó, với ảnh của thẻ được giữ lại. Bài ôn có một thẻ vẫn lưu được và mở trong trình soạn bài. Cô có thể thêm thẻ trước khi tạo phòng cho bài đó.
- Lựa chọn, tên bé và kết quả chỉ nằm trong RAM. Màn tổng kết còn xem được đến khi cô đóng phòng hoặc phòng hết hạn. Bài ôn được cô tạo chỉ lưu từ vựng, nghĩa, hình và câu đọc.

## Thử vai cô và hai bé

1. Trong trình duyệt thường, tạo bài **Colors**. Dùng **Nhập nhanh từ vựng** để dán `red`, `blue` và `yellow` trên ba dòng. Gắn một hình cho mỗi từ và bấm **Lưu bài**. Khi **Tạo phòng**, nhập tên giáo viên rồi **Sao chép link**. **Bài chơi thử** trên trang chủ mở trò nông trại.
2. Mở link trong hai hồ sơ trình duyệt độc lập, chẳng hạn một cửa sổ riêng tư của Chrome và một cửa sổ khác của Firefox. Hai tab cùng hồ sơ dùng chung phiên. Bé chạm vào con vật để vào ngay với tên như **Bạn Thỏ**. Bé có thể nhập tên khi vào hoặc thêm tên và đổi con vật trong phòng chờ. Cô bấm vào tên của từng bé để sửa hoặc chọn **Mời bạn ra** nếu cần. Bé được mời ra vẫn có thể vào lại bằng link.
3. Cô bấm **Bắt đầu** và giới thiệu thẻ nếu đã bật tùy chọn. Trong **Nghe và chạm hình**, cô đọc câu trên màn của cô. Bé thấy lựa chọn của mình và các avatar đã chọn, còn cô thấy lựa chọn của từng bé. Đáp án tự mở khi đủ lượt chọn. Cô cũng có thể bấm **Mở đáp án ngay** để cả lớp đi tiếp khi còn bé chưa chọn.
4. Mỗi vòng được tối đa một sao nếu ít nhất một nửa số bé trong vòng chọn đúng, làm tròn lên. Bé vào giữa vòng được tính vào ngưỡng. Khi mở sớm, bé chưa chọn vẫn xem được đáp án và được ghi nhận là bỏ qua. **Cho cả lớp thử lại** giữ các sao đã nhận và có thể nhận sao của vòng chưa đạt. Bé mất mạng có thể nối lại với cùng tên, avatar và lựa chọn đã gửi. **Hoàn thành bài** hiện màn chúc mừng sau vòng cuối. Khi cô xác nhận **Đóng phòng**, link mời hết hiệu lực và bài vẫn nằm trong thư viện.
5. Nút loa phát câu đọc hoặc các phương án tiếng Anh, tùy kiểu chơi. Khi đáp án mở, bé có thể nghe từ đúng và xem hình, nghĩa, câu mẫu theo nội dung cô đã nhập. Trong **Nghe và chạm hình**, mục **Hiện câu đọc trên màn bé** mặc định bật. Cô có thể ẩn dòng chữ, bé vẫn bấm loa để nghe câu. Nút **Âm thanh** trên thanh đầu trang tắt cả phát âm và hiệu ứng trên trình duyệt đang dùng.
6. Trong lúc chơi, tải lại màn cô hoặc một bé đã chọn hình để kiểm tra phiên được giữ. Có thể tạm ngắt mạng ở một bé, cho cô sang câu mới rồi bật mạng để kiểm tra việc nối lại.

Khi dạy thật, cô gửi **link HTTPS trên domain của lớp** vào Google Meet. Link `127.0.0.1` hoặc `localhost` chỉ mở được trên máy đang chạy app. Trên điện thoại, bé có thể mở link ở trình duyệt rồi dùng bộ chuyển ứng dụng để quay lại Meet khi cần nghe cô. Nếu Meet hỗ trợ thu nhỏ trên thiết bị, bé có thể dùng chế độ đó. Với lớp có hai thiết bị mỗi bé, một thiết bị mở Meet và thiết bị kia mở link trò chơi.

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

Playwright dùng JAR đã đóng gói trong `backend/target/`. Bộ kiểm thử tự chạy server và Vite ở các cổng riêng 18080 và 15173. Có thể đặt `QUEST_BROWSER_PATH` thành đường dẫn đến Chromium hoặc Google Chrome đã sẵn có để dùng trình duyệt đó cho bài kiểm thử.

Nếu Windows đang giữ JAR của phiên dạy, có thể đóng gói riêng bằng `.\mvnw.cmd '-Dquest.build-directory=target/test-build' package` trong `backend/` và đặt `QUEST_TEST_BACKEND_JAR` thành đường dẫn tuyệt đối đến JAR mới trước khi chạy Playwright.

## Dữ liệu bài học

Backend mặc định lưu tệp JSON trong `./data/lessons` và ảnh đã chuẩn hóa thành PNG trong `./data/images`, tính từ thư mục chạy backend. Ảnh được thu nhỏ nếu cạnh dài vượt 1200 px. Để dữ liệu sống qua lần build hoặc triển khai mới, đặt `QUEST_DATA_DIR` thành đường dẫn tuyệt đối tới thư mục có quyền ghi hoặc volume bền vững.

```powershell
$env:QUEST_DATA_DIR = 'D:\Little English Quest Data'
.\mvnw.cmd spring-boot:run
```

Sao lưu cả hai thư mục con. Ảnh được đặt tên bằng ID ngẫu nhiên và lưu bất biến. Gỡ hình hoặc xóa bài loại bỏ tham chiếu trong bài. Tệp ảnh được giữ lại để các bản sao và phòng đang chơi tiếp tục truy cập. Thư mục dữ liệu mặc định đã được bỏ qua trong Git. Nếu chọn thư mục khác trong repo, hãy bỏ qua đường dẫn đó hoặc dùng thư mục ngoài repo.

## Chạy trên một domain

1. Đóng gói backend và build frontend theo hướng dẫn trên. Đặt `TEACHER_ACCESS_CODE` trong môi trường server và cấp mã riêng cho giáo viên. Bản cục bộ cho phép để trống. Link mời chỉ mang mã phòng.
2. Khi reverse proxy kết thúc TLS, đặt `SESSION_COOKIE_SECURE=true` và `FORWARD_HEADERS_STRATEGY=framework`. Giữ backend ở loopback nếu proxy chạy cùng máy. Proxy cần loại bỏ header `Forwarded` do client gửi và tự đặt các header `X-Forwarded-*` từ request thực để Spring xác định đúng origin.
3. Đặt `QUEST_DATA_DIR` tới volume bền vững rồi chạy một tiến trình backend bằng `java -jar backend/target/little-english-quest-1.0.0.jar`. Dùng cùng một domain HTTPS để phục vụ `frontend/dist/` và chuyển nguyên đường dẫn `/api/*`, `/ws/*` tới backend. Cần bật WebSocket upgrade và fallback `index.html` cho `/lessons`, `/lessons/{id}`, `/join/{roomCode}` và `/teacher/{roomCode}`.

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

Phòng và lựa chọn nằm trong RAM của một instance backend. Khởi động lại server làm mất phòng và yêu cầu cô mở lại phiên thư viện. Bài và ảnh đã lưu vẫn nằm trong thư mục dữ liệu. Mỗi phòng mặc định hết hạn sau hai giờ kể từ lúc tạo.
