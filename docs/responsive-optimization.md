# MeYu — UX2.3 Responsive Optimization

Base: `Little English Quest(4).zip`, including UX2.1, UX2.13/F1 and UX2.20. This patch changes presentation and popover positioning only. It adds no dependencies, API changes, persistence changes or game rules.

## Layout rules

- Keep existing curriculum grid breakpoints (4/3/2/1 columns), and existing classroom desktop layout and game-specific geometry.
- Teacher workspace navigation wraps into a grid at 760px and below, and compact two-column layout at 470px and below. All links remain available. Short landscape uses wrapping rows instead of a tall grid. Home hero stacks on narrow phones; the four workspace links use one column at 340px and below.
- Lesson editor controls wrap without horizontal overflow. The toolbar uses normal document flow at <=620px or <=520px height to avoid covering fields. The readiness checklist is inline at <=620px. Pending labels can wrap without changing the mutation state.
- Settings uses its existing two-pane, viewport-height layout only when width >=800px and height >=600px. Short windows use document scrolling so the footer remains reachable.
- Native dialogs remain native. PDF review uses a single scrolling dialog on short screens; Excel tables retain their local scrollbar. The class report table has a labelled, focusable horizontal scrolling region, rather than clipping columns or widening the whole page.
- Teacher control panel fills its grid track. Native action popovers are clamped to the viewport and realigned on resize. Long connection messages wrap. No room state changes on resize.
- Student lobby keeps its controls, with a shorter decorative mascot on short landscape. Narrow classroom boards use smaller outer gutters, not smaller game hit targets. Adventure driving retains a minimum road track on short screens; vertical scroll is acceptable when HUD and notices consume the viewport. Word Race preview HUD wraps. Existing timers, room snapshots, pointer coordinates and scene layout logic are unchanged.
- No global overflow-x hiding, browser zoom blocking, or viewport-based remounting. Preserve existing keyboard, reduced-motion, theme and error/loading behavior.

## Verification

Performed in the patch environment:

- `npm test`: 35/35 passed.
- JavaScript/JSX parse: 135 source and E2E files, zero parse diagnostics (TypeScript parser; not a production build or typecheck).
- PostCSS parse: all 29 stylesheets.
- Chromium 144: 32/32 horizontal-overflow checks passed using isolated HTML/CSS fixtures representing editor, settings, Adventure driving and class report at 280x640, 320x568, 390x844, 740x360, 768x1024, 1024x576, 1280x720 and 1920x1080. These are static layout checks, not actual React routes or live gameplay tests.
- Production build and full Playwright suite not run successfully: npm offline cache lacks Vite; `npm run build` reports `vite: not found`. No backend JAR was present in the archive. New and extended E2E tests have not been executed.

## Acceptance on the development machine

From `frontend` (install existing dependencies if needed, and build the backend JAR using the existing project setup):

```sh
npm test
npm run build
npx playwright test responsive-optimization.spec.js teacher-layout.spec.js teacher-workspace.spec.js website-settings.spec.js design-system.spec.js
npx playwright test game-viewport.spec.js loading-experience.spec.js offline-errors.spec.js curriculum-pdf.spec.js
```

Manual checks: open home, curriculum, lesson library, editor, games, website settings and a live teacher/student room; resize or rotate between phone, tablet and desktop. Verify no document-wide horizontal scrollbar; all controls and dialog actions remain reachable; unsaved fields remain unchanged; menus remain in view; PDF/Excel review can scroll; reconnect and pending/error states still work. Check actual Find Objects hit areas, Missing Letters, Lucky Wheel, both Word Race modes and current round/attempt identity after resizing. Desktop live game fit and student touch size remain acceptance criteria from the existing tests. Short screens may scroll vertically intentionally. Review all these before declaring UX2.3 accepted.
