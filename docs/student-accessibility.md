# UX2.16 — Student Accessibility

Source baseline: `Little English Quest(8).zip`. Builds on UX2.1, UX2.13/F1, UX2.20, UX2.3, UX2.17, UX2.4/F1 and UX2.10. The new live-pupil CSS scope is `data-student-accessibility` on the non-teacher room frame; the shared answer marks also appear in existing previews/synchronized boards. No backend, protocol, new dependencies, scoring, choice deadlines, game difficulty, answer submission behavior or persistent data changes.

| Requirement | Implementation / limits |
| --- | --- |
| SA01 Large controls | 56px target for lobby, category, rejoin, replay and steering controls; improve classic/Adventure answers. Existing large primary game controls preserved. A compact 44px floor for certain controls in short landscape. |
| SA02 Spacing | 8px shared gap in relevant banks/options/lobby, compact 6px in landscape; leave positioned object bounds untouched. |
| SA03 Readable type | Bigger category/lobby controls and classic race words; preserve special large spelling fonts and Adventure font scale. |
| SA04 Contrast | Darker Adventure steering background with light text, use theme ink for guidance and connection status. New feedback marks use semantic contrast pairs. Not a full WCAG contrast audit. |
| SA05 Non-color cues | Missing Letters hint bulbs/dashed border; race selection bullseye, correct check, incorrect cross; sentence-order result marks. Correctness comes from existing revealed state. |
| SA06 Visual instructions | Mode-specific mascot messages, hint/complete spelling guidance and offline/pause copy. Existing game instructions and graphics retained. |
| SA07 Audio replay | Reuse original speech and audio behavior. Larger replay controls; no new audio streams or pre-reveal answer audio. Browser/Meet fallback remains unchanged. |
| SA08 Answer feedback | Add descriptions to race, sentence, mystery and find object states; preserve existing round review/feedback, no new scoring. |
| SA09 Reduced motion | Shared system preference hook with change listener used for rewards, wheel, Adventure and completion; add CSS for room preference gaps. Preserve game timelines. |
| SA10 Distracting animation | Reduce decorative effects when requested; no blanket animation cancellation of stateful game transitions. Not a photosensitivity audit of every animation. |
| SA11 Touch | Scoped manipulation/focus CSS; existing guard logic and actual object geometry unchanged. |
| SA12 Mascot/rewards | Decorations do not intercept input; retain existing sidekick layout and reward timing. Actual overlap in all viewports requires runtime review. |
| SA13 Names/focus | High-visibility inset keyboard focus, labelled group and descriptions on grade/hint/selection, keep native button keyboard semantics. Not a full screen-reader audit. |
| SA14 Offline | Preserve room snapshot, lobby and round instructions reflect reconnect; current connectivity and mutation guards remain authoritative. |

## Verification

- `npm test`: 49/49 (46 existing plus three new pure presentation-policy tests). Exact source ZIP dependencies and mascot assets used for these tests.
- JavaScript/JSX syntax parse: 161/161 files in src, tests and e2e. CSS parsing: 31/31.
- Production build attempted via `node node_modules/vite/bin/vite.js build`; blocked by missing Linux native binding `@rolldown/binding-linux-x64-gnu` in the supplied Windows node_modules. No successful build or real-app E2E run claimed.
- Added `e2e/student-accessibility.spec.js`; extended the original Missing Letters E2E without removing existing assertions.

On owner machine, run from frontend:

```sh
npm test
npm run build
npx playwright test student-accessibility.spec.js missing-letters.spec.js child-display.spec.js game-viewport.spec.js design-system.spec.js sentence-frame.spec.js lucky-wheel.spec.js teacher-speaking.spec.js room-connection.spec.js seasonal-themes.spec.js
```

Manual: join on desktop and 390×844 phone; use Tab/Shift+Tab/Enter, verify visible focus and no unintended submit. Check all answer buttons, including short landscape 740×360. In Missing Letters ask teacher for a hint; both hinted letters must show a bulb, not identify the correct letter. In Word Race classic and Adventure choose, change where allowed, reveal, verify picked/check/cross distinct; no grade before reveal. Check ordered sentence slots after grading; audio replay and teacher pause. Check reconnect in lobby and during play. Toggle room reduced motion and OS/browser emulated reduced motion mid-game; no extra timers, score loss or broken countdown/spin. Check all themes and actual object hit areas; do not enlarge scene objects independently of authoritative geometry.

Limitations: dynamic focus order, all game/viewport sizes, screen readers, full contrast and actual animation safety need real app verification; no claim of WCAG conformance. No global offline cache or persistent accessibility profile introduced.
