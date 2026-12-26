# Kế hoạch giảm ảnh hưởng của gói Render Free

Lập ngày 25/12/2026 sau khi đo project trên cấu hình 512 MB RAM. Render Free có 0,1 CPU, ổ đĩa tạm, ngủ sau 15 phút không có truy cập và 5 GB băng thông mỗi tháng.

| Bước | Nội dung | Trạng thái |
| --- | --- | --- |
| 1 | Giới hạn bộ nhớ khi xử lý ảnh và PDF, tăng heap | Đã làm |
| 2 | Cache ảnh và file tĩnh, nén hình và nhạc của Adventure | Đã làm |
| 3 | Khôi phục từ bản sao lưu cũ hơn khi bản lúc tắt máy bị thiếu hoặc hỏng | Đã làm |
| 4 | Chuyển dữ liệu sang PostgreSQL và Storage của Supabase | Code xong, chờ cấu hình project và chuyển production |

## Bước 1: bộ nhớ

- Mỗi lúc chỉ xử lý một ảnh tải lên hoặc một thao tác PDF (`HeavyWork`). Yêu cầu khác chờ tối đa 35 giây rồi nhận `IMAGE_BUSY` hoặc `PDF_BUSY`.
- Tối đa 2 bản xem trước PDF cùng mở, trước đây là 4. Giáo viên bắt đầu lượt mới thì bản xem trước cũ của chính người đó được đóng.
- Heap là 45% RAM (khoảng 230 MB trên 512 MB). Đổi bằng biến `QUEST_HEAP_PERCENT`.
- Giới hạn 100 MB và 300 trang được giữ nguyên. Kế hoạch ban đầu là 30 MB và 100 trang, nhưng hai giáo trình hiện có dùng tới trang 111 và 117.

## Bước 2: băng thông

- Ảnh học liệu: trình duyệt được phép xem sẽ giữ 7 ngày. File có mã băm trong `/assets`: một năm. Hình, nhạc, mascot và model: một ngày.
- Hình Adventure giảm từ 4,97 MB còn 1,29 MB. Nhạc nền giảm từ 2,36 MB còn 1,04 MB. Bản gốc nằm trong `frontend/art-source/word-race`.

## Bước 3: khôi phục

- Khi ổ đĩa trống và bản lúc tắt máy không dùng được, Meyu thử các bản khác theo thứ tự mới nhất: bản lúc tắt máy trước đó, bản trước khi deploy, bản sao lưu thủ công.
- Mục Google Drive trong phần sao lưu hiện cảnh báo kèm thời điểm của bản đã dùng. Các chỉnh sửa sau thời điểm đó đã mất.
- Meyu vẫn chưa mở web khi không còn bản nào đọc được, hoặc khi commit chưa từng chạy trên service này.

## Bước 4: Supabase

Làm theo [hướng dẫn Supabase](supabase-setup.md). Bật bằng `QUEST_SUPABASE_ENABLED=true`.

- Các tài liệu JSON và danh mục ảnh nằm trong schema `meyu_runtime`. Ảnh nằm trong bucket private, đặt tên theo SHA-256. Ảnh chỉ được tải về ổ đĩa khi cần, vì tải cả 63 MB ở mỗi lần Render thức dậy sẽ dùng hết 5 GB băng thông sau khoảng 80 lần.
- Cách này khác phase MT1.2B trong [kế hoạch nhiều giáo viên](multi-teacher/MT1.0-migration-plan.md). Các bảng quan hệ theo giáo viên trong schema `meyu` chưa được web dùng và vẫn dành cho phase đó. Bản ZIP của Meyu vẫn là nguồn cho công cụ migration.

Không dùng PostgreSQL Free của Render vì database hết hạn sau 30 ngày.
