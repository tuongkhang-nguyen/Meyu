# UX2.12 – Micro-interactions

## Purpose

Small visual responses for teacher and student interactions, without changing
business rules, requests, timing, hit targets, room synchronization, or navigation.
The existing UX2.19.F1 two-arrow Undo/Redo toolbar remains unchanged.

## Implementation

- `frontend/src/micro-interactions.css` is imported by `main.jsx` after shared
  styles. Motion tokens are 100 ms (press), 160 ms (state), 180 ms (entry), and
  240 ms (feedback). Existing theme color tokens are used. New effects run once,
  have no artificial waits, and do not own application state.
- Teacher controls, navigation, game/Unit selection, field focus and catalog
  cards use small color/border/shadow transitions. Hover elevation uses shadow,
  not movement, and is limited to mouse-capable devices. Existing focus outlines
  and disabled guards stay intact. Press feedback is 1 px on teacher buttons.
- Native dialog, popover and selected disclosure content use a short entry fade.
  Closing remains immediate to preserve native dismissal, focus and form
  behavior. Native select dropdowns remain browser-managed. Page heading entry
  is the only new page-level fade; no root/route transition hides content.
- Confirmed invite copy, curriculum save and website settings save are marked
  using `data-micro-success`. Lesson readiness uses the success treatment only
  when saved and ready. No optimistic success or extra toast is introduced.
- `draft-micro-feedback.js` observes committed history changes. It highlights
  up to three inserted, moved or image-changed cards, the count, and the relevant
  Undo/Redo icon. No list-row geometry animation or exit delay is introduced;
  deleted cards disappear immediately. Text editing is not animated. Input keys,
  focus, history limit, local-only undo semantics, and revision guards remain
  unchanged. The hook cancels its decorative Web Animations on cleanup and when
  Reduced Motion is enabled; no timers or network requests are added.
- Student shared text/image answer cards, missing-letter keys, sentence options,
  Word Race answer buttons and mystery word options receive color transitions
  and immediate press feedback. Existing selected/graded markers receive an entry
  fade where applicable. No new marker or answer information is created. No
  geometry/transform changes on student answer cards or pointer targets. Existing
  mascot/reward/countdown, scene, wheel, racing, and other game-specific effects
  are preserved, including effects whose cleanup depends on animation events.

## Reduced motion

Both OS `prefers-reduced-motion` and MeYu's existing `data-reduce-motion`
attribute disable new decorative animations. Existing application CSS may use
0.01 ms for reduced-motion transition duration to preserve animation lifecycle;
this is effectively instantaneous. Do not globally disable existing gameplay
animations or extend their durations.

## Verification

From `frontend`, run:

```sh
npm test
npm run build
npx playwright test micro-interactions.spec.js draft-undo.spec.js mascot-answer-layout.spec.js sentence-alignment.spec.js teacher-quick-actions.spec.js
```

Use the existing isolated Playwright backend configuration. Do not run tests
against live production data.

Manual checks:

1. Hover/press teacher controls and select a curriculum, Unit or game; layout
   must not shift. Disabled controls stay disabled.
2. Open/close change-content, game and other native dialogs with Escape and
   cancel; verify restored focus and no delayed close.
3. Save a lesson, curriculum or website setting, and copy an invite; confirm the
   success cue only follows the actual operation.
4. Add/delete/reorder/import cards and undo/redo; verify restored data, stable
   input focus and two icon-only history controls. No extra action appears.
5. Play PICTURE_WORD, MEANING_WORD, SENTENCE_FRAME, MISSING_LETTERS, Word Race
   and other games; verify answer centering, feedback timing, score and pointer.
6. Test mobile, landscape, keyboard focus, seasonal palettes, browser and MeYu
   Reduced Motion. Check that loading/error and reconnection remain unchanged.

## Validation of this patch

- Unit tests: 58 passed, including two new structural feedback tests.
- Chromium CSS fixture tests: 2 passed (360 and 1440 px), executed using the
  actual source styles with representative DOM, not a full React application.
- Production build attempt blocked by the source archive's Windows-only
  Rolldown native binding (`rolldown-binding.linux-x64-gnu.node` unavailable).
- Full application E2E and actual classroom verification remain to be run.
