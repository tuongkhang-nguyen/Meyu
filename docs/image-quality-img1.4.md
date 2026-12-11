# IMG1.4 — Existing Image Recovery

## Cách dùng

1. Mở giáo trình (toàn bộ sách), Unit hoặc bài học; mở **Chất lượng hình ảnh** và nhấn **Kiểm tra ảnh**.
2. Mở **Nâng cấp ảnh từ PDF**, chọn ảnh độ phân giải thấp (<200px cạnh dài) và/hoặc thiếu/lỗi. Ảnh trung bình, khá, tốt, rất tốt và chưa xác định không nằm trong đợt tự động.
3. Chọn một đợt (tối đa 20 từ), mở popup và chọn PDF đúng phiên bản. Đợt kế tiếp cần chọn lại PDF; phạm vi giáo trình/Unit/bài học được xác định tại màn hình quản lý trước khi mở popup.
4. Giữ lựa chọn tự động chọn trang hoặc nhập phạm vi trang thủ công. Có thể bật/tắt xóa nền.
5. So sánh ảnh hiện tại/ảnh mới, kích thước gốc, cảnh báo PDF nguồn và vùng crop. Nếu cần, xem ảnh ở tab riêng hoặc cắt lại. Chỉ nhấn **Đúng** sau khi xem ảnh và nội dung; không xác nhận hàng loạt trong recovery. Ảnh mới phải tải thành công mới được xác nhận. Nhiều pixel hơn không đảm bảo ảnh sắc nét hơn.
6. Tích xác nhận thay ảnh hiện tại nếu có, rồi **Xác nhận và lưu hình ảnh**. Từ chưa chọn hoặc chưa tìm thấy ảnh được giữ nguyên. Báo cáo sử dụng kết quả lưu của server. Đóng popup để IMG1.3 tự quét lại và chọn đợt tiếp theo.

## Implementation / safety

- Reuse existing PDF import, preview, fingerprint validation, crop coordinates and background processing. No new dependency, no permanent PDF storage or image rewrite script. Missing fingerprint is not proof of correct source; mismatches and unverified crops retain the existing warnings and manual review. Cannot identify whether each historical image was manually replaced from existing metadata, so no automatic replacement of any image.
- `Scope.vocabulary` and `Scope.recoveryRevision` are optional for normal imports; recovery requires both, replace=true, 1–20 unique in-scope vocabulary codes and matching book revision. Scope is resolved server side before analysis; recovery reanalysis does not combine candidates from previous analysis scopes. No cover changes in recovery. Existing teacher authorization, origin, generation, revision and candidate validation remain in force. Metadata-based quality filtering is frontend selection, not an additional authorization boundary.
- Existing `savePdfImages` adds/reuses files and retains valid old files and library entries; no cleanup of previous images. Manual restoration by selecting the old asset from the image library (or restoring backup); no dedicated recovery history or one-click rollback. Only approved image assignments and associated crop metadata change. Existing PDF resource limits and partial page/crop handling remain; fatal PDF errors abort the batch, and missing candidates may be retried manually. Batch limit does not guarantee a specific runtime on Render Free.
- A PDF with small embedded raster images cannot acquire lost detail through re-rendering. No AI upscale. No automatic migration of current images. Take a data backup before applying replacements.

## Verification

- 69/69 frontend Node unit tests passed (3 added for recovery batch eligibility, crop coordinates and comparison).
- Real React components in isolated Chromium fixture, mock API and synthetic PNGs: passed at 360 and 1440 CSS pixels for scope, resolution labels, explicit replacement confirmation, correct commit payload and rescan after save. Not an actual PDF extraction or full application E2E.
- Added backend JUnit tests to CurriculumPdfTest and Playwright scenario to curriculum-pdf.spec.js; not executed here. Maven wrapper could not download distribution. `npm run build` blocked by executable permission; direct Vite invocation also failed due to missing native Rolldown binding. Run locally before accepting the patch.

```cmd
cd backend
mvnw.cmd -Dtest=CurriculumPdfTest,PdfCropResolutionTest,ImageMetadataTest test
cd ..\frontend
npm test
npm run build
npm run test:e2e -- curriculum-pdf.spec.js
```
