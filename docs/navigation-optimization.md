# UX2.17 — Navigation Optimization

## Scope and implementation

This phase uses the existing History API and React external-store router. No React Router, dependencies, API changes, storage migration or gameplay changes are required.

- `navigation-routes.js` centralizes route classification, the five teacher navigation destinations, compatible legacy routes, query changes and the originating lesson-library URL.
- `navigation.js` exposes the last accepted route, assigns a unique history entry ID, handles canceled Back/Forward without publishing the rejected route or confirming the corrective traversal, closes transient lesson menus/popovers only after accepted navigation, and preserves the native behavior of external links, downloads, modified clicks and new tabs.
- Scroll is remembered per history entry (and by canonical URL for explicit parent links). Only a pending restoration may change scroll; resource owners can finish restoration after data loads. A deliberate user interaction cancels a delayed restoration. The cache is bounded to 150 entries per map and is document-local, not persistent across a full reload.
- Lesson-library search and management/teaching unit search and sort are stored in URL query parameters. Changes use `replaceState`, not a new history entry for every keystroke. Existing curriculum filters remain URL based; scoped filters are cleared when changing book, unit or lesson. The unit view preference continues to use its existing local storage key.
- Explicit lesson return links use the originating library URL when known; direct links fall back to `/lessons`. Imported drafts can return to their own library without requiring a different URL, subject to the existing draft confirmation. Breadcrumb parent links can restore previous scroll where known. A top-level menu remains a link to the section root (not a remembered deep link).
- Shared breadcrumbs include the current location. The five teacher destinations retain the same labels, targets and responsive grid; active navigation uses `aria-current` and an additional visual marker. The home hub keeps its existing four cards and primary Start action, avoiding duplicate menu links. The live classroom and immersive Word Race preview retain their specialized headers and controls.
- Section-specific document titles identify the current workspace, saved lesson, curriculum detail or teaching step. The home title remains the brand name and room titles are unchanged.
- The existing dirty-state guard now registers in a layout effect, protects additional in-progress editor/import/configuration states and supports multiple independent guard owners. Confirmed internal mutation navigation uses the existing `saved` exception. Feature-level dialogs remain owned by their features; native dismissal and confirmation flows are not replaced. Curriculum dialog cleanup remains scoped to changes in selected book/unit/lesson/tab and preserves the intended Excel-to-PDF continuation.
- UX2.13 guarded reload is preserved for genuinely failed lazy imports. Ordinary internal navigation remains SPA navigation even when offline. This is not an offline cache or persistent draft recovery feature.

## Acceptance and limits

NV01–NV12 implementation covers header/destination consistency, active menu, breadcrumb/current location, explicit return, Back/Forward, scroll, search/filter state, transient menu cleanup, unsaved changes, SPA navigation, mobile visibility and contextual document title. In-page previews, settings tabs and specialized classroom controls retain their existing local state semantics; they are not separate browser history routes. Browser scroll restoration is best effort when content geometry changes; it does not persist through full-page reload. Legacy entries without an application history index may require a conservative corrective push rather than exact reversal of a canceled traversal.

Verification in the patch environment: 40/40 Node unit tests passed (35 existing and 5 new), 150 JavaScript/JSX files parsed without syntax diagnostics, six static Chromium header/breadcrumb layout checks passed at widths 280, 320, 390, 740, 768 and 1280. The history unit test simulates browser traversal; the CSS checks are static fixtures, not full app runtime. Production build is blocked by missing Linux Rolldown native bindings in the Windows node_modules snapshot. Local browser HTTP navigation was blocked by the environment, so the three new Playwright tests and full app E2E have not been executed. Runtime acceptance remains pending.

## Run on the development machine

From `frontend` with the project's existing dependencies:

```cmd
npm test
npm run build
npx playwright test navigation-optimization.spec.js teacher-workspace.spec.js curriculum.spec.js offline-errors.spec.js responsive-optimization.spec.js
```

Use the existing Playwright backend fixture/JAR configuration. No production data is needed.

## Manual checks

1. Visit each teacher section, open a nested curriculum/lesson/game, check active destination, breadcrumb and tab title. Verify Home retains its start button and four cards.
2. Search the lesson library, scroll, open a saved lesson, return via `Về thư viện`; verify search and scroll. Repeat using browser Back and Forward. Reload the list and check that the URL search survives.
3. Search/sort units in a curriculum, open a unit, return via its parent breadcrumb. Check that the search and sort survive; a different book must not inherit those unit filters.
4. Edit a saved lesson, press Back, cancel the confirmation, verify both the original URL and draft. Repeat accepting the confirmation; use Forward and check the saved server version. Also check rejecting header navigation and a browser reload.
5. Open a lesson action menu, navigate to another section and check that it closes. Test Excel import and curriculum editor navigation with an unfinished draft; cancel to keep the form, accept to leave. Test a successful import followed by PDF review.
6. At 320px and 740x360, verify all five teacher destinations and breadcrumbs remain readable and reachable. In a live classroom, verify game controls, student entry and reconnect continue to work unchanged.
7. Switch DevTools to Offline after loading the app; move between available sections and verify UX2.13 recovery and no unexpected reload. Restore connectivity and retry.
