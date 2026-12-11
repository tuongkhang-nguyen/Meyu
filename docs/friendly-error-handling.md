# MeYu UX2.13 — Xử lý lỗi

## Phân loại và khả năng xác nhận

`RequestError` giữ nguyên `code`, `issues` và thông báo từ `messageFor`. `status` là mã HTTP nếu có, `kind` mô tả lỗi, `outcome` cho biết kết quả ghi dữ liệu có chắc chắn hay chưa. Ứng dụng dùng các mã lỗi đã định nghĩa để hiển thị câu tiếng Việt. HTML lỗi, nội dung phản hồi thô và thông tin phiên không đi vào thông báo.

| Tình huống | Phân loại và cách xử lý |
| --- | --- |
| Hủy từ màn hình hoặc yêu cầu mới thay thế | `cancelled`. Bỏ qua thông báo. Nếu yêu cầu ghi đã được gửi thì vẫn có thể đã được xử lý. |
| Thiết bị offline trước khi gửi | `offline`, `not-sent`. Có thể chủ động thử lại khi có mạng. |
| Hết thời gian, mất phản hồi, HTTP 502/503/504, lỗi máy chủ hoặc HTTP 2xx sai định dạng | Giữ phân loại tương ứng. Yêu cầu ghi đang gửi có kết quả `unconfirmed`. Kiểm tra dữ liệu hiện tại trước khi tiếp tục. |
| Lỗi xác thực, quyền, giới hạn tần suất, validation hoặc xung đột | `rejected` khi máy chủ xác nhận từ chối. Giữ mã nghiệp vụ, danh sách lỗi và ràng buộc phiên bản hiện hành. |
| Lỗi ngoài dự kiến | Hiển thị thông báo chung. Các lỗi khôi phục backup được máy chủ xác nhận giữ thông báo riêng. |

`fetchJson` giữ thời hạn 8 giây cho JSON và 60 giây cho FormData. Các màn hình quan trọng xác minh dạng phản hồi thành công theo hợp đồng của API. Header `X-Storage-Generation`, `generationOf` và `rememberGeneration` tiếp tục theo dõi thế hệ dữ liệu qua từng lượt đọc và ghi.

## Tải lại, ghi dữ liệu và giữ bản nháp

- Dùng `CatalogStatus` cho tải dữ liệu và lỗi đọc. Nút thử tải lại dành cho yêu cầu đọc, gồm giáo trình, bài học, kho ảnh, cài đặt website và trạng thái backup.
- Yêu cầu POST dùng để phân tích, kiểm tra hoặc xem trước có thể được đánh dấu `readOnly` khi chúng chỉ tạo kết quả tạm. Các thao tác lưu, tạo, xóa và khôi phục cần xác nhận kết quả và không được gửi lại tự động.
- Lỗi theo trường dùng `aria-invalid` và `aria-describedby`. `ValidationDialog` trình bày chi tiết khi có nhiều lỗi hoặc lỗi kèm vị trí sheet, dòng và cột.
- Khi xung đột phiên bản hoặc thế hệ dữ liệu, mở dữ liệu hiện hành trong tab khác để so sánh. Việc chỉnh sửa chỉ được giữ trong phiên giao diện hiện tại. Làm mới toàn trang, rời màn hình hoặc khôi phục cây React có thể làm mất phần chưa lưu.
- Ảnh đã tải thành công được tái sử dụng khi máy chủ xác nhận thao tác liên kết bị từ chối. Sau khi mất xác nhận tải ảnh, mở kho ảnh để kiểm tra. Nếu kết quả liên kết cũng chưa rõ, kiểm tra mục đã lưu trong tab khác.

## Phòng đang hoạt động

Mất xác nhận kích hoạt lượt đọc trạng thái có thẩm quyền bằng cơ chế đồng bộ hiện có. Phòng dùng mã lượt và revision để loại phản hồi cũ. Một câu trả lời đã xuất hiện trong trạng thái phòng sẽ bỏ thông báo chờ xác nhận. Giáo viên có thể thực hiện lại thao tác tặng sao bằng đúng `requestId` của lượt đang chờ. Backend nhận diện mã này và chỉ cộng sao một lần.

Màn hình bé dùng một thông báo kết nối theo trạng thái. Khi máy chủ xác nhận phòng không tồn tại, MeYu hiển thị hướng dẫn phù hợp cho cô và bé. Phòng đang chạy trong bộ nhớ có thể mất nếu máy chủ khởi động lại.

## PDF, backup và khôi phục giao diện

- PDF giữ phân tích 240 giây, xử lý nền 60 giây và lịch kiểm tra tiến độ hiện tại. Một lần đọc tiến độ thất bại vẫn giữ số liệu đã nhận được. Thao tác lưu ảnh đã chọn là một yêu cầu ghi riêng. Khi phản hồi chưa rõ, các lựa chọn vẫn mở để đối chiếu.
- Backup giữ cơ chế ticket, thời hạn và thông báo rollback hiện tại. Dữ liệu trả về phải đủ cấu trúc trước khi báo thành công. Kết quả mơ hồ được đối chiếu với trạng thái hoặc lịch sử có sẵn. Đọc lại trạng thái chưa đủ xác định bản nào đã khôi phục thì nút khôi phục tiếp tục bị khóa trong phiên hiện tại.
- `ErrorBoundary` bọc ứng dụng bên ngoài các provider, bọc workspace giáo viên và phần hiển thị của phòng. Nút phục hồi gắn lại giao diện theo yêu cầu. Trong phòng, kết nối, snapshot và mã tặng sao nằm phía trên boundary của màn chơi. Boundary xử lý lỗi render và vòng đời React. Các lỗi bất đồng bộ cần được xử lý ở nơi phát sinh.

## Kiểm chứng

`frontend/tests/request-error.test.js` kiểm tra HTML 502/503/504, JSON hỏng, kết quả 2xx sai cấu trúc, timeout, hủy, offline, mất mạng, xác thực, giới hạn tần suất, generation, validation và rollback đã được xác nhận. Các bài Playwright tập trung trong `friendly-errors.spec.js`, `room-connection.spec.js` và `design-system.spec.js` dùng backend cục bộ tách dữ liệu và mô phỏng mất phản hồi. Chúng không kết nối Google Drive thật. Kiểm thử thời gian PDF kiểm tra tiến độ khi phản hồi đang chờ và lỗi gateway. Mốc chờ đủ 240 giây vẫn cần kiểm chứng riêng nếu thay đổi cơ chế deadline.

## UX2.13.F1 — Giao diện khi mất kết nối

- Logo ưu tiên ảnh tùy chỉnh, sau đó dùng SVG Meyu có sẵn và cuối cùng dùng chữ “M”. Mỗi URL chỉ được thử một lần trong lượt hiển thị. Sự kiện kết nối lại cho phép thử lại logo. Giao diện cần được mở trước nếu tài liệu chính chưa có trong trình duyệt.
- `ErrorState` dùng chung cho lỗi tải trang Giáo trình, Bài học của tôi, Trò chơi và Cài đặt website. Lỗi dữ liệu trong trình soạn vẫn nằm trong màn hình đang mở. Các cảnh báo về nội dung chưa lưu chỉ xuất hiện ở boundary của biểu mẫu đang hoạt động.
- Với lỗi tải mô-đun động đã nhận diện, giữ điều hướng và khóa nút thử lại khi thiết bị đang offline. Một lần tải lại do người dùng chọn sẽ mở tài liệu mới để trình duyệt thử lại import. Hàm tải lại và đường dẫn về trang chủ dùng cơ chế bảo vệ dữ liệu chưa lưu của workspace. Lỗi render thực sự vẫn có nút khôi phục giao diện riêng.
- Phòng giữ snapshot gần nhất khi thiết bị mất kết nối. Màn hình bé giữ nội dung, điểm và sao đã xác nhận. Danh sách của cô báo đang chờ đồng bộ, còn nút sao chép link mời vẫn dùng được. Cơ chế đồng bộ hiện có quyết định khi nào các thao tác cần máy chủ được bật trở lại.
- `offline-errors.spec.js` kiểm tra mô-đun chưa tải được, phục hồi thương hiệu và thao tác thử tải lại. `room-connection.spec.js` kiểm tra thông báo offline, dữ liệu phòng được giữ và việc bật lại điều khiển sau đồng bộ.
