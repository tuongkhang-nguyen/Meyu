# MeYu — MT1.0: PostgreSQL & Storage Design v1

Thiết kế logic đề xuất, không phải Flyway migration đã chạy. Giữ contract `Curriculum.Book/Row`, `Lesson.Draft/Card/Picture`, GameDeck và RoomView hiện tại. Ưu tiên tương thích hơn tối ưu sớm.

## 1. Quy ước và mô hình dữ liệu

- UUID sinh phía backend cho định danh ổn định; timestamptz UTC; bigint cho revision. Giữ legacy UUID nếu hợp lệ/không xung đột, nếu remap phải cập nhật mọi tham chiếu và manifest. Không dùng mã giáo trình, tên lớp hoặc mã đăng nhập làm khóa sở hữu.
- Tất cả bảng thuộc giáo viên có `teacher_id NOT NULL`; FK cha-con gồm teacher_id và id. Unique (teacher_id,id) ở cha để FK composite tham chiếu. Các quan hệ trong giáo trình thêm curriculum_id để ngăn liên kết khác giáo trình ngay cả cùng owner. Không query `findById(id)` một mình trên private data. Dùng scoped index và pagination.
- Giáo trình có code duy nhất không phân biệt hoa thường trong tenant (giống file path legacy). Mã các dòng trong từng sheet phân biệt hoa thường theo `Curriculum.normalize`, có thứ tự; alias ảnh unique case-insensitive nhưng giữ cách resolve exact hiện tại. Không đổi mã Excel/import.
- Mô hình hybrid: quan hệ/ID/quyền sở hữu chuẩn hóa; `fields jsonb` giữ Map<String,String> linh hoạt của từng sheet. Không lưu một bản Book JSON song song làm source-of-truth thứ hai. Cột quan hệ là nguồn sự thật; adapter tạo lại trường code tương ứng khi xuất DTO/Excel. Validate khi ghi để không có trường JSON tham chiếu mâu thuẫn FK. JSONB lưu dữ liệu học liệu, không chứa file ảnh/base64 hoặc secrets. Giữ full row order và thứ tự links, normalize theo nghiệp vụ cũ.

## 2. Danh tính và quyền

| Bảng | Trường chính | Ràng buộc |
|---|---|---|
| teachers | id, display_name, avatar_key (optional), status, credential_version, created_at, updated_at | status ACTIVE/LOCKED/ARCHIVED |
| teacher_credentials | teacher_id, public_selector, secret_hash, changed_at | selector unique, 1 mã active/teacher |
| teacher_sessions | id, teacher_id, token_hash, credential_version, created_at, expires_at, revoked_at | unique token_hash; không lưu raw token |
| admins | id, login_selector, secret_hash, credential_version, status, created_at | namespace Admin tách riêng |
| admin_sessions | id, admin_id, token_hash, expires_at, revoked_at, credential_version | tương tự teacher sessions |
| audit_logs | id, actor_role, actor_id, target_teacher_id nullable, action, target_type/id, outcome, created_at, metadata | không lưu bí mật, nội dung trẻ em hoặc signed URL |

Mã nhập một lần dạng selector.secret (UX một ô), secret tạo ngẫu nhiên >=128 bit, lưu hash adaptive phù hợp (Argon2id hoặc BCrypt với tham số đo trên 512 MB), không log. Rate limit theo selector/IP/browser, lỗi chung; bảo vệ bootstrap Admin bằng env secret hoặc lệnh offline có xác nhận; không tạo Admin mặc định. Cookie random opaque token, hash lookup DB, hoặc session registry tương đương với kiểm tra status/version; chốt implementation ở MT1.1. Có thể cache principal ngắn hạn cho HTTP nhưng lock/reset phải invalidate ngay và đóng WebSocket. Không query DB cho mỗi frame. Đăng xuất/revoke/expiry không để lại quyền socket hay import. Có thể cho guest đăng nhập lại qua room rejoin token riêng; không nhận teacherId từ client làm principal.

## 3. Học liệu

| Bảng | Trường chính ngoài teacher_id/id | Khóa và quan hệ |
|---|---|---|
| curricula | code, title, revision, updated_at, fields jsonb, cover_image_id nullable | unique tenant/lower(code); fields giữ edition/level/description/pdf_sha256/image_key; ảnh FK cùng owner |
| curriculum_units | curriculum_id, code, position, fields jsonb, image_id nullable | unique book/code; composite FK book, image |
| curriculum_lessons | curriculum_id, unit_id, code, position, fields jsonb | unique book/code; FK unit cùng book/tenant |
| curriculum_content | curriculum_id, kind, code, position, fields jsonb, image_id nullable, grammar_id nullable | kind VOCABULARY/GRAMMAR/PHONICS/SENTENCE; unique book/kind/code; grammar_id chỉ dành sentence và trỏ đúng GRAMMAR cùng book/tenant |
| curriculum_content_lessons | curriculum_id, content_id, curriculum_lesson_id, position | PK tenant/content/lesson, unique position/content; FK hai đầu cùng book/tenant |
| lessons | name, note, revision, updated_at | giáo án tự tạo khác curriculum_lessons |
| lesson_cards | lesson_id, position, word, meaning, read_prompt, picture_kind, picture_value, image_id nullable | FK lesson và ảnh cùng tenant, unique position/lesson; EMOJI/ANIMAL/PLACEHOLDER không có image_id; UPLOAD phải trỏ ảnh hợp lệ |

`curriculum_content` gộp 4 sheet tương đồng, không đánh mất trường nào; `grammar_id` có thể enforce bằng FK tới `(teacher_id,curriculum_id,id,kind)` với discriminator cố định GRAMMAR hoặc constraint tương đương. Nội dung có thể gắn nhiều bài học qua `Row.lessons()`, không chỉ 1 lesson_id. Nếu một record không có links, giữ và cảnh báo theo validation nghiệp vụ thay vì tự gán. Trong DTO, `lesson_code` dựng từ bảng links; `unit_code` và `grammar_code` dựng từ FK. Bảo toàn 7 sheet Curriculum, Units, Lessons, Vocabulary, Grammar, Phonics, Sentences, row order, code, read_prompt, accepted_answers, PDF fingerprint và crop tọa độ string chính xác. Metadata crop không chuyển sang ảnh đã render sẵn. Không chỉnh dữ liệu 3 giáo án rỗng chỉ để vượt validation; nếu cần, đánh dấu legacy draft và cấm start room khi không đủ cards.

## 4. Hình ảnh và Supabase Storage

| Bảng | Trường chính | Ràng buộc |
|---|---|---|
| image_assets | teacher_id, id, object_key, sha256, bytes, mime_type, width, height, status, created_at | unique object_key; unique tenant/hash đối với dedup đã xác minh; status STAGED/READY/FAILED/DELETING |
| image_aliases | teacher_id, id, key, name, tags, image_id, original_image_id nullable | unique tenant/lower(key); FK ảnh và original cùng owner; giữ từng alias và nguyên ảnh IMG1.4 |
| storage_operations | teacher_id, id, idempotency_key, object_key, asset_id, state, attempts, created_at, next_retry_at | unique tenant/idempotency_key; chỉ cleanup staged/orphan do operation sở hữu |
| system_logo_assets | id, object_key, sha256, bytes, width, height | namespace global, admin-only |
| system_settings | singleton id, appearance jsonb, logo_id, revision, storage_generation, updated_at | 1 row, admin update; không chứa tài liệu riêng |

Bucket `meyu-private` private, object key `teachers/<teacher UUID>/images/<image UUID>.png` (immutable, không dùng tên file từ user); logo `system/logos/<uuid>.png` namespace riêng hoặc bucket riêng. Không expose list/public bucket. Dedup trong tenant theo full SHA-256, không dùng UUID hash toàn hệ thống hiện có làm quyền truy cập. Giữ legacy ID trong tenant nếu khả thi; same content giữa A/B có asset/object riêng. Kiểm tra cả alias và FK khi đổi ảnh. Metadata dùng DB, không tải từng PNG để quét IMG1.3; định kỳ/manual recheck file existence, lỗi decode vẫn phân biệt với kích thước. 

Luồng upload/PDF: reserve quota và stage operation bền vững -> upload object private -> verify checksum/size -> transaction tạo/mark READY, alias/ref, increment revision -> commit. Không giữ DB transaction hoặc connection khi render PDF hoặc gọi storage. Nếu thất bại: không công bố tham chiếu chưa READY, retry có idempotency hoặc cleanup có kiểm soát. Nếu commit không rõ kết quả, reconcile từ DB trước khi xóa object. Ảnh cũ giữ nguyên như IMG1.4; cleanup chỉ xóa ảnh không tham chiếu sau policy/confirmation và audit, không xóa object đang dùng bởi game snapshot. Quota tính cả bản gốc, ảnh cũ, staged và logo global. Asset mới immutable để cache không lẫn version.

Teacher route kiểm ownership; guest route kiểm room membership, game/round/reveal và asset whitelist. Không cấp URL ảnh của đáp án trước reveal nếu game không cho phép. Bước đầu giữ endpoint hiện tại, cấp signed URL ngắn hạn sau authorization (redirect hoặc delivery adapter phù hợp); không ghi log token hoặc URL. Signed URL là bearer, có thể dùng lại tới hết TTL, không cam kết thu hồi tức thì. Dùng TTL ngắn (đề xuất 60–120s), cache private/đúng context; khi cần kiểm quyền tuyệt đối từng lượt (đáp án nhạy theo round) chọn proxy/stream có giới hạn, không public cache. Kiểm tra CSP, image fallback, room lifecycle, cross-tenant và revoke. Không đưa key storage service vào client. Bản backup chỉ lưu object key, checksum và dữ liệu, không lưu signed URL hết hạn.

Derived object image cache: tenant/hash/algorithm version, eviction giới hạn byte; file tạm mất được. Tạo lại có giới hạn, không dùng cache file của tenant khác. Không thay ảnh nguồn bằng derived.

## 5. Lớp, phòng và lịch sử

| Bảng | Trường chính ngoài teacher_id/id | Ràng buộc |
|---|---|---|
| classrooms | name, note, default_curriculum_id nullable, archived_at | FK curriculum cùng owner; khi xóa curriculum set null có kiểm soát |
| students | display_name, avatar, notes (optional), archived_at | hồ sơ do teacher quản lý, không credential, không email/phone/DOB bắt buộc |
| classroom_members | classroom_id, student_id, joined_at, archived_at | unique classroom/student, FK cùng tenant |
| teaching_sessions | classroom_id nullable, room_code, started_at, ended_at, status, content_snapshot jsonb | durable lifecycle, room_code không phải PK |
| room_players | teaching_session_id, guest_seat_id, student_id nullable, display_name_snapshot, avatar_snapshot, joined_at | unique session/seat, FK cùng owner; student mapping do teacher xác nhận |
| game_results | teaching_session_id, game_id, mode, started_at, completed_at, content_snapshot, summary | unique session/game_id; idempotent upsert, snapshot không phụ thuộc curriculum đang tồn tại |
| student_game_results | game_result_id, room_player_id, correct_count, incorrect_count, stars, summary | unique game/player; FK cùng teacher + session |
| student_answers (sau MT1.9 nếu cần) | game_result_id, room_player_id, round_id, attempt_id, outcome, answered_at | unique event key, retention/quota; không bắt buộc lưu toàn bộ raw events v1 |

Room runtime giữ nguyên RAM, thêm owner_teacher_id, teaching_session_id, controller session lease, stable guest seats. Không cần bảng `rooms` chứa mọi tick; `teaching_sessions` là bản ghi phòng durable, không khôi phục game từ nó. Mã phòng unique trong phòng active (tạo atomic như hiện tại). Khi teacher reconnect cùng danh tính, explicit takeover/lease, không cho hai tab ghi lẫn. Sau khóa/reset/logout/expiry, đóng socket bị revoke; quản lý lifecycle rõ: đóng/gián đoạn phòng hoặc cho teacher hợp lệ reconnect theo policy đã kiểm thử. Học sinh guest dùng token rejoin đã kiểm soát theo seat/room. Không tự liên kết theo tên. Không expose lịch sử/hồ sơ qua guest API.

Persist start session, game finish, room close. Không ghi DB cho pointer, telemetry, countdown hay từng lựa chọn. Snapshot game config/nội dung/điểm khi finish, ghi batch transaction idempotent. Không giữ room lock trong lúc network I/O; copy snapshot dưới lock rồi flush với bounded queue. Nếu lưu lỗi, hiện trạng thái chưa lưu, retry có giới hạn, không báo success giả; mất dữ liệu chưa flush khi restart là giới hạn cần chấp nhận/giảm thiểu. Startup mark session còn active cũ INTERRUPTED (không giả lập hoàn tất), không xóa lịch sử. Retention chi tiết do Admin cấu hình và thông báo, dữ liệu trẻ em tối thiểu; archive/xóa học sinh và lớp không cascade xóa lịch sử ngoài ý muốn, hỗ trợ ẩn danh khi cần.

## 6. ERD logic

```mermaid
erDiagram
 TEACHERS ||--|| TEACHER_CREDENTIALS : has
 TEACHERS ||--o{ TEACHER_SESSIONS : owns
 TEACHERS ||--o{ CURRICULA : owns
 CURRICULA ||--o{ CURRICULUM_UNITS : includes
 CURRICULUM_UNITS ||--o{ CURRICULUM_LESSONS : includes
 CURRICULA ||--o{ CURRICULUM_CONTENT : contains
 CURRICULUM_CONTENT ||--o{ CURRICULUM_CONTENT_LESSONS : maps
 CURRICULUM_LESSONS ||--o{ CURRICULUM_CONTENT_LESSONS : uses
 TEACHERS ||--o{ LESSONS : owns
 LESSONS ||--o{ LESSON_CARDS : contains
 TEACHERS ||--o{ IMAGE_ASSETS : owns
 IMAGE_ASSETS ||--o{ IMAGE_ALIASES : referenced
 TEACHERS ||--o{ CLASSROOMS : owns
 TEACHERS ||--o{ STUDENTS : owns
 CLASSROOMS ||--o{ CLASSROOM_MEMBERS : includes
 STUDENTS ||--o{ CLASSROOM_MEMBERS : belongs
 TEACHERS ||--o{ TEACHING_SESSIONS : owns
 CLASSROOMS o|--o{ TEACHING_SESSIONS : hosts
 TEACHING_SESSIONS ||--o{ ROOM_PLAYERS : includes
 STUDENTS o|--o{ ROOM_PLAYERS : linked
 TEACHING_SESSIONS ||--o{ GAME_RESULTS : records
 GAME_RESULTS ||--o{ STUDENT_GAME_RESULTS : includes
 ROOM_PLAYERS ||--o{ STUDENT_GAME_RESULTS : earns
```

## 7. Constraints, transactions, indexes

Ví dụ minh họa FK (không phải script thực thi): `FOREIGN KEY (teacher_id, curriculum_id, unit_id) REFERENCES curriculum_units (teacher_id, curriculum_id, id)`. Cần unique target chính xác cho tất cả FK composite; ảnh cũng tương tự `(teacher_id,image_id)`; membership liên kết content/lesson cùng book. Index owner + updated_at/code/status cho list, parent+position cho children, teacher+class+started_at cho history, expiry sessions, pending storage_ops. Không index tất cả JSONB nếu chưa đo truy vấn. Chặn cross-tenant insert ở DB ngay cả khi application bug. `UPDATE ... WHERE teacher_id=? AND id=? AND revision=?`, khi không update: scoped not found hoặc 409; preserve revision cũ khi no-op. Bulk save book/lesson một transaction ngắn, không `delete-all` làm rơi history hoặc liên kết. Không để ORM lazy load N+1; projection/pagination cho summary, load graph một lần khi cần.

Dùng Flyway qua schema owner riêng và DB role runtime không quyền DDL. Supabase shared session pooler IPv4 port 5432 nếu phù hợp kết nối Render, TLS verify-full với CA được nhà cung cấp hướng dẫn. Hikari max 5; timeout hữu hạn; không chạy migrations lặp bất thường. Dùng env config cho URL, username, password, storage endpoint/key. Cấm commit `.env` thật. Local test PostgreSQL thực hoặc container; không dùng H2 làm bằng chứng cho constraint PostgreSQL. Không đưa DDL thiết kế này vào `db/migration` cho tới MT1.2.
