# Dùng Supabase cho Meyu

Khi bật, Meyu lưu bài học, giáo trình và cài đặt trong PostgreSQL, lưu ảnh trong bucket private của Supabase. Ổ đĩa Render chỉ là bộ nhớ đệm. Khi tắt, Meyu chạy như trước với thư mục dữ liệu và Google Drive.

## 1. Tạo project

1. Trên Supabase, tạo project ở region **Southeast Asia (Singapore)**. Lưu mật khẩu database.
2. **Storage → New bucket**: tên `meyu-private`, tắt **Public bucket**.
3. Lấy bốn giá trị:

| Biến | Lấy ở đâu |
| --- | --- |
| `SUPABASE_DB_URL` | **Connect → Session pooler**, cổng `5432`. Xóa phần `:[YOUR-PASSWORD]`, còn dạng `postgresql://postgres.<ref>@<host>.pooler.supabase.com:5432/postgres` |
| `SUPABASE_DB_PASSWORD` | Mật khẩu database |
| `SUPABASE_URL` | `https://<ref>.supabase.co` |
| `SUPABASE_SECRET_KEY` | **Settings → API Keys → Secret key** (`sb_secret_…`) |

Không dùng Direct connection (cần IPv6) hoặc Transaction pooler (cổng `6543`). Secret key có toàn quyền trên project, chỉ đặt trên máy chủ.

## 2. Kiểm tra từ máy Windows

```powershell
cd backend
.\mvnw.cmd -DskipTests package
cd ..
powershell -ExecutionPolicy Bypass -File hosting\Test-Supabase.ps1
```

Kết quả đúng là `OK SUPABASE_LOADED …`. Script tạo bảng nếu chưa có và không sửa dữ liệu đã lưu.

## 3. Chuyển production

1. Đóng phòng học và phiên nhập PDF. Tải một bản ZIP và giữ lại.
2. **Render → Environment**: thêm bốn biến trên và `QUEST_SUPABASE_ENABLED=true`. Giữ `QUEST_DEPLOYMENT_RECOVERY=true` và các biến Google Drive. Chọn **Save only**.
3. Commit, push rồi chạy **Deploy Meyu**.

Workflow khóa ghi và sao lưu máy cũ lên Drive. Máy mới khôi phục bản đó và đưa toàn bộ lên Supabase trước khi mở web. Nếu lỗi, máy mới không nhận truy cập.

Kiểm tra bài học, ảnh, theme. Log có `STARTUP_RECOVERY_SUCCESS`. Sửa một bài, chọn **Manual Deploy → Restart service**, rồi xem thay đổi còn không. Log khi khởi động lại có `SUPABASE_LOADED`.

## Vận hành

- Meyu chỉ báo đã lưu khi Supabase đã ghi xong. Nếu mất kết nối, lần lưu báo lỗi và nội dung cũ được giữ.
- Nếu Supabase không truy cập được lúc khởi động, web chưa mở và Meyu tự thử lại. Tìm `STARTUP_DATABASE_FAILED` trong log.
- Hai máy chủ dùng chung project không ghi đè nhau. Máy bỏ lỡ thay đổi sẽ yêu cầu cô tải lại rồi tự cập nhật.
- Không cần `QUEST_SHUTDOWN_BACKUP_ENABLED` khi dùng Supabase. Workflow vẫn tạo ZIP trên Drive trước mỗi lần deploy, làm bản sao độc lập.
- Phòng đang chơi và phiên đăng nhập vẫn nằm trong RAM và mất khi Render khởi động lại.
- Đừng sửa trực tiếp các bảng `meyu_runtime` hoặc tệp trong `runtime/` của bucket.

## Tự giữ project hoạt động

Workflow **Keep Meyu ready** chạy mỗi 6 giờ. Nó mở Meyu để Meyu đọc database. Nếu project đã tạm dừng, nó gọi Supabase để khôi phục rồi đợi web sẵn sàng. Workflow không deploy và không ghi dữ liệu.

1. Supabase → **Account → Access Tokens**: tạo token cho Meyu. Đặt hạn dài nhất có thể và ghi lại ngày hết hạn.
2. GitHub → **Settings → Secrets and variables → Actions**: tạo **Repository secret** `SUPABASE_ACCESS_TOKEN`, và **Repository variable** `SUPABASE_PROJECT_REF` là phần `<ref>` trong `https://<ref>.supabase.co`.
3. **Actions → Keep Meyu ready → Run workflow**. Log đúng có `Supabase project is active.` và `Meyu is ready.`

Token này quản lý được tài khoản Supabase, chỉ lưu trong GitHub secret. Thiếu token thì workflow vẫn giữ Meyu hoạt động, nhưng không tự khôi phục được. GitHub gửi email khi workflow lỗi.

## Giới hạn gói Free

- Project tạm dừng sau khoảng một tuần ít hoạt động. Workflow **Keep Meyu ready** ngăn việc này và tự khôi phục. Nếu workflow báo lỗi, vào dashboard và chọn **Restore project**.
- Storage 1 GB, database 500 MB, băng thông 5 GB mỗi tháng. Dữ liệu tháng 12/2026 có khoảng 63 MB ảnh. Ảnh chỉ tải về Render khi được xem. Mỗi lần tạo ZIP hoặc deploy cần tải các ảnh chưa có trên ổ đĩa, tối đa khoảng 63 MB.
- Gói Free không có bản sao lưu database để tải về. Tiếp tục giữ ZIP của Meyu.
- Ảnh đã xóa hoặc bị thay khi khôi phục ZIP vẫn còn trong bucket.

## Quay lại cách cũ

Đặt `QUEST_SUPABASE_ENABLED=false` với **Save only**, rồi chạy **Deploy Meyu** với một commit mới. ZIP trước khi deploy mang dữ liệu mới nhất về ổ đĩa Render. Nếu bật Supabase lại sau đó, cũng dùng workflow: Meyu lấy ZIP mới hơn thay cho dữ liệu cũ trong Supabase. Không dùng Manual Deploy với commit mới để bật hoặc tắt Supabase.
