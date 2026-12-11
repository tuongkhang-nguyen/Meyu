# UX2.4 – Simplified Teaching Workflow

## Implementation

- Preparation indicator: source → content → game → room. Existing URL routes and breadcrumbs are retained. Opening a saved lesson through a deep link no longer requires `configure=1` or a separate confirmation step; the existing setup form is displayed immediately. The redundant “Đổi nội dung” toggle is removed from this form; use the existing “Đổi bài học” breadcrumb.
- Unit scope persists within the current browser session even before selecting a game. Restored selections are scoped to the original book/Unit/initial lesson key, and deleted lesson/item identifiers are removed. Explicit empty scopes stay empty. Current game, eligibility and count are displayed. No automatic selection of a different lesson or automatic mutation is introduced.
- In preparation, reveal and introduce-word controls are grouped into “Tuỳ chọn nâng cao” with a visible summary. Mode-specific required configuration and teaching format remain visible. Closing the disclosure does not reset settings. Other room dialogs keep their existing controls. New-room and existing-room actions share a footer and a reuse hint. The last confirmed saved-lesson game preference is retained (using the pre-existing preference schema). Synchronous guards prevent double submission in the study room/save handlers.
- New vocabulary cards focus their English field; curriculum vocabulary editor starts at the word. Bulk entry previews accepted/duplicate/over-limit counts using the existing parser and is disabled during operations. Existing Excel validation/commit and image association safeguards are unchanged.
- Image picker shows matching count, selected asset name and clear-search action; selection is not committed until “Sử dụng ảnh”.
- Teacher lobby distinguishes relay waiting for a second pupil from ready. Quick Unit switch supports search; results retain existing readiness/confirmation behavior. Results page prioritizes replay and keeps change-game and return-to-lobby actions available. No classroom protocol or game rules changed.

## Scope / limits

TW01–TW03, TW04–TW07, TW11–TW12: targeted workflow improvements implemented, pending runtime acceptance. TW08–TW10: limited lobby readiness wording, replay hierarchy and Unit search; broader teacher actions remain in UX2.10, and no roster-management or round-control redesign is claimed. Existing editor/room guards remain in effect. No dependency, API or backend change. No persistent cross-device preferences introduced. Existing room reuse eligibility is unchanged.

## Verification

Run `npm test`, `npm run build` from frontend. Run `npx playwright test teaching-workflow.spec.js teacher-workspace.spec.js room-reuse.spec.js lobby-games.spec.js navigation-optimization.spec.js` using the project's isolated backend fixture. The new focused E2E exercises a direct saved-lesson link, advanced disclosure and narrow viewport; E2E and production build have not been executed in the patch environment.

Manual: start from home and open a saved lesson; confirm the setup form is available directly. Select curriculum content and reload before selecting a game; confirm selected lessons/words stay selected. Open advanced settings, change introduction/reveal, close and reopen; confirm state. Test bulk entry duplicates and search image library. Create a new room and reuse an existing eligible room; verify pupil identities and scores per existing game lifecycle. Test Relay with one pupil, search Unit in lobby, replay from results, and test offline recovery. Ensure no duplicate writes and no horizontal overflow on mobile.
