<p align="center">
  <img src="frontend/public/art/brand/meyu-touch.png" alt="Logo chính thức của MeYu" width="112">
</p>

<h1 align="center">MeYu</h1>

<p align="center"><strong>Chuẩn bị một bộ học liệu, dùng cho nhiều trò chơi tiếng Anh.</strong></p>

<p align="center">
  <img src="https://img.shields.io/badge/React-19-087EA4" alt="React 19">
  <img src="https://img.shields.io/badge/Java-21-B65B18" alt="Java 21">
  <img src="https://img.shields.io/badge/Spring_Boot-4-3F7D20" alt="Spring Boot 4">
  <img src="https://img.shields.io/badge/WebSocket-Realtime-45566C" alt="WebSocket realtime">
</p>

<p align="center">
  <a href="https://meyu-30rx.onrender.com/demo"><strong>▶ Dùng thử, không cần tài khoản</strong></a>
  &nbsp;·&nbsp;
  <a href="https://meyu-30rx.onrender.com/">Website chính thức</a>
</p>

<img src="docs/screenshots/home.webp" alt="Trang chủ MeYu với mascot cô giáo và năm khu vực chính">

## Giới thiệu

**MeYu là ứng dụng web giúp giáo viên dạy tiếng Anh trực tuyến cho trẻ nhỏ bằng trò chơi.** Cô mở phòng học, gửi link cho bé, rồi cùng chơi trong lúc gọi Google Meet. Màn hình của cô và của bé cập nhật cùng lúc.

- **Vấn đề:** trẻ nhỏ dễ mất tập trung khi học qua màn hình, còn giáo viên tốn thời gian soạn lại nội dung cho từng trò chơi.
- **Giải pháp:** giáo viên chuẩn bị từ vựng, hình và câu một lần, rồi dùng lại cho 11 trò chơi luyện nghe, đọc, nói và đánh vần. Bé tích sao trong lớp để trang trí không gian riêng.
- **Vai trò:** dự án cá nhân, tôi thực hiện một mình toàn bộ sản phẩm.
- **Phạm vi:** sản phẩm hoàn chỉnh đang chạy trên Internet, gồm giao diện, máy chủ, cơ sở dữ liệu, kiểm thử tự động và quy trình triển khai.

### Xem nhanh sản phẩm

| | Địa chỉ | Ghi chú |
| --- | --- | --- |
| **Bản dùng thử** | **<https://meyu-30rx.onrender.com/demo>** | Mở khu vực giáo viên với dữ liệu mẫu, không cần mã. Có thể thoải mái thêm, sửa, xóa. |
| **Website chính thức** | <https://meyu-30rx.onrender.com/> | Khu vực giáo viên cần mã truy cập để bảo vệ dữ liệu lớp học. |

> Dự án chạy trên máy chủ miễn phí nên lần mở đầu tiên có thể mất vài phút. Trang dùng thử sẽ tự chuyển khi sẵn sàng.

**Gợi ý trải nghiệm trong 3 phút:** mở bản dùng thử → chọn **Bắt đầu buổi học** → tạo phòng → sao chép link mời và mở bằng điện thoại hoặc cửa sổ ẩn danh để đóng vai học sinh.

### Điểm nổi bật

| Năng lực | Thể hiện trong dự án |
| --- | --- |
| **Full-stack** | Giao diện React 19, máy chủ Java 21 và Spring Boot 4, dữ liệu trên PostgreSQL (Supabase). |
| **Thời gian thực** | Đồng bộ phòng học qua WebSocket, tự kết nối lại khi mất mạng. |
| **Trải nghiệm người dùng** | Giao diện riêng cho giáo viên và trẻ nhỏ, dùng được trên điện thoại và bằng bàn phím. |
| **Chất lượng** | Hơn 500 ca kiểm thử tự động cho máy chủ, giao diện và luồng trên trình duyệt. |
| **Vận hành** | Đóng gói bằng Docker, triển khai lên Render qua GitHub Actions, sao lưu dữ liệu trước mỗi lần triển khai. |

[Chức năng](#chức-năng) · [Trò chơi](#trò-chơi) · [Công nghệ](#công-nghệ) · [Kiến trúc](#kiến-trúc) · [Điểm kỹ thuật](#điểm-kỹ-thuật) · [Chạy local](#chạy-local)

## Chức năng

| Giáo viên | Học sinh |
| --- | --- |
| Quản lý giáo trình, Unit, bài học, từ vựng, ngữ pháp, ngữ âm và câu luyện tập. Nhập giáo trình hoặc danh sách từ bằng Excel. | Vào phòng bằng link hoặc mã, đặt tên và chọn avatar. |
| Trích xuất ảnh từ PDF, xem trước vùng cắt, chọn ảnh đưa vào kho và kiểm tra những ảnh cần cải thiện. | Nghe từ, chạm hình, ghép chữ, xếp câu hoặc lái kart tùy trò. Giao diện hỗ trợ thao tác chạm và thích ứng với màn hình nhỏ. |
| Cấu hình trò theo học liệu, xem tiến độ từng bé, công bố đáp án tự động hoặc thủ công ở chế độ hỗ trợ, đổi Unit và trò trong cùng phòng. | Nhận phản hồi bằng hình ảnh, biểu cảm mascot, điểm và sao. Xem tổng kết của mình và về phòng chờ để chơi tiếp. |
| Hoàn tác và làm lại thao tác cấu trúc thẻ trong bản nháp. Tùy chỉnh màu, chủ đề, logo và chuyển động. Tải hoặc khôi phục dữ liệu bằng ZIP. | Tiếp tục câu hiện tại khi kết nối được khôi phục. |
| Tạo nhân vật cho từng bé, xem số sao đã tích và mở không gian của bé ngay trong phòng học. | Dùng sao để đổi trang phục, đồ dùng và thú cưng, đồng thời học tên tiếng Anh của từng món. |

<img src="docs/screenshots/teacher-classroom.webp" alt="Màn hình giáo viên với bảng câu hỏi, danh sách học sinh và nút công bố đáp án">

*Phòng học trong bản dùng thử. Giáo viên xem tiến độ của bé ngay cạnh bảng câu hỏi.*

<img src="docs/screenshots/kid-space.webp" alt="Không gian của bé với nhân vật, thú cưng và các món đồ đổi bằng sao">

*Không gian của bé. Mỗi món đồ là một từ tiếng Anh, đổi bằng sao kiếm được trong lớp.*

<details>
<summary>Xem quản lý học liệu, chuẩn bị bài và tổng kết</summary>

| Danh sách giáo trình | Các Unit trong giáo trình |
| --- | --- |
| <img src="docs/screenshots/curriculum-overview.webp" alt="Các giáo trình mẫu trong thư viện MeYu" width="500"> | <img src="docs/screenshots/curriculum-units.webp" alt="Các chủ đề Animals, Toys và Colors trong English Explorers" width="500"> |

| Từ vựng trong Unit | Cấu hình trò chơi |
| --- | --- |
| <img src="docs/screenshots/vocabulary-management.webp" alt="Bảng từ vựng với hình, từ tiếng Anh và nghĩa tiếng Việt" width="500"> | <img src="docs/screenshots/game-configuration.webp" alt="Bước chọn phương án và cách công bố trước khi mở phòng" width="500"> |

| Nhập ảnh từ PDF | Kiểm tra ảnh |
| --- | --- |
| <img src="docs/screenshots/pdf-image-import.webp" alt="Cửa sổ xem trước và chọn hình từ PDF mẫu" width="500"> | <img src="docs/screenshots/image-quality.webp" alt="Kết quả kiểm tra độ phân giải và các từ thiếu ảnh" width="500"> |

| Màn hình vào phòng | Tổng kết của lớp |
| --- | --- |
| <img src="docs/screenshots/student-join.webp" alt="Học sinh nhập tên và chọn avatar" width="500"> | <img src="docs/screenshots/game-summary.webp" alt="Giáo viên xem lượt hoàn thành, điểm và kết quả của từng bé" width="500"> |

| Tổng kết của bé | Màn hình điện thoại |
| --- | --- |
| <img src="docs/screenshots/student-summary.webp" alt="Phần thưởng và lời chúc mừng sau khi chơi" width="500"> | <img src="docs/screenshots/mobile-student.webp" alt="Màn chọn từ ở viewport điện thoại" width="185"> |

</details>

## Trò chơi

| Trò chơi | Mục tiêu học tập | Cách tương tác |
| --- | --- | --- |
| **Nghe và chạm hình** | Nghe hiểu từ hoặc câu gợi ý | Nghe rồi chọn hình tương ứng. |
| **Nhìn hình, chọn từ** | Nhận diện và đọc từ | Nhìn hình rồi chọn từ tiếng Anh. |
| **Đọc nghĩa, chọn từ** | Liên hệ nghĩa tiếng Việt với từ tiếng Anh | Đọc nghĩa và chọn từ tương ứng. |
| **Đúng/Sai nhanh** | Đối chiếu hình và từ | Chọn Đúng hoặc Sai cho cặp đang hiện. |
| **Điền chữ còn thiếu** | Đánh vần | Chạm các khối chữ để điền vào ô trống. |
| **Điền câu** | Dùng từ và nhận biết trật tự câu | Chọn từ điền vào chỗ trống hoặc xếp các phần thành câu. |
| **Đoán hình bí ẩn** | Gợi nhớ từ qua manh mối thị giác | Quan sát khi các ô che lần lượt mở, rồi nói qua Meet hoặc chọn từ theo cấu hình. |
| **Tìm đồ vật** | Hiểu từ trong ngữ cảnh | Đọc hoặc nghe yêu cầu rồi tìm và chạm vào đồ vật trong cảnh. |
| **Vòng quay may mắn** | Ôn đọc, nói nghĩa và gọi tên đồ vật | Quay để nhận thử thách, trả lời qua Meet và nhận đánh giá từ giáo viên. |
| **Word Race Classic** | Luyện từ vựng qua câu hỏi ngắn | Chọn đáp án để đưa kart tiến về đích trong buổi học 1–1. |
| **Word Race Adventure** | Luyện từ vựng và ôn những mục cần luyện lại | Điều khiển kart, dừng tại các trạm để trả lời và làm câu ôn tập trong buổi học 1–1. |

| Nhìn hình, chọn từ | Word Race Adventure |
| --- | --- |
| <img src="docs/screenshots/student-picture-word.webp" alt="Học sinh nhìn hình con mèo và chọn từ trong phòng học" width="500"> | <img src="docs/screenshots/student-word-race-adventure.webp" alt="Góc nhìn học sinh lái kart với thanh nhiên liệu và các trạm" width="500"> |

<details>
<summary>Xem các trò khác trong thư viện chơi thử</summary>

| Nghe và chạm hình | Đọc nghĩa, chọn từ |
| --- | --- |
| <img src="docs/screenshots/student-listen-picture.webp" alt="Bảng hình để học sinh chọn theo câu nghe" width="500"> | <img src="docs/screenshots/student-meaning-word.webp" alt="Phiên chơi thử chọn từ tiếng Anh theo nghĩa tiếng Việt" width="500"> |

| Đúng/Sai nhanh | Điền chữ còn thiếu |
| --- | --- |
| <img src="docs/screenshots/student-true-false.webp" alt="Hai lựa chọn để đối chiếu hình và từ" width="500"> | <img src="docs/screenshots/student-missing-letters.webp" alt="Ô trống và các chữ cái để ghép từ" width="500"> |

| Điền câu | Đoán hình bí ẩn |
| --- | --- |
| <img src="docs/screenshots/student-sentence.webp" alt="Câu tiếng Anh có ô trống và các phương án" width="500"> | <img src="docs/screenshots/student-guess-picture.webp" alt="Bảng hình được che bằng các ô màu" width="500"> |

| Tìm đồ vật | Vòng quay may mắn |
| --- | --- |
| <img src="docs/screenshots/student-find-objects.webp" alt="Bối cảnh minh họa và các đồ vật cần tìm" width="500"> | <img src="docs/screenshots/student-lucky-wheel.webp" alt="Vòng quay và bảng thử thách từ vựng" width="500"> |

<img src="docs/screenshots/student-word-race-classic.webp" alt="Kart tại vạch xuất phát và câu hỏi mẫu trong Word Race Classic" width="860">

*Word Race Classic với câu hỏi từ vựng ở đường đua Green Valley.*

</details>

## Một buổi học diễn ra thế nào?

```mermaid
flowchart LR
    A["Chuẩn bị giáo trình hoặc bài học"] --> B["Chọn nội dung và cấu hình trò"]
    B --> C["Mở phòng và gửi link"]
    C --> D["Học sinh vào phòng"]
    D --> E["Trả lời và công bố đáp án"]
    E --> F["Xem tổng kết"]
    F --> G["Chọn trò tiếp theo"]
    G --> E
```

Giáo viên có thể giới thiệu từ trước khi chơi, chọn cách công bố đáp án phù hợp với trò và quay lại danh sách lớp để tiếp tục với cùng mã phòng.

## Công nghệ

| Thành phần | Công nghệ và vai trò |
| --- | --- |
| Frontend | React 19, Vite 8, JavaScript và CSS. Vite proxy `/api` và `/ws` khi chạy local. |
| Backend | Java 21, Spring Boot 4.0.10, Spring MVC, Tomcat và Maven Wrapper. |
| Realtime | REST cho lệnh và truy vấn. Spring WebSocket cho snapshot phòng, tín hiệu con trỏ và cập nhật đường đua. |
| Lưu trữ | Trên production, học liệu và cài đặt nằm trong PostgreSQL, ảnh nằm trong Storage riêng tư của Supabase. Khi chạy local, dữ liệu là tệp JSON và PNG trong `QUEST_DATA_DIR`. Trạng thái phòng đang chơi nằm trong RAM. |
| Hình ảnh | Java2D và ImageIO để chuẩn hóa, kiểm tra và xử lý ảnh. TwelveMonkeys bổ sung đọc WebP. PDFBox 3 hỗ trợ trích xuất và render PDF. |
| Nhập và xuất tệp | Đọc Excel `.xlsx`, trích xuất ảnh PDF, sao lưu ZIP có manifest và SHA-256. |
| Kiểm thử | JUnit và MockMvc cho backend, Node Test Runner cho frontend, Playwright cho luồng trình duyệt. |
| Triển khai | Docker nhiều giai đoạn đóng gói frontend vào JAR. Blueprint Render chạy một instance, với health check `/healthz` và workflow GitHub Actions hỗ trợ sao lưu trước khi triển khai khi được cấu hình. |

## Kiến trúc

```mermaid
flowchart LR
    T["Trình duyệt giáo viên"] --> A["Ứng dụng React"]
    S["Trình duyệt học sinh"] --> A
    subgraph Server["Java / Spring Boot"]
        R["REST API"] --> P["RoomService"]
        W["WebSocket"] <--> P
        P --> G["GameDeck và logic từng trò"]
        R --> C["Giáo trình và thư viện bài học"]
        C --> G
        C --> I["Xử lý ảnh và PDF"]
        C --> D["Supabase: PostgreSQL và Storage<br/>hoặc tệp JSON và PNG khi chạy local"]
        I --> D
        P --> M["Trạng thái phòng trong RAM"]
    end
    A <-->|Lệnh và truy vấn| R
    A <-->|Snapshot và tín hiệu realtime| W
```

Backend quản lý trạng thái phòng và quyết định khi nào từng vai trò được thấy dữ liệu kết quả. Sau mỗi thay đổi, máy chủ gửi snapshot dành riêng cho giáo viên hoặc học sinh. Client dùng revision để bỏ qua dữ liệu cũ, tự kết nối lại và chuyển sang polling REST khi WebSocket tạm thời gián đoạn.

## Điểm kỹ thuật

- **Vòng đời phòng và tính nhất quán.** Máy trạng thái điều phối phòng chờ, giới thiệu, mở câu, công bố và tổng kết. `gameId` và `attemptId` giúp server từ chối thao tác gửi từ trò hoặc lượt cũ. Phòng học được giữ nguyên khi giáo viên đổi nội dung.
- **Công bố đáp án và tính điểm.** Server tách dữ liệu theo vai trò và chỉ gửi đáp án cho học sinh ở giai đoạn phù hợp. Chấm điểm và công bố xử lý trên backend. Kết thúc sớm giữ kết quả đã chấm và tách câu bỏ qua khỏi câu sai.
- **Tái sử dụng học liệu.** Giáo trình liên kết Unit, bài học, câu và từ vựng. Cùng bộ thẻ có thể sinh câu hỏi cho nhiều trò, với kiểm tra riêng theo loại nội dung và cấu hình trò.
- **Nhập và xử lý hình ảnh.** Excel có bước xem trước và chỉ ra lỗi theo dòng. Luồng PDF tận dụng ảnh nhúng khi phù hợp hoặc render vùng cắt với độ phân giải thích ứng. Giáo viên kiểm tra chất lượng và có thể lấy lại ảnh từ nguồn PDF.
- **Bảo vệ dữ liệu khi chỉnh sửa.** Revision giúp phát hiện bản cũ trước khi ghi đè. Các store ghi qua tệp tạm và thay thế nguyên tử. Khôi phục ZIP kiểm tra checksum, dữ liệu tham chiếu và chuẩn bị rollback trước khi thay dữ liệu hiện tại.
- **Undo/Redo và khả năng truy cập.** Lịch sử thao tác cấu trúc thẻ nằm trong bản nháp, giữ các chỉnh sửa văn bản khác và không cần gọi lại API. Giao diện có điều khiển bằng bàn phím, nhãn trợ năng, tùy chọn giảm chuyển động và thông báo lỗi có hướng xử lý.

Xem thêm [xử lý chất lượng ảnh](docs/image-quality-img1.4.md), [lịch sử chỉnh sửa bản nháp](docs/undo-actions.md) và [khả năng truy cập ở màn học sinh](docs/student-accessibility.md). Có thể dùng [mẫu Excel của MeYu](frontend/public/Mau_nhap_tu_vung_Meyu.xlsx) để nhập từ vựng.

## Cấu trúc thư mục

```text
frontend/     Ứng dụng React, tài nguyên giao diện và kiểm thử Playwright
backend/      Spring Boot, logic phòng, học liệu và xử lý ảnh
docs/         Ghi chú kỹ thuật và ảnh chụp giao diện
hosting/      Hướng dẫn triển khai và script vận hành
Dockerfile    Build frontend và đóng gói ứng dụng
render.yaml   Blueprint Render
```

## Chạy local

Cần **JDK 21**, **Node.js 22.12 trở lên** và npm. Maven Wrapper nằm trong repository.

```bash
git clone https://github.com/tuongkhang-nguyen/Meyu.git
cd Meyu
```

**Terminal 1 · Backend**

```bash
cd backend
QUEST_LOCAL_DEVELOPMENT=true ./mvnw spring-boot:run
```

Trên Windows PowerShell, chạy các lệnh tương đương từ thư mục gốc.

```powershell
cd backend
$env:QUEST_LOCAL_DEVELOPMENT = 'true'
.\mvnw.cmd spring-boot:run
```

**Terminal 2 · Frontend** từ thư mục gốc.

```bash
cd frontend
npm ci
npm run dev
```

Mở [http://127.0.0.1:5173](http://127.0.0.1:5173). Backend mặc định lắng nghe ở cổng `8080`. Có thể đặt `QUEST_DATA_DIR` trước khi chạy backend để chọn thư mục dữ liệu riêng. `QUEST_LOCAL_DEVELOPMENT=true` cho phép mở phiên giáo viên không cần mã khi backend chỉ lắng nghe trên loopback. Với môi trường triển khai, cấu hình `TEACHER_ACCESS_CODE` và `QUEST_PUBLIC_ORIGIN` theo [hướng dẫn Render](hosting/meyu-deployment.md).

Đặt `QUEST_DEMO_ENABLED=true` để mở [bản dùng thử](docs/demo-site.md) tại `/demo`, có dữ liệu mẫu riêng và không cần mã giáo viên.

| Kiểm tra | Lệnh |
| --- | --- |
| Backend, từ `backend/` | `./mvnw test` hoặc `.\mvnw.cmd test` trên Windows |
| Frontend, từ `frontend/` | `npm test` và `npm run build` |
| Trình duyệt | Đóng gói JAR bằng `./mvnw package` hoặc `.\mvnw.cmd package`. Từ `frontend/`, chạy `npx playwright install chromium` rồi `npm run test:e2e`. |
