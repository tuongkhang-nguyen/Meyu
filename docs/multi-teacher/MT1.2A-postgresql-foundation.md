# MT1.2A — Nền tảng PostgreSQL và migration ngoại tuyến

MT1.2A thêm schema `meyu`, các contract lưu trữ và công cụ migration cho cơ sở dữ liệu kiểm thử. Tiến trình web tiếp tục dùng các store JSON/PNG. Các profile web `postgres-dev`, `postgres-production` và `migration` dừng ở bước cấu hình nếu được bật, vì tiến trình web chưa có PostgreSQL adapter. CLI dùng một entry point Java riêng. CLI không khởi tạo Spring context, room, Storage Generation, Google Drive, deployment recovery hay shutdown backup.

## Schema và quyền sở hữu

Flyway chạy `V1__multi_teacher_foundation.sql`. Hibernate chỉ chạy `validate` với mapping định danh teacher. Các bảng nghiệp vụ và constraint được kiểm tra trực tiếp trên PostgreSQL. Runtime legacy loại auto-configuration DataSource, Hibernate JPA, JPA repository và Flyway của Spring Boot 4.

| Phạm vi | Bảng |
| --- | --- |
| Danh tính | `teachers`, `teacher_credentials`, `teacher_sessions`, `admins`, `admin_sessions` |
| Giáo trình | `curricula`, `curriculum_units`, `curriculum_lessons`, `curriculum_content`, `curriculum_content_lessons` |
| Bài riêng | `lessons`, `lesson_cards` |
| Kho ảnh | `image_assets`, `image_aliases`, `storage_operations`, `legacy_id_mappings`, `system_logo_assets` |
| Hệ thống | `system_settings`, `audit_logs`, `migration_runs` |

Khóa ngoại ghép theo giáo viên và, với các dòng giáo trình, theo sách. FK kiểm tra đích ngữ pháp phải thuộc loại `GRAMMAR`. Mã giáo trình và alias duy nhất theo chữ thường ASCII trong từng tenant. Mã dòng phân biệt hoa thường. Alias được lưu và phân giải đúng cách viết gốc. Giáo viên do CLI tạo có trạng thái `LOCKED`, cờ `migration_only` và không có credential. Schema không cấp quyền truy cập cho `PUBLIC`, `anon` hay `authenticated`.

`MigrationRepositories.PrivateData` nhận `Owner` và bảng thuộc phạm vi học liệu/ảnh. `SystemData` chỉ nhận cấu hình toàn hệ thống và logo. `Ledger` truy vấn theo giáo viên đích. JDBC batch giữ thứ tự ghi giữa bảng cha và con. JSONB giữ các trường gốc của từng dòng Excel. ID và liên kết là cột quan hệ, gồm vị trí của từng dòng, thẻ và liên kết bài. Khi MT1.2B sửa liên kết, adapter runtime cần giữ các trường DTO/Excel nhất quán với các FK này.

## Local trên Windows

Từ thư mục gốc, dùng PostgreSQL loopback hiện có hoặc chạy môi trường riêng bằng Docker Compose. Đặt một mật khẩu chỉ dành cho máy thử trước khi chạy Compose.

```powershell
$env:MT12A_PG_PASSWORD = '<mat-khau-local>'
docker compose -f hosting/mt12a-postgres.compose.yml up -d
```

Từ `backend/`, build JAR và cấu hình CLI. [Mẫu biến môi trường](../../hosting/mt12a.env.example) chỉ chứa giá trị giữ chỗ. Khi dùng PostgreSQL cài sẵn, tạo database test tên `meyu_mt12a_dev` hoặc `meyu_mt12a_<hau-to>` và chỉnh port/user tương ứng.

```powershell
cd backend
.\mvnw.cmd '-Dmaven.test.skip=true' package
$env:MEYU_MIGRATION_ENABLED = 'true'
$env:MEYU_PG_URL = 'jdbc:postgresql://127.0.0.1:55432/meyu_mt12a_dev'
$env:MEYU_PG_USER = 'meyu_mt12a'
$env:MEYU_PG_PASSWORD = $env:MT12A_PG_PASSWORD
$env:MEYU_MIGRATION_STORAGE = 'local'
$profileDb = 'meyu_mt12a_dev'
$owner = [guid]::NewGuid().ToString()
$stage = (New-Item -ItemType Directory -Force 'target/mt12a/staging').FullName
$objectDir = Join-Path (Get-Location) 'target/mt12a/objects'
$legacySource = (Resolve-Path '../data').Path
$launcher = @('-Dloader.main=com.littleenglishquest.LegacyMigrationMain', '-cp',
  'target/little-english-quest-1.0.0.jar', 'org.springframework.boot.loader.launch.PropertiesLauncher')

java @launcher schema --confirm-db $profileDb
java @launcher inventory --source $legacySource --scratch $stage
java @launcher dry-run --source $legacySource --scratch $stage --teacher $owner --confirm-db $profileDb
```

`--source` cũng nhận đường dẫn tới ZIP MeYu. Tạo thư mục staging bên ngoài nguồn. Khi chưa có PostgreSQL, dùng `dry-run --source-only true` thay cho `--confirm-db`. Report khi đó ghi `SOURCE_VALIDATED_TARGET_UNCHECKED`. Giữ nguyên UUID giáo viên giữa các bước áp dụng và đối soát.

Với **fixture hoặc bản sao riêng cho kiểm thử**, lấy `inventory.sourceSha256` từ lần dry-run đã kiểm tra đích. Đổi đường dẫn dưới đây sang bản sao đó trước khi chạy.

```powershell
$testSource = (Resolve-Path '<ban-sao-du-lieu-thu-nghiem>').Path
$plan = java @launcher dry-run --source $testSource --scratch $stage --teacher $owner --confirm-db $profileDb | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or $plan.status -notin @('EMPTY_TARGET','RESUMABLE','COMMITTED_DATA_MATCHES')) { throw 'Dry-run chưa hợp lệ' }
java @launcher apply --source $testSource --scratch $stage --teacher $owner --confirm-db $profileDb --confirm-sha256 $plan.inventory.sourceSha256 --object-dir $objectDir
java @launcher verify --source $testSource --scratch $stage --teacher $owner --confirm-db $profileDb --object-dir $objectDir
```

Để chạy lại ứng dụng web legacy, dùng cửa sổ PowerShell riêng trong `backend/`, đặt `QUEST_LOCAL_DEVELOPMENT=true` và chạy `.\mvnw.cmd spring-boot:run`. Mở frontend theo hướng dẫn README. Legacy không cần Docker hoặc PostgreSQL.

## Báo cáo và khôi phục sau lỗi

- `inventory` và `dry-run` xác thực nguồn bằng validator archive hiện có. Với thư mục, CLI tạo staging bên ngoài nguồn rồi đọc lại checksum để phát hiện thay đổi lúc sao chép. Với ZIP, extractor hiện có kiểm tra schema, SHA-256, giới hạn và đường dẫn. Report JSON qua stdout, tóm tắt qua stderr. Inventory có số lượng theo sheet, revision, dung lượng, ảnh, alias gốc và bài rỗng. Bộ cache derived, PDF tạm và session nằm ngoài allowlist.
- `apply` kiểm tra tên DB loopback, teacher UUID và SHA-256 đã xác nhận. CLI từ chối ghi khi giáo viên đích đã có dữ liệu riêng hoặc đã đăng ký nguồn khác. CLI đặt chỗ trong `migration_runs` và `storage_operations` trước upload. Upload tuần tự, ngoài database transaction. Chỉ ghi bản ghi `READY` sau khi đọc lại ảnh và xác minh SHA-256, kích thước tệp và số pixel.
- Trong một transaction, CLI chèn học liệu, global settings/logo khi phù hợp, đối chiếu và commit ledger. Nếu upload hoặc DB lỗi, chạy lại với cùng nguồn và teacher. Object đã có được đọc và xác minh trước khi tái sử dụng. Nếu commit chưa rõ, kiểm tra ledger bằng `verify` hoặc chạy lại. CLI giữ object để phục vụ đối soát. Run đã commit chỉ được xác minh, nên chỉnh sửa sau migration được báo là drift.
- `verify` so sánh dữ liệu quan hệ, JSONB, ID, revision, thứ tự, liên kết lesson/grammar, legacy alias/original ID, settings và ảnh. UUID của bài và ảnh được giữ khi có thể. Hai file ảnh giống hệt nhau trong cùng tenant dùng một asset và giữ ánh xạ UUID cũ. Ảnh hợp lệ chưa được gắn và bài rỗng được giữ. Giáo trình không có timestamp trong JSON dùng mtime từ thư mục hoặc thời điểm tạo manifest đối với ZIP.
- Storage local dùng đường dẫn được tạo từ UUID và kiểm tra lại object bất biến. Thư mục object cần filesystem hỗ trợ hard link. Adapter Supabase kiểm tra bucket `meyu-private` là private, dùng kết nối HTTPS và credential phía server, upload với upsert tắt và có timeout. Để dùng dự án **thử nghiệm riêng**, đặt `MEYU_MIGRATION_STORAGE=supabase`, `MEYU_MIGRATION_SUPABASE_DEV=true`, URL và khóa mẫu, rồi xác nhận URL dự án bằng `--confirm-storage` thay cho `--object-dir`. URL ký có TTL tối đa 120 giây và chưa được nối vào API MeYu. [Supabase Storage](https://supabase.com/docs/guides/storage/uploads/standard-uploads)
- Hikari mặc định tối đa 5 kết nối, min idle 0. Lookup và DDL có giới hạn chờ. Biến `MEYU_PG_POOL_MAX`, `MEYU_MIGRATION_ZIP_BYTES`, `MEYU_MIGRATION_SOURCE_BYTES`, `MEYU_MIGRATION_FILE_LIMIT`, `MEYU_MIGRATION_SOURCE_SECONDS`, `MEYU_MIGRATION_OBJECT_BYTES` và `MEYU_STORAGE_TIMEOUT_SECONDS` điều chỉnh giới hạn.

Inventory của `data/` khi nghiệm thu ghi nhận 2 giáo trình, 32 unit, 188 bài trong giáo trình, 735 liên kết học liệu–bài, 13 bài riêng với 71 thẻ và 3 bản nháp rỗng. Trong 1.103 ảnh có 1.095 nội dung khác nhau, 852 alias, 248 alias có ảnh gốc và 3 ảnh chưa được gắn. Dry-run tính 1.096 object gồm cả logo, trả `EMPTY_TARGET` và cả 20 bảng nghiệp vụ của DB kiểm thử vẫn trống sau lệnh. Các số này mô tả snapshot đã kiểm tra. CLI tính lại theo nguồn của mỗi lần chạy.

## Checklist nghiệm thu local

1. Chạy `schema` trên DB trống, thấy một migration. Chạy lại và thấy `migrationsExecuted: 0`.
2. Trên DB kiểm thử, chạy `dry-run` rồi đối chiếu số bảng/hàng và kho ảnh trước/sau. Khôi phục từ ZIP có checksum lỗi phải dừng.
3. Áp dụng fixture, chạy lại và xác minh. Sửa một hàng fixture sau khi commit rồi xác nhận apply báo drift và giữ giá trị đã sửa.
4. Chạy test focused với PostgreSQL thật. Từ `backend/`, đặt `MEYU_PG_TEST_URL`, `MEYU_PG_TEST_USER`, `MEYU_PG_TEST_PASSWORD` và `MEYU_PG_TEST_DB` cho DB test riêng. Đặt `MEYU_PG_TEST_EXPECT_FRESH=true` khi DB vừa được tạo.

```powershell
.\mvnw.cmd '-Dtest=LegacyMigrationFoundationTest,PostgresMigrationTest,SupabaseMigrationStorageTest,DataBackupTest#rejectsNonPortableAndEscapingPaths' test
```

5. Tắt PostgreSQL và mở web legacy. Xác nhận vẫn truy cập được học liệu mẫu. Thử bật `postgres-production` và xác nhận web dừng trước khi mở storage legacy.

## Phần chuyển tiếp

MT1.2B sẽ tích hợp repository cho giáo trình, bài riêng, ảnh và settings vào Spring Boot. Cần kiểm thử chu trình chỉnh sửa/revision, DTO/Excel round-trip, và thiết kế backup cho dữ liệu PostgreSQL lẫn object. Các bảng lớp, hồ sơ học sinh, phòng và lịch sử được hoãn tới phase tương ứng. Adapter Supabase đã có code và cấu hình thử nghiệm. Cần nghiệm thu với một bucket private thử nghiệm trước khi dùng. Cấu hình Render và pipeline triển khai hiện tại tiếp tục dùng cơ chế backup filesystem.
