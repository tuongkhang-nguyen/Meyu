# Triển khai Meyu trên Render Free

## Thiết lập

- Đặt **Auto-Deploy → Off** và Health Check Path là `/healthz` trên Render. Blueprint trong repo dùng Free, một instance và storage tạm.
- Giữ OAuth hiện có và scope `drive.file`. Đặt `QUEST_CLOUD_BACKUP_ENABLED=true`, `QUEST_DEPLOYMENT_BACKUP=true` và `QUEST_DEPLOYMENT_SECRET` bằng một secret ngẫu nhiên dài ít nhất 32 ký tự. Giữ các cấu hình production hiện có như `TEACHER_ACCESS_CODE` và `QUEST_PUBLIC_ORIGIN`.
- Trong GitHub Environment `production`, tạo variables `MEYU_URL` (origin HTTPS, không có dấu gạch chéo cuối) và `RENDER_SERVICE_ID`. Tạo secrets `MEYU_DEPLOYMENT_SECRET` trùng với giá trị trên Render, và `RENDER_API_KEY` có quyền deploy, đọc trạng thái dịch vụ và đọc biến recovery. Đặt biến recovery trực tiếp trên service để workflow kiểm tra được. [Render API](https://api-docs.render.com/reference/retrieve-env-var)
- Mỗi lần chạy **Deploy Meyu** dùng đúng SHA của ref được chọn. SHA đầy đủ cũng là operation ID cố định. Workflow lấy ID Render deploy và đối chiếu recovery với commit, operation và cả hai ID backup trước khi báo thành công.
- Để dữ liệu không phụ thuộc ổ đĩa Render, dùng [Supabase](../docs/supabase-setup.md).

## Bootstrap lần đầu

1. Dừng dạy và chỉnh sửa trong cửa sổ bảo trì. Tải bản ZIP production về máy và thử khôi phục trên một thư mục dữ liệu riêng. Giữ ZIP này cho đến khi workflow thực tế được kiểm tra.
2. Tắt Auto-Deploy. Cấu hình secret và bật deployment backup nhưng giữ `QUEST_DEPLOYMENT_RECOVERY=false`. Triển khai thủ công bản chứa infrastructure này. Trên Free, nhập lại ZIP thủ công nếu thư mục dữ liệu mới trống, rồi kiểm tra số lượng và ảnh.
3. Đặt `QUEST_DEPLOYMENT_RECOVERY=true` bằng **Save only** để biến chỉ áp dụng cho deploy tiếp theo. Chạy **Deploy Meyu** cho một commit mới với dữ liệu đã được xác nhận trên instance đang hoạt động. So sánh kết quả recovery và kiểm tra nội dung. Không deploy thủ công một commit mới khi recovery bật mà chưa có backup liên kết.

## Xử lý lỗi triển khai

- Khi backup chưa được xác minh, workflow dừng trước lệnh Render deploy. Khi trạng thái Render hoặc kết quả upload không rõ, giữ khóa ghi và kiểm tra Deploys của dịch vụ cùng log Meyu. Tránh bấm chạy lại hoặc deploy qua Dashboard để vượt qua khóa.
- Khi Google Drive lỗi tạm thời (`CLOUD_BACKUP_REMOTE`, `CLOUD_BACKUP_NETWORK`, `CLOUD_BACKUP_TIMEOUT`), Meyu tự thử lại từng bước. Nếu vẫn lỗi, workflow kiểm tra Render không có deploy nào của commit đó, mở khóa ghi rồi thử lại, tối đa bốn lần. Nếu lần chạy trước để lại khóa vì các lỗi này, lần chạy sau cũng tự mở khóa. Các trường hợp khác vẫn cần kiểm tra thủ công như bên dưới.
- Tìm `Google Drive rejected a request` trong log Meyu để xem mã HTTP và lý do của Google. Log không chứa token, URL hay nội dung phản hồi.
- Chỉ mở khóa khi đã xác minh Render deploy không còn chạy, phiên bản đích chưa từng nhận traffic và endpoint đang trỏ tới instance nguồn. Khi đó gửi `POST /api/admin/deployment/<target-sha>/release` với header bearer deployment và JSON `{"confirmedInactive":true}`. Meyu đánh dấu bản backup đã hủy và giữ ZIP trên Drive. Dùng commit SHA mới cho lần triển khai tiếp theo.
- Nếu Render đã báo `live` nhưng chưa có xác nhận recovery đúng ID, giữ nguyên dữ liệu và điều tra. Một lần khởi động mất dữ liệu sau deploy ưu tiên bản shutdown của instance gần nhất. Nếu bản đó thiếu hoặc hỏng, Meyu dùng bản hợp lệ mới nhất trong các bản shutdown cũ, pre-deploy và thủ công, ghi log `STARTUP_RECOVERY_OLDER_BACKUP` và cảnh báo trong phần sao lưu. Nếu không còn bản nào đọc được, Meyu giữ trạng thái chưa sẵn sàng. Dùng cửa sổ bảo trì và bản ZIP đã xác minh để khôi phục thủ công nếu cần.

## Sao lưu khi nhận SIGTERM

- Bật `QUEST_SHUTDOWN_BACKUP_ENABLED=true` và `QUEST_DEPLOYMENT_RECOVERY=true` sau khi đã xác nhận bootstrap. Meyu dùng `RENDER_SERVICE_ID`, commit hiện tại và lineage trên Drive để xác định bản backup hợp lệ. Ghi log `SHUTDOWN_BACKUP_SUCCESS` chỉ sau khi Drive xác minh ZIP. Instance nguồn có handoff sẽ ghi `SHUTDOWN_BACKUP_SKIPPED`.
- Mặc định `QUEST_SHUTDOWN_BACKUP_TIMEOUT_SECONDS=20` và `QUEST_SHUTDOWN_PHASE_TIMEOUT=25s`. Giữ mặc định cho đến khi đã kiểm tra thời gian Render cấp cho service. Với service hỗ trợ delay dài hơn, có thể đặt `maxShutdownDelaySeconds: 300` trong Blueprint hoặc dùng Render Update Service API, sau đó thử deadline ứng dụng `240` và timeout pha `245s`. Delay khi deploy không bảo đảm đủ thời gian khi Free spin down hoặc khi instance bị buộc dừng. [Render shutdown delay](https://render.com/docs/deploys#setting-a-shutdown-delay)
- Shutdown backup giữ tối đa hai bản sau lần recovery thành công tiếp theo. Việc dọn dẹp không nằm trong deadline shutdown. Meyu giữ tối đa hai bản pre-deploy theo chính sách riêng.
- Để kiểm tra local an toàn, chạy `cd backend` và `./mvnw -Dtest=CloudBackupTest,DataBackupTest,RoomControllerTest test` (Windows dùng `mvnw.cmd`). Mock Drive và thư mục tạm kiểm tra thứ tự đóng Spring, khóa ghi, deadline và recovery. Để kiểm tra SIGTERM thực tế, dùng service hoặc container Linux cô lập với OAuth thử nghiệm, dữ liệu mẫu và bản ZIP dự phòng. Gửi SIGTERM đến Java/PID 1, đợi log xác minh, rồi khởi động cùng commit trên thư mục dữ liệu trống. Không dùng token production hoặc SIGKILL để kiểm tra graceful shutdown.

## Giới hạn

| Biến | Mặc định |
| --- | --- |
| `QUEST_HEAP_PERCENT` | 45 (phần trăm RAM dành cho Java heap) |
| `QUEST_BACKUP_MAX_ARCHIVE_BYTES` | 536870912 (512 MiB). Có thể thử 1073741824 (1 GiB) sau khi đo trên môi trường tương đương. |
| `QUEST_BACKUP_MAX_UNCOMPRESSED_BYTES` | 2147483648 (2 GiB) |
| `QUEST_BACKUP_MAX_ENTRIES` | 30000 |
| `QUEST_BACKUP_TIMEOUT` | 8m cho thao tác archive/cài dữ liệu |
| `QUEST_BACKUP_TRANSFER_TIMEOUT` | 20m cho upload Drive. Startup download còn chịu giới hạn thời gian thao tác archive. |

Render yêu cầu instance mới vượt health checks trong vòng 15 phút. Dung lượng 1 GiB chưa được xác nhận trên Render Free. Storage Free là tạm thời và có thể mất khi Render khởi động lại hoặc spin down. Bản sao lưu triển khai chỉ chứa dữ liệu tại thời điểm đóng băng trước deploy. [Health Checks](https://render.com/docs/health-checks) · [Deploy for Free](https://render.com/docs/free) · [Save only](https://render.com/docs/configure-environment-variables)
