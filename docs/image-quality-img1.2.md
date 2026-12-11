# IMG1.2 — Universal Image Rendering

## Baseline

Cumulative `Little English Quest(10).zip` + UX2.12 + IMG1.1. Keep IMG1.1 backend changes. This patch is frontend-only. No image files or persistent data are modified.

## Rendering contract

- `Picture` routes uploaded vocabulary images through `CardImage` with a balanced policy by default. The original source URL and native raster are retained; browser interpolation uses `image-rendering: auto`, not pixelated sampling or a sharpening filter.
- Balanced policy limits the width of the rendered element using natural width × 1.5, preserving the existing block size and `object-fit: contain`. A 96 CSS-pixel **long-edge limit floor** for very small images permits readable legacy pictures (not a minimum rendered size, and may permit more than 1.5×). Actual content size is also limited by the slot. The policy applies on child room, synchronized teacher board and game preview; ordinary teacher catalog/editor thumbnails retain existing layout.
- Strict existing intro/clue/review sizing (`limitUpscale`) is preserved, including its existing CSS rules. The 16px test image in the intro remains capped at 24px.
- Geometry policy exempts mystery image crop layers and scene-object positions from generic width constraints. The mystery frame still uses its existing 1.5× region sizing; scene cutout limits, anchors and playground low-resolution handling are preserved. Asset failure reporting and hit areas are unchanged.
- Wheel segments and selected artwork now use `Picture` rather than a separate raw upload image element. Segment max width remains 132px. Failed wheel images use the existing default-card fallback.
- High-DPR displays receive the original file; there is no DPR-specific raster variant, no upscaling or re-encoding, no new dependency or network request for normal images. A low-resolution source remains low-resolution. No changes to background art, mascots, reward art, sprites or adventure canvas resolution (performance/asset work is separate).
- No changes to game timing, reveal behavior, backend, API, data, or UX2.12 motion. No new lazy-loading or preload strategy (IMG1.5).

## Coverage audit (source)

| Surface | Rendering route |
|---|---|
| Intro cards, normal question/clue, answer pictures, SAY_IT, answer review | Picture / CardImage; existing strict or balanced |
| Missing letters | Picture; balanced with previous 90% width maximum |
| Relay | Picture; balanced; existing fixed-height slots |
| Wheel | Picture; balanced, segment cap preserved |
| Word Race classic/adventure learning questions | RaceQuestion → Picture; balanced |
| Guess picture | Picture; geometry (crop unchanged) |
| Find objects / indoor classroom / playground | SceneObjects; geometry; existing cutout behavior |
| Finished missed-word review | Picture; balanced |
| Sentence frame, farm, emoji and SVG art | Existing text/illustration behavior unchanged; no new raster treatment needed |

## Verification

- Node suite: 62/62 passed, including four new policy tests.
- Chromium isolated React fixture: 360 CSS px / DPR 2 and 1440 CSS px / DPR 1. Actual Picture, CardImage, LuckyWheelRound and SceneObjects components transpiled with TypeScript and rendered with React; synthetic transparent PNGs at 16×16, 48×96, 172×109 and 900×600. Checked native size, width cap, fixed slot height, contain, normal interpolation, source switch resets cap, mystery crop width, scene geometry and wheel segment cap. Failed image switches to default URL (fixture does not serve default asset). This is not a full room or a visual sharpness comparison.
- Added `e2e/image-rendering.spec.js` for LISTEN_PICTURE and LUCKY_WHEEL with real uploaded raster assets in isolated classroom storage, mobile DPR 2 and desktop resize. Not executed here: Vite/Rolldown native Linux binding missing from Windows dependencies and backend jar unavailable.

## Manual acceptance

1. Use the same Unit with old low-resolution images and a newly imported IMG1.1 image. Compare on a desktop and phone. Confirm high-resolution source looks sharper, no stretching or missing edges; low-resolution images do not excessively enlarge in ordinary slots.
2. Test intro, PICTURE_WORD, MEANING_WORD reveal, LISTEN_PICTURE, TRUE_FALSE, SAY_IT, MISSING_LETTERS, RELAY, wheel segments and selected image, and both Word Race modes. Test portrait and landscape images, image errors, answer feedback, and changing rounds.
3. Open a trimmed mystery image and reveal all tiles. Verify the original crop, alignment and coverage. Verify object positions, anchors, selection and missing-asset behavior in indoor and outdoor scenes.
4. Ensure touch target sizes and text alignment remain stable, no horizontal scrolling, no unexpected changes to gameplay and teacher pointer. The full suite must still be run locally before acceptance.

Run from frontend: `npm test`, `npm run build`, then `npx playwright test image-rendering.spec.js one-to-one-desk.spec.js mystery-picture.spec.js find-objects.spec.js lucky-wheel.spec.js game-viewport.spec.js`. Playwright requires a freshly built backend jar.
