# MeYu — MT1.0: Migration & Acceptance Plan

## 1. Chiến lược

Tách branch `feature/multi-teacher` khi thực sự phát triển; branch này chưa được tạo trong phase tài liệu. Giữ bản MeYu đang dạy không thay đổi. Chỉ migration từ backup mới nhất, không tự động seed dữ liệu ZIP cũ vào production. Mỗi phase chỉ sửa file cần thiết và test focused; không cấp mã teacher thứ hai khi chưa hoàn thành isolation.

### Bước A — chuẩn bị

1. Tạo local PostgreSQL/test database riêng; nếu dùng Supabase test project phải trong quota và không ảnh hưởng project đang dùng. Tạo bucket private và runtime/migration credentials riêng ở MT1.2, không thực hiện trong MT1.0.
2. Chốt config profiles (legacy local, postgres dev/test, postgres prod); legacy chỉ dùng công cụ import/rollback, không phải fallback tự động khi DB lỗi. Không chạy song song ghi hai store production.
3. Lấy backup MeYu production bằng cơ chế backup cũ đã có; giữ bản ZIP/manifest/hash ở nơi độc lập, xác minh khả năng restore trên bản sao. Snapshot phải nhất quán; dừng ghi/đóng phòng trước cutover. Không dựa vào shutdown hook để đảm bảo backup.
4. Inventory và dry-run: kiểm tra filenames/codes, revision, mọi sheet và row links, alias/image UUID/originalId, logo, size/hash ảnh, legacy lesson 0 cards, duplicate và missing refs. So sánh bằng chính validator hiện tại + validator migration; không tự sửa nội dung. Mọi lỗi phải có báo cáo.

### Bước B — schema và data import

1. Flyway tạo schema nền + migration ledger, teacher đích (giáo viên đầu tiên), system settings. Identity schema bootstrap tối thiểu thuộc MT1.2, full auth thuộc MT1.1. Admin bootstrap riêng, khóa signup. Không deploy publicly khi auth chưa xong.
2. Import PNG/ảnh gốc/logo lên private Storage theo manifest; kiểm SHA-256, bytes, dimensions, object existence; giữ đầy đủ 715 ảnh từ snapshot tương ứng nếu hợp lệ kể cả 3 chưa tham chiếu. Bỏ derived fallback/cache, PDF tạm và session cũ. Không lưu tài liệu gốc vào storage nếu không cần.
3. Import image metadata + aliases; curricula → units → curriculum_lessons → content → links/grammar refs → standalone lessons/cards; global settings/logo. Giữ updated_at (mtime với giáo trình nếu không có timestamp), revision, thứ tự, PDF fingerprint, tất cả trường Excel; legacy IDs map 1:1. Bài rỗng giữ dưới dạng draft hoặc quarantine có báo cáo, không biến mất.
4. Ledger: `migration_runs(id, source_sha256, target_teacher_id, status, counts_jsonb, started_at, completed_at)`, mapping legacy IDs nếu cần, unique nguồn/tenant. Resume an toàn, cùng source chạy hai lần không duplicate, không overwrite dữ liệu chỉnh sửa mới; object đã upload chưa commit phải tracked. Không gói network upload vào transaction DB. Khi fail, giữ source; cleanup có manifest, không xóa dữ liệu ngoài run.
5. Reconcile: counts theo sheet, normalized DTO compare semantic + order, reference check, sha256/size của tất cả asset, kiểm original/processed, revision, settings. Không so raw JSON string (key order có thể khác); report các ngoại lệ cần chủ dự án xác nhận. Kiểm tra export Excel round-trip và import recovery IMG1.4.

### Bước C — chuyển đổi ứng dụng và cutover

1. Thay repository/adapter theo tenant; giữ REST DTO và gameplay. Lưu ảnh qua interface provider. Không expose credentials cho browser. Migration chạy ở công cụ local/controlled release; không chạy job import toàn bộ mỗi lần Render cold start.
2. MT1.1/1.3: auth teacher/admin đầy đủ, quyền sở hữu tất cả REST/WS/import/asset/admin routes, cache; legacy env access code không còn bypass. Tạm thời chỉ mở môi trường test hoặc giáo viên đầu tiên khi đủ gate.
3. Test với 2 teacher có cùng curriculum_code, cùng asset alias, cùng image bytes, 2 phòng, cùng browser logout/login, token revoke/reset, dự liệu student guest và room images trước/sau reveal; kiểm cả ID tự sửa trong request và lỗi cross-owner FK. Admin không có endpoint đọc/sửa private lesson mặc định.
4. Cutover maintenance: đóng tất cả phòng, snapshot cuối, migrate + verify, chuyển config sang Supabase, deploy commit đã nghiệm thu, smoke test. Readiness phản ánh DB/Storage config; nếu DB không available trả lỗi rõ, không ghi local. Không tự dùng legacy backup deployment để overwrite DB.
5. Rollback trước khi mở ghi: giữ app cũ, snapshot cũ, có thể khôi phục legacy an toàn. Sau khi đã có ghi mới vào DB, rollback code phải tương thích schema; nếu quay về file cần export/restore hợp lệ toàn bộ thay đổi mới, không dùng snapshot cũ làm mất dữ liệu. Giữ app/schema backward-compatible khi triển khai thêm Flyway; không tự hạ schema hoặc chạy down migration phá hủy dữ liệu.

## 2. Thứ tự phase (điều chỉnh kỹ thuật, giữ mã roadmap)

| Thứ tự | Phase | Deliverable/gate |
|---|---|---|
| 0 | MT1.0 | Audit + thiết kế schema + kế hoạch (bản tài liệu này) |
| 1a | MT1.2A | PostgreSQL local, Flyway, owner schema, repository contracts và private Storage adapter; migration dry-run/reconcile. Không thay deploy thật |
| 1b | MT1.2B | Adapter curriculum/lesson/image/settings, transaction/revision, legacy compatibility tests; backup export/restore prototype |
| 2 | MT1.1 | Teacher/Admin auth, credential/session/revoke, rate limit, no shared secret bypass |
| 3 | MT1.3 | Full API/WebSocket/Storage isolation và security tests. Không release multi-user trước gate |
| 4 | MT1.4 | Admin Dashboard, global settings, quota overview, backup authorization |
| 5 | MT1.5 | Teacher Workspace + identity-safe state, không redesign games |
| 6 | MT1.6 | Personal curriculum/lesson/image functional regression including Excel/PDF/IMG1 |
| 7a | MT1.8A | Multi-Teacher room isolation/owner/quota, phòng quick play không cần lớp |
| 8 | MT1.7 | Lớp cố định, hồ sơ học sinh không account, linking guest seat |
| 7b | MT1.8B | Room from class + lifecycle/result persistence, tích hợp class |
| 9 | MT1.9 | History, kết quả/snapshot, retention/export |
| 10 | MT1.10 | Free-tier limits, backup/restore, cold start, quota checks |
| 11 | MT1.11 | Security/load/regression, quyết định rollout |

Việc tách MT1.2 và MT1.8 tránh phụ thuộc vòng: identity table tồn tại trước auth, room core trước class nhưng room-class integration sau class. 136 requirements nghiệp vụ + 15 INF đã đề xuất vẫn giữ; danh sách này chỉ phân chia triển khai, không claim đã hoàn thành requirements runtime.

## 3. Gate theo rủi ro

| Gate | Kiểm thử bắt buộc |
|---|---|
| Schema | PostgreSQL thật: migrate fresh/rerun, composite FK chặn owner/book khác, unique code case rules, transaction rollback, stale revision, JSON DTO roundtrip |
| Data | Migration twice no duplicate; preserve all validated counts/references/asset hashes/metadata; restore thử; no hidden cleanup; phát hiện stale backup |
| Storage | Unauthorized ID/alias/metadata/derived/image request, signed URL expiry, upload+DB failure, idempotency và quota concurrency, old assets retained |
| Authentication | Code guess throttling, no plaintext in logs, lock/reset/logout/session expiry, admin separation, CSRF/Origin; socket revoke immediate |
| Realtime | 2 teacher x 2 phòng, cross-room teacher/child messages denied, pointer/game results/rejoin isolated; no answer leak; game state unchanged |
| Free tier | Render RSS/CPU/cold start, DB pool max, egress, 3 rooms x 5 players, PDF concurrency 1, bounded pending results, pause/restart behavior |
| Regression | Manual teacher workflow, curriculum Excel/PDF import/IMG1.4, Undo/Redo, game changes, all games and themes, mobile; focused critical automated tests only until final gate |

Không chạy test ở MT1.0 vì chưa có code. Khi tới các phase thực hiện, chỉ chạy test tự động trực tiếp liên quan bảo mật, dữ liệu, migration, idempotency, quyền và critical regression; các happy-path UI kiểm manual. Không claim build/test khi bị chặn.

## 4. Backup dài hạn và giới hạn

Admin-only backup. Dùng logical pg_dump (client version compatible) hoặc export schema/data đã được kiểm thử, và manifest + download objects riêng (DB backup không chứa file object Storage). Snapshot metadata/objects phải nhất quán qua maintenance hoặc versioned immutable references. Giữ backup ngoài cùng Supabase project (local/đích backup hiện hữu nếu đã cấu hình hợp lệ), mã hóa, quyền hạn hạn chế, retention và restore test. Không dựa vào filesystem Render, không chỉ dùng auto shutdown backup. Đề xuất backup trước mỗi migration và định kỳ do Admin chạy/trigger có kiểm soát, chưa tự động lên lịch trong MT1.0.

Không trả phí tự động; khi gần quota báo rõ, khi hết quota chỉ chặn mutation gây tăng tài nguyên chứ không khóa đọc/giảng dạy nếu còn khả năng. Thất bại lưu kết quả phải báo đúng. Giữ quyền học sinh tối thiểu, không lưu thông tin nhận dạng ngoài cần thiết. Chưa có cam kết chịu tải hay SLA Free Tier.

## 5. Acceptance MT1.0

- [x] Khôi phục bản nền + overlay và kiểm tra byte 44 file cuối.
- [x] Kiểm tra mô hình lưu trữ, auth, room, ảnh, import, backup, settings và các điểm frontend state.
- [x] Thống kê file và xác minh tồn tại toàn bộ tham chiếu ảnh hiện có.
- [x] Thiết kế relational schema + private object storage + auth/tenant model.
- [x] Kế hoạch migration, rollback, phase gates và giới hạn Free Tier.
- [ ] DDL Flyway, test PostgreSQL và dry-run thực tế (MT1.2).
- [ ] Kiểm thử auth/tenant/isolation và load (phase sau).
- [ ] Xác minh backup mới nhất của môi trường thực tế trước cutover.

**Next:** MT1.2A, xây nền PostgreSQL và storage contracts trên branch riêng; chưa thay Render đang hoạt động.
