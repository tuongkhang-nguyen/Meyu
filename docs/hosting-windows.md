# Chạy Little English Quest qua Internet từ Windows

Máy Windows chạy Caddy và Spring Boot. Cô và bé mở cùng một địa chỉ HTTPS của tunnel bằng trình duyệt. Tunnel chuyển tiếp tới **Caddy ở 127.0.0.1:8787**. Caddy phục vụ bản React đã build và chuyển `/api` cùng `/ws` tới **Spring Boot ở 127.0.0.1:8080**. Hai dịch vụ nghe trên loopback. Không mở cổng router hoặc chuyển tiếp cổng Java.

## Làm một lần và khi có bản mới

Cài Java 21, Node.js 22.12 trở lên và Caddy 2 cho Windows. Đặt `caddy.exe` trong PATH, hoặc truyền `-Caddy` với đường dẫn tới tệp. Cài VS Code để thử Public Port. Cài `cloudflared` khi chọn Cloudflare Tunnel. [Tải Caddy](https://caddyserver.com/download)

Mở PowerShell ở thư mục có `README.md` và chạy khi có bản mới, sau khi dừng bản đang chạy:

```powershell
Push-Location backend
try { .\mvnw.cmd package; if ($LASTEXITCODE) { throw 'Backend build failed' } }
finally { Pop-Location }
Push-Location frontend
try {
    npm.cmd ci
    if ($LASTEXITCODE) { throw 'Dependency install failed' }
    npm.cmd run build
    if ($LASTEXITCODE) { throw 'Frontend build failed' }
} finally { Pop-Location }
```

Kết quả là `backend/target/little-english-quest-1.0.0.jar` và `frontend/dist/`. Chọn thư mục dữ liệu cố định ngoài repo. Sau khi khởi động lại, bài học, ảnh từ vựng, logo và cấu hình website vẫn còn. Phòng, lượt chọn, kết quả của buổi đang chơi và phiên đăng nhập nằm trong RAM. Sau khi dừng hoặc khởi động lại, cô nhập mã và mở phòng mới.

## 1. Thử từ xa bằng VS Code Public Port

1. Mở repo trong **VS Code trên máy Windows**. Trong Command Palette chọn **Ports: Focus on Ports View**. Bấm **Forward a Port** và nhập **8787**. Chủ máy đăng nhập khi VS Code yêu cầu.
2. Trong bảng **Ports**, sao chép **Forwarded Address** của dòng 8787. Dùng địa chỉ HTTPS nguyên vẹn, ví dụ `https://…-8787.devtunnels.ms`. Giữ dòng ở chế độ Private trong lúc bật app, rồi bấm chuột phải **Port Visibility → Public** khi sẵn sàng thử. [VS Code Port Forwarding](https://code.visualstudio.com/docs/debugtest/port-forwarding)
3. Bật app theo lệnh bên dưới với đúng **Forwarded Address**. Sau đó mở địa chỉ đó bằng điện thoại đã tắt Wi‑Fi. Nếu hiện màn xác nhận lần đầu, đối chiếu địa chỉ rồi bấm **Continue**. Với cổng **Public**, cô và bé vào bằng trình duyệt mà không cần đăng nhập tài khoản Microsoft hoặc GitHub. Nếu trang yêu cầu đăng nhập, kiểm tra lại **Port Visibility**. [Màn xác nhận của Microsoft Dev Tunnels](https://learn.microsoft.com/en-us/azure/developer/dev-tunnels/security)

Dev Tunnels có thể đổi header `Origin` thành `http://localhost:8787`. Launcher nhận diện đúng origin nội bộ này khi hostname `-PublicOrigin` thuộc `*.devtunnels.ms`; các origin khác vẫn phải khớp origin công khai đã cấu hình. Nếu backend được build từ trước thay đổi này, đóng gói lại backend và khởi động lại app.

Khi VS Code cấp địa chỉ khác, dừng app, bật lại với địa chỉ mới và gửi link mới. Giữ VS Code mở trong buổi học.

Nếu VS Code cần thấy 8787 đang lắng nghe trước khi cấp địa chỉ, giữ cổng ở chế độ **Private** và bật app tạm với `-PublicOrigin 'https://quest.invalid'`. Sau khi sao chép **Forwarded Address**, dừng app rồi bật lại với địa chỉ vừa nhận trước khi chuyển cổng sang **Public**.

## 2. Dùng địa chỉ cố định với Cloudflare Tunnel

1. Chủ máy đăng nhập Cloudflare, chọn tên miền đã được thiết lập trên tài khoản, vào **Networking → Tunnels**, tạo tunnel và chọn connector **Windows**. Cài hoặc chạy connector theo lệnh do dashboard cấp. Giữ token riêng, ngoài repo và lịch sử trao đổi.
2. Trong tunnel, thêm **Published application route**. Chọn subdomain, ví dụ `quest.example.com`, và đặt **Service** thành `http://127.0.0.1:8787`. Để phần **HTTP Host Header** ở mặc định. Kiểm tra route có subdomain đúng và connector báo **Healthy**. Giữ hostname công khai cho app nếu muốn cô và bé vào không qua màn đăng nhập Cloudflare Access. [Tạo tunnel và route trong Cloudflare](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/get-started/create-remote-tunnel/)
3. Bật app với `-PublicOrigin 'https://quest.example.com'`, thay bằng hostname thật. Nếu cài connector dưới dạng Windows service, kiểm tra `Get-Service cloudflared` trước buổi học. Nếu chạy connector trong terminal riêng, giữ terminal đó mở.

## Bật và tắt mỗi buổi

Từ thư mục repo, chạy PowerShell sau. Nhập cùng mã giáo viên riêng đã gửi cho cô qua kênh riêng. Script hỏi mã bằng trường ẩn, hoặc đọc `TEACHER_ACCESS_CODE` nếu phiên PowerShell đã đặt biến đó. Dùng mã đủ dài và khác mật khẩu tài khoản.

```powershell
$questData = Join-Path $env:LOCALAPPDATA 'Little English Quest\Data'
$questOrigin = Read-Host 'Dán Forwarded Address HTTPS hoặc hostname Cloudflare đầy đủ'
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\hosting\Start-Quest.ps1 -PublicOrigin $questOrigin -DataDir $questData
```

Chính sách chạy script ở đây chỉ áp dụng cho tiến trình PowerShell mới. Giữ cửa sổ mở và kiểm tra link HTTPS trên trình duyệt trước khi gửi. Giữ máy host thức và có mạng trong buổi học. Sau buổi, mở PowerShell khác ở repo và chạy:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\hosting\Start-Quest.ps1 -Stop
```

Script dừng các tiến trình Little English Quest theo PID, đường dẫn chương trình và thời điểm khởi động đã ghi. Với VS Code, xóa luồng forward 8787 sau buổi. Với Cloudflare, dừng connector tạm thời nếu connector đó dành riêng cho app. Nếu tunnel phục vụ ứng dụng khác, để connector đó chạy.

Nếu cổng bận, dùng `Get-NetTCPConnection -State Listen -LocalPort 8787,8080` để xem PID và tra bằng `Get-Process -Id <PID>`. Dừng ứng dụng đang giữ cổng theo cách riêng của ứng dụng đó, hoặc chọn `-BackendPort 18088` khi cổng Java bận và dùng cùng cờ khi dừng. Nếu đổi `-Port`, chỉnh đường chuyển tiếp của tunnel sang cổng mới tương ứng.

## Cô giáo và học sinh

- **Cô:** Mở trang chủ HTTPS đã nhận → **Bắt đầu buổi học** → nhập mã giáo viên → chọn bài và tạo phòng → **Sao chép link mời** → gửi cho bé trong Meet. Mở lại cùng URL HTTPS nếu cần tải lại trang.
- **Bé:** Bấm link mời trong Meet → nhập tên và chọn con vật → chơi. Nếu VS Code hỏi xác nhận trang lần đầu, kiểm tra đúng địa chỉ rồi bấm **Continue**. Bé không dùng mã giáo viên.

## Kiểm tra trước khi dạy

Thử trên máy cô và điện thoại dùng 4G/5G. Cô tạo phòng rồi sao chép link mời. Link phải bắt đầu bằng **chính địa chỉ HTTPS đang mở**, theo sau là `/join/…`. Bé mở đúng link, chọn hình, cô thấy số bé đã chọn, rồi cô hiện đáp án và sang câu. Bé phải thấy câu mới ngay. Tải lại cả trang phòng cô lẫn link của bé để xác nhận trình duyệt vẫn giữ đúng vai trò.

Nếu trang chủ mở được nhưng phòng không chạy, mở DevTools → **Network** trên máy cô:

- `/api/teacher-settings` phải trả JSON. Nếu nhận HTML hoặc lỗi 502, kiểm tra tunnel tới cổng **8787**, Caddy đang chạy và Java còn nghe ở cổng backend. Xem log trong `backend/target/hosting-logs-8080/` hoặc thư mục của cổng đã chọn.
- Nếu gặp `ORIGIN_DENIED`, so sánh header `Origin` trong `backend.log` với `-PublicOrigin`. Dev Tunnels có thể đổi `Origin` thành `http://localhost:<cổng>`; launcher chỉ cho phép giá trị nội bộ tương ứng khi `-PublicOrigin` thuộc `*.devtunnels.ms`.
- Nếu tạo phòng được nhưng hai màn không cập nhật, kiểm tra request `wss://…/ws/rooms/…` trả **101 Switching Protocols** và tiếp tục nhận khung tin. Kiểm tra tunnel hoặc quy tắc Cloudflare nếu có 302, 403 hay 502. Xem cookie `JSESSIONID` có cờ `Secure` và dùng đúng một hostname HTTPS trong suốt buổi.

### Lặp lại kiểm thử HTTPS cục bộ

Từ `frontend/`, chạy `npx.cmd playwright install chromium` một lần. Sau đó từ repo, đặt một mã **dành riêng cho test** trong biến `TEACHER_ACCESS_CODE` của hai cửa sổ PowerShell. Chạy launcher ở cửa sổ thứ nhất với thư mục dữ liệu test riêng, rồi chạy Playwright ở cửa sổ thứ hai:

```powershell
# Cửa sổ 1 (từ repo)
$env:TEACHER_ACCESS_CODE = 'quest-test-only'
$testData = Join-Path (Get-Location).Path ('backend/target/hosting-test-' + [Guid]::NewGuid())
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\hosting\Start-Quest.ps1 -LocalHttps -Port 18787 -BackendPort 18088 -DataDir $testData

# Cửa sổ 2 (từ repo)
$env:TEACHER_ACCESS_CODE = 'quest-test-only'
Push-Location frontend
npm.cmd run test:e2e -- --config playwright.hosting.config.js
Pop-Location
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\hosting\Start-Quest.ps1 -Stop -BackendPort 18088
```

Chứng chỉ ở chế độ `-LocalHttps` dùng riêng cho kiểm thử loopback. Playwright bỏ qua việc kiểm tra chứng chỉ cục bộ trong cấu hình này. Link công khai dùng chứng chỉ của tunnel. Sau khi ca local qua, vẫn cần xác nhận luồng bằng hai mạng thật ở mục trên trước khi dùng cho buổi dạy.
