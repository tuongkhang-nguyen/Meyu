# MeYu UX2.20 — Loading Experience

## Components

- `LoadingState`: inline, page, catalog, images, form; optional student variant uses existing duck artwork. A 200 ms display threshold prevents indicator flashes; 5 s adds slow-response guidance. Timers are cleaned up on unmount. No delay is applied to successful content. Skeleton elements reserve approximate layout and are hidden from assistive technology.
- `PendingLabel`: immediate pending feedback for selected save, upload, room and configuration actions; both labels reserve space. Existing disabled conditions, operation guards and UX2.13 recovery remain the authority for action safety.
- `LoadingSpinner`: decorative indicator; OS reduced-motion and room reduced-motion settings disable rotation.
- `CardImage`: lazy images get a placeholder background while loading. Existing dimensions and source sizing remain; failed primary image falls back to the default image, and a failed default is visually suppressed without an error loop. No new image preloading or game timing changes.

## Integration and limits

CatalogStatus delegates loading to LoadingState while keeping its existing error and empty states. Lesson library uses catalog skeleton only before its first result and retains valid results during retries. Teaching resource reads retain same-path data on refresh, abort superseded requests and guard concurrent refresh. Other resource-specific request owners remain unchanged. No periodic background refresh is added. Settings/editor initial loads use approximate form placeholders. Room reconnection still uses the UX2.13 connection notice and snapshot; initial room and lazy adventure loading use localized feedback. PDF uses its real existing page progress and stages, backup keeps its existing stage messages. No request deadlines, scoring, WebSocket protocol or backend code changed.

This patch does not introduce new caching, preloading, mutation idempotency, service workers, or a new game-transition lifecycle. Layout stability is approximate and needs browser verification across screens. Pending indicators are migrated for selected actions, not every button; existing pending text elsewhere is retained. Do not interpret the absence of a new spinner as absence of an existing operation guard.

## Verification

Existing `npm test`: 35/35 passed in the patch workspace with original mascot assets present. Changed JS/JSX parsed with TypeScript's syntax parser; this is not a Vite build or browser test. Build blocked by unavailable Vite dependency; Playwright not executed. New `e2e/loading-experience.spec.js` covers held catalog response, gateway failure and retry, reduced motion, pending lesson save. These are unexecuted tests, not acceptance evidence.

From frontend after installing dependencies and building the backend jar required by playwright.config.js:

```sh
npm ci
npm test
npm run build
npx playwright test loading-experience.spec.js friendly-errors.spec.js offline-errors.spec.js room-connection.spec.js design-system.spec.js
```

Manual: use localhost with isolated test data. In Chrome DevTools Network, test No throttling, a slow profile, and Offline. Verify initial catalogs, settings, image picker, saving and room joins. Reconnect during an active room and ensure snapshots and stars remain consistent. Verify PDF progress, themes, reduced motion, and viewport layout. Do not replay uncertain writes. Review the patch before marking the phase accepted.
