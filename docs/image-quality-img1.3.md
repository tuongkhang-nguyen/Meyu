# IMG1.3 — Image Quality Detection & Management

Baseline: Little English Quest(10).zip + UX2.12 + IMG1.1 + IMG1.2. This patch is additive to those changes.

## Teacher workflow

Open a curriculum, Unit overview or Vocabulary tab (including a selected lesson). The compact **Chất lượng hình ảnh** section is initially collapsed. Click **Kiểm tra ảnh**. View statistics for the current scope, choose a quality filter (default: low, missing, unreadable), and inspect dimensions and stored file size. Results are paginated at 20 vocabulary rows. Use **Xem ảnh** to open the source or **Thay ảnh / Thêm ảnh** to open the existing image editor. A successful curriculum save refreshes the report; **Kiểm tra lại** explicitly refreshes external changes. Closing or navigating away cancels the current scan. The usual upload, shared-library selection, revision checks and confirmation behavior remain unchanged.

The teacher's curriculum image editor and custom lesson editor show a compact warning for low-resolution uploads or source load failures. They use the already displayed source image, not an additional raster request. Built-in emoji/animal artwork is not classified as a low-quality upload. No warnings are rendered in student games.

## Policy

Longest source edge: <200 low, 200–399 medium, 400–599 fair, 600–899 good, >=900 excellent. Missing, unreadable, and unknown are separate statuses. The assessment is a resolution proxy, not blur, sharpness or AI image quality analysis. A valid PNG header does not prove the entire raster decodes; the preview detects actual load errors. Missing associations and references no longer resolved by the existing asset endpoint are classified as missing. Network/HTTP failures of the scan show a retry rather than labeling all images as missing. Statistics count vocabulary rows, not unique image files; repeated references are deduplicated for metadata requests.

## Implementation and safety

Teacher-authenticated read-only GET `/api/lessons/images/metadata?ids=...` (repeated UUID query params, max 40). No-store, stored PNG header and byte size only, no full raster decode, no mutation or storage migration. The UI resolves image keys in batches of 50, reads metadata in batches of 40 sequentially, and never requests all image bytes for the audit. Only the active scope is scanned, on explicit opening or after successful save while open. Original IDs, assets and prior image-rendering policies are preserved. No dependencies added.

## Verification

- Frontend: `npm test` — 66/66 passed (4 new).
- Java 21 standalone metadata reader: validated generated PNG, missing and unreadable files; 715 stored PNG headers inspected, 641 strictly below 200px, 0 unreadable headers. Not a full image decode test.
- JS/JSX and CSS syntax: 6 JS/JSX, 1 CSS passed.
- Chromium isolated actual React component fixture, mocked API: 360px and 1440px passed on-demand scan, filtering, edit callback, refresh, retry, preview failure, overflow.
- Backend Maven tests and real Playwright E2E not run; Maven distribution download unavailable, Windows Vite binding and missing backend jar prevent full app verification here. New tests included.

On Windows: `cd backend && mvnw.cmd -Dtest=ImageMetadataTest,RoomControllerTest test` then `mvnw.cmd -DskipTests package`. In frontend: `npm test`, `npm run build`, `npx playwright test e2e/image-quality.spec.js`.

Manual: check a book and one Unit; verify scope and no scan before click; compare dimensions with image properties; filter missing/low/high; replace a low image with a higher-resolution source; verify refreshed stats and retained vocabulary; retry after disconnect; check mobile and verify student UI remains unchanged. IMG1.4 will address recovering old images, not this phase.
