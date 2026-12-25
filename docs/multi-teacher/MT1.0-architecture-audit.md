# MeYu — MT1.0: Architecture Audit

**Ngày:** 13/12/2026 · **Trạng thái:** thiết kế v1, chưa triển khai runtime.

## 1. Phạm vi và bản nền

Đã đọc bản `Little English Quest(10).zip` và áp dụng theo thứ tự `MeYu-UX2.12-patch.zip`, `MeYu-IMG1.1-patch.zip`, `MeYu-IMG1.2-patch.zip`, `MeYu-IMG1.3-patch.zip`, `MeYu-IMG1.4-patch.zip`. Kiểm tra byte của 44/44 file overlay duy nhất theo phiên bản cuối cùng. Không có bản source sau các sửa đổi riêng bằng Codex hoặc bản backup từ Render để đối chiếu. Không chạy ứng dụng, không kết nối Supabase, không đọc/ghi dữ liệu production. Không sửa frontend/backend hoặc cấu hình deploy.

Quyết định sản phẩm đã được chủ dự án xác nhận: Admin cấp mã riêng, giáo trình hoàn toàn riêng, lớp cố định + phòng tạm thời, học sinh không có tài khoản, giao diện chung, invite-only, PostgreSQL, Render Free + Supabase Free. Kho ảnh riêng, hồ sơ học sinh tối giản, schema chi tiết và các ngưỡng tài nguyên bên dưới là đề xuất kỹ thuật để thực hiện các quyết định này.

## 2. Inventory từ bản ZIP

| Loại | Số lượng | Ghi chú |
|---|---:|---|
| Giáo trình | 2 | `data/curricula/book-ff1-2e.json`, `book-ff4-2e.json`, revision 2 và 5 |
| Unit | 32 | 16 mỗi giáo trình |
| Bài trong giáo trình | 188 | Không phải giáo án tự tạo |
| Vocabulary | 337 | 315 có image_key, crop đủ 4 trường và pdf_source_sha256 |
| Grammar / Phonics / Sentences | 71 / 174 / 153 | Phải bảo toàn đầy đủ khi migration |
| Giáo án tự tạo | 11 | 59 cards, 3 bản ghi rỗng; không tự ý xóa |
| Ảnh PNG | 715 | 35.645.287 bytes, ~35,65 MB thập phân |
| Index kho ảnh | 537 mục | 175 mục có originalId, không trùng key không phân biệt hoa thường |
| File được tham chiếu hoặc có trong index | 712 ảnh | 0 tham chiếu không phân giải được khi kiểm tra key chính xác/UUID và tồn tại file |
| Ảnh chưa thấy tham chiếu trong nội dung/index | 3 | Giữ lại, không kết luận có thể xóa |
| Website logo | 1.373.695 bytes | Dữ liệu nhận diện toàn hệ thống |
| Derived cache | 10 file .fallback rỗng | Tái tạo được, không cần migration |
| JSON | 401.130 bytes | Tổng các file JSON trong data/; không phải kích thước PostgreSQL sau migration |

Kiểm tra tồn tại file không đồng nghĩa kiểm chứng decode toàn bộ pixel. Số liệu trên là snapshot source, không đại diện cho dữ liệu giảng dạy mới nhất. Dùng backup hợp lệ tại thời điểm cutover làm nguồn thật.

## 3. Các phát hiện và thay đổi bắt buộc

Đường dẫn backend dưới `backend/src/main/java/com/littleenglishquest/`, frontend dưới `frontend/src/`.

| Ưu tiên | Bằng chứng trong source | Hành động |
|---|---|---|
| P0 | `TeacherSessions`: role TEACHER/CHILD, một accessCode cấu hình, requireTeacher trả browser session ID. Có rate limit, đổi session ID khi đăng nhập. | Principal ổn định teacher UUID + credential version + session; Admin riêng; giữ rate limit và OriginPolicy. Không dùng mã chung làm fallback production. |
| P0 | `CurriculumStore`: `book-<code lowercase>.json`, revision; asset index chung; `LessonStore` đọc toàn bộ lesson JSON và ghi atomic move. | Store nhận TeacherId rõ ràng; transaction, optimistic locking, scoped lookup; giữ DTO/revision. |
| P0 | `LessonImages` lưu PNG theo UUID; `storePdfImage` lấy UUID từ SHA-256 nội dung; `ImageReferences` giải alias hoặc UUID và kiểm tra file tồn tại. | Cách ly metadata + object theo tenant; dedup theo tenant, không chia sẻ object giữa giáo viên. Giữ originalId và alias. |
| P0 | `LessonController` image GET, metadata, derived image; `RoomController` có route ảnh phòng và kiểm tra round image/derived. | Kiểm tra owner trước mọi thao tác đọc; học sinh chỉ nhận ảnh được phép theo room/round; không phát URL cả deck trước reveal. |
| P0 | `RoomService`: ConcurrentHashMap phòng, room.teacher = browser session; giới hạn hiện tại 8 phòng/session giáo viên, 512 phòng retained, 6 người (hoặc 1). | Tách owner_teacher_id khỏi controller session; giữ kiểm tra seat/game/round; quota theo tài khoản + toàn server. |
| P0 | `RoomSockets`: handshake kiểm Origin, có browser session; đăng ký socket và gọi snapshot; các lệnh kiểm tra room session. | Ràng buộc principal + room membership/owner, loại socket đã revoke; khách chưa join chỉ nhận trạng thái tối thiểu hợp lệ, không nhận dữ liệu riêng. Không kết luận lỗ hổng hiện tại chỉ từ handshake. |
| P0 | `CurriculumPdfImports`: session owner là session ID, activeJob, Semaphore(1), TTL 30 phút, tối đa 4 session, 32 MiB ảnh/session, crop/recovery giữ revision. | Owner tenant + session + curriculum UUID + generation; toàn bộ analyze/progress/candidate/cover/page/crop/background/commit/cancel scoped. Giới hạn thêm bộ nhớ tổng và các thao tác nặng khác. |
| P0 | `DataBackupController`, `CloudBackupController`, `WebsiteSettingsController`: requireTeacher cho quản trị; `DataBackupArchive`, `DataBackupService`, `DeploymentBackup`, `ShutdownBackupLifecycle` dùng filesystem/Google Drive. | Admin-only; không mang nguyên restore/shutdown/deploy file cũ sang DB runtime. Tách tool legacy import offline; backup DB + object manifest; kiểm thử restore. |
| P0 | `DataMaintenance`: lock trong process, X-Storage-Generation, file deployment barrier/restore journal, generation UUID trong RAM. | Giữ hợp đồng conflict với frontend, generation bền vững (global + tenant nếu cần), maintenance flag, revision DB; không dùng file barrier làm nguồn sự thật. |
| P1 | `WebsiteSettingsStore` cache JSON và logo; public appearance/logo route. | Một system_settings toàn hệ thống, Admin ghi; chỉ logo đang chọn là public. Tách thiết lập vận hành riêng khỏi giao diện. |
| P1 | `ObjectImageCache`, `LessonImages` xử lý dẫn xuất dựa Path/FileTime. | Adapter bounded temp cache theo tenant/asset hash/version; có thể tái tạo. Không lưu bền cache. |
| P1 | `website-preferences.js`, `lesson.js`, `teaching.jsx`, `main.jsx`, `vocabulary.jsx`, `unit-collection.jsx` dùng localStorage/sessionStorage. | Namespace teacherId hoặc dọn state/cached request khi logout; không lưu credential; âm lượng/reduced motion thiết bị vẫn là preference local. |
| P1 | Dockerfile build React vào Spring Boot jar, Java 21; `render.yaml` Singapore/free/1 instance, startup script cảnh báo ephemeral `/var/data`. | Giữ deploy monolith; không cần frontend service riêng. Không dùng /var/data làm dữ liệu bền vững. |

Các route cần audit thực thi: `/api/teacher-session`, `/api/teacher-settings`, `/api/curricula/**`, `/api/lessons/**`, `/api/rooms/**`, `/api/scene-templates/find-preview`, `/api/website-settings/manage/**`, `/api/admin/backup/**`, `/api/admin/deployment/**`, `/ws/**`. Tập trung mọi path lấy nội dung giáo viên, gồm room create/change/review, suggestion, classify, preview, import và image metadata. Rà soát lại toàn bộ handler mới trước public rollout.

## 4. Kiến trúc đích

```mermaid
flowchart TD
 A[Admin] --> W[React - same origin]
 T[Giáo viên] --> W
 S[Học sinh guest] --> W
 W -->|REST / WebSocket| B[Spring Boot trên Render Free]
 B --> P[Principal + owner authorization]
 P --> C[Curriculum / Lesson / Class services]
 P --> G[Room engine RAM]
 P --> I[Image authorization / processing]
 C --> D[(Supabase PostgreSQL)]
 G -->|Kết quả và lifecycle| D
 I --> D
 I --> O[Supabase Storage private]
 I --> K[Temp cache có giới hạn]
 W -.->|URL ảnh có thời hạn sau khi kiểm quyền| O
```

Spring Boot vẫn là backend duy nhất, không dùng Supabase Auth hay Realtime thay cho code hiện tại. JDBC/HikariCP + Spring Data JPA + Flyway. Giữ HTTP cùng origin và session cookie HttpOnly/Secure/SameSite, chống CSRF và kiểm Origin. Runtime DB role ít quyền, migration role riêng; schema `meyu` không expose qua Data API, tắt Data API nếu không dùng; không cấp quyền anon/authenticated. Không dùng postgres/service-role key trong React. Kiểm tra owner ở service/repository + composite FK; RLS có thể bổ sung phòng thủ theo tenant transaction sau khi kiểm thử pool, không dựa vào auth.uid() vì auth tự quản. Không mở nhiều tenant chỉ với UI filter.

## 5. Free-tier guardrails

Render: 512 MB RAM, 0,1 CPU; spin down khi 15 phút không có inbound, local filesystem mất khi restart/redeploy/spin down; 750 instance-hours/workspace/tháng, có thể đình chỉ nếu lưu lượng chủ động ra ngoài quá cao. Supabase Free: 500 MB database/project, 1 GB storage theo quota, 5 GB uncached + 5 GB cached egress; có thể pause khi ít hoạt động 7 ngày. Free không đảm bảo SLA hay backup tự động cho dự án này. Kiểm tra dashboard trước migration; các mức này có thể thay đổi.

Cấu hình thử nghiệm (chưa load test): 5 tài khoản teacher, 3 phòng active toàn server, 1 phòng/teacher mặc định, 5 học sinh/phòng (giữ 1:1), pool max 5/min idle 0–1, Xmx256m khởi điểm đo lại RSS, 150 MB kho ảnh/teacher, soft alert 80%, hard app-wide budget thấp hơn quota (đề xuất 800 MB ảnh kể cả logo/staging), 1 job PDF/image nặng đồng thời, giới hạn tổng session PDF 1–2 trước khi đo RAM. Các giới hạn đề xuất không làm mất phòng đang hoạt động khi giảm. Không ghi DB mỗi frame/đáp án; lưu khi game kết thúc và phòng đóng, với idempotency; xem thiết kế lịch sử.

Ví dụ 5 giáo viên x 4 buổi/ngày x 22 ngày x 2 học sinh x 40 lượt tải ảnh x 150 KB ≈ 5,28 GB/tháng chưa cache. Egress có thể chạm hạn mức trước storage; đo thực tế, dùng cache hợp lý, tránh proxy toàn bộ ảnh qua Render. Không tự động nâng gói trả phí. Khi storage/DB không khả dụng, báo rõ, không ghi thành công giả hoặc tự động rơi về local data. Không lách spin-down; cold start và pause là giới hạn chấp nhận được cho pilot invite-only.

Tài liệu đối chiếu 13/12/2026:
- https://render.com/docs/free
- https://render.com/docs/compute-plans
- https://supabase.com/pricing
- https://supabase.com/docs/guides/database/connecting-to-postgres
- https://supabase.com/docs/guides/storage/serving/bandwidth
- https://supabase.com/docs/guides/platform/free-project-pausing

## 6. Definition of Done MT1.0

Hoàn thành inventory + audit + thiết kế schema logic + migration/cutover plan. Chưa phê duyệt schema vật lý qua DB test, chưa đo tải hoặc chạy ứng dụng. Bản này chỉ là tài liệu để bắt đầu MT1.2; không được dùng để khẳng định multi-tenant đã an toàn.
