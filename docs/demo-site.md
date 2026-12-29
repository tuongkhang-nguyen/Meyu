# Bản dùng thử `/demo`

Ai mở `https://<địa chỉ Meyu>/demo` đều dùng được mọi chức năng của giáo viên mà không cần mã. Web chính vẫn yêu cầu mã như trước.

## Chạy trên máy Windows

Mở hai cửa sổ cmd tại thư mục gốc của dự án.

```bat
cd backend
set "QUEST_LOCAL_DEVELOPMENT=true"
set "QUEST_DEMO_ENABLED=true"
.\mvnw.cmd spring-boot:run
```

```bat
cd frontend
npm run dev
```

Mở <http://127.0.0.1:5173/demo/>. Dùng cổng 5173, vì ở local cổng 8080 không mở được trang con.

## Bật và tắt

1. Render → **Environment**: thêm `QUEST_DEMO_ENABLED=true`, chọn **Save only**.
2. Commit, push rồi chạy **Deploy Meyu**.
3. Mở `/demo` ở cửa sổ ẩn danh để kiểm tra. Log có `DEMO_STARTED`.

Để tắt, đổi biến thành `false` rồi khởi động lại service. Khi tắt, `/demo` trả về 404.

## Người xem thấy gì

- Trang chủ có 6 gợi ý trải nghiệm. Trong phòng, màn hình của cô có một dòng hướng dẫn đổi theo từng bước và từng trò (`src/demo-guide.js`), gồm cả cách mở vai học sinh. Màn hình của bé giữ nguyên như bản thật.
- Trang chủ và phòng của cô đều ghi rõ đây là bản trải nghiệm, có thêm phần hướng dẫn nên không giống thật 100%.
- 2 giáo trình rút gọn từ Family and Friends 1 và 4 (8 Unit), 4 bài học riêng, 4 bé hư cấu ở các mức sao khác nhau.
- Sao lưu và khôi phục ZIP chạy trên dữ liệu mẫu. Google Drive tắt.

## Cách ly với dữ liệu thật

`DemoSite` mở một Meyu thứ hai trong cùng tiến trình Java, tại đường dẫn `/demo`:

| Phần | Web chính | Bản dùng thử |
| --- | --- | --- |
| Dữ liệu | Supabase hoặc `QUEST_DATA_DIR` | Thư mục tạm, xóa khi bản dùng thử tắt |
| Phiên | Cookie `JSESSIONID`, đường dẫn `/` | Cookie `MEYU_DEMO`, đường dẫn `/demo` |
| Phòng học | Trong RAM của web chính | Trong RAM của bản dùng thử |
| Biến môi trường | Đầy đủ | Không nhận biến nào, trừ `QUEST_PUBLIC_ORIGIN` |

Trong frontend, mọi địa chỉ API và trang phải bắt đầu bằng `base` của `src/base.js`. `tests/base.test.js` báo lỗi khi có địa chỉ viết thẳng.

## Vòng đời

- Bản dùng thử khởi động ở lượt truy cập đầu tiên và tắt sau 30 phút không có ai dùng, để trả lại bộ nhớ.
- Để demo luôn mở sẵn, cho UptimeRobot gọi `/demo/healthz` mỗi 5 phút. Lượt gọi này giữ demo chạy nhưng không tính là khách, nên dữ liệu vẫn tự làm mới. Không dùng `/demo` để gọi, vì địa chỉ đó được tính là khách.
- Mọi người xem dùng chung một bộ dữ liệu. Dữ liệu tự làm mới khi có khách mới và 10 phút trước đó không có ai dùng. Người xem cũng có nút **Làm mới dữ liệu**.
- Ảnh tải lên bị chặn khi tổng dung lượng vượt 200 MB, vì ổ đĩa dùng chung với web chính.
- Bản dùng thử và lớp học thật dùng chung CPU và 512 MB RAM. Có thể tắt bản dùng thử khi không cần.

## Hiệu năng

Đo mô phỏng ngày 29/12/2026 trên Windows, giới hạn 512 MB RAM, heap 230 MB. Chưa đo trên Render. Cột 0,05 CPU là trường hợp nhân CPU của Render chậm bằng nửa máy đo.

| | 0,1 CPU | 0,05 CPU |
| --- | --- | --- |
| Mở `/demo` lần đầu, khi web chính đã thức | 39 giây | 91 giây |
| Mở một trang | 1,4–2,3 giây | 2,8–5,6 giây |
| Tạo phòng | 4,2 giây | 8,7 giây |
| Bé trả lời, cô thấy kết quả | 0,1 giây | 1,4 giây |
| Làm mới dữ liệu | 7 giây | 18 giây |
| Lớp học thật trong lúc demo khởi động (p95) | 0,6 giây | 1,0 giây |

- RAM tiến trình cao nhất khoảng 380 MB, kể cả khi demo và web chính cùng nhận ảnh 12 MP. Chưa đo nhập PDF.
- Demo và web chính dùng chung một lượt xử lý ảnh và PDF. Khi 3 ảnh của demo xếp trước, ảnh của cô mất 17 giây thay vì 8 giây.
- Một lượt xem các trang chính tải khoảng 4 MB.

## Đổi dữ liệu mẫu

1. Mở `/demo`, chỉnh dữ liệu theo ý muốn.
2. **Cài đặt → Sao lưu**: tải bản ZIP.
3. Chép đè lên `backend/src/main/resources/demo/meyu-demo.zip` rồi deploy.

Không dùng ZIP của web chính, vì trong đó có hồ sơ các bé thật.
