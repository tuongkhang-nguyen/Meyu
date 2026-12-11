# UX2.10 — Teacher Quick Actions

## Scope

Refines the existing `TeacherGameplayLayout`, `TeacherRoundActions` and `TeacherPrimaryActions`; does not add a toolbar, keyboard shortcuts or new classroom commands. Backend, room protocol, game rules and storage are unchanged. Game-specific commands remain in their original controls.

| Requirement | Implementation |
| --- | --- |
| QA01 | Existing control panel now has a heading, stage label and grouped tools. |
| QA02 | Existing primary actions follow authoritative room/round state; secondary tools have a separate visual hierarchy. |
| QA03 | Existing reveal/next/finish controls and confirmation dialogs are retained; primary size and pending state are standardized for the existing common round control. |
| QA04 | A labeled local pronunciation shortcut reuses `SpeakerButton`, with the current word/prompt and its existing speech errors. Mystery and wheel only offer the answer shortcut after reveal/review; no shortcut for relay. Original board speakers remain available. |
| QA05 | Existing pointer toggle is grouped with tools. No unsupported lobby/summary action; enabling requires a live socket, disabling remains possible when disconnected. The toggle preference is retained across rounds. |
| QA06 | Existing `pause` action uses unchanged stepId/pauseVersion and explicit active/resume hint; `SAY_IT`, relay and adventure road do not show the speaking pause. Mystery/Adventure retain their separate pause/resume commands and resume styling. |
| QA07 | Existing copy invitation action is available in the lobby guide or active room header, including offline. Synchronous in-flight guard prevents duplicate clipboard calls. Existing manual-copy fallback retained. |
| QA08 | Existing native action popover has a visible Thêm label, explicit expanded state, scroll/resize anchoring, and closes on stage/attempt/game/connection changes. Existing room and student menus remain in place. |
| QA09 | Explicit toggle labels, aria-pressed, active theme colors and pending pause text. |
| QA10 | Tool presentation follows `teacherQuickActions`; existing specialized control conditions remain in place. |

## Safety and limitations

- `teacherQuickActions` is a presentation policy, not an authorization rule. Backend remains authoritative. Server mutations still use `action` and existing pending/uncertain-outcome guards. No new network requests or auto-retry.
- Pronunciation is local browser TTS, not a command to student devices. Availability depends on browser support and voices; existing board audio remains unchanged. Teachers should use headphones or manage their Meet microphone when an answer must remain private.
- Specialized game controls (wheel, find, mystery, relay and adventure) retain their existing handlers and labels. Road pause/resume is distinct from the classroom speaking pause.
- Existing E2E helper for legacy `Thêm` details menu updated to use the native popover; no business assertions removed. Existing teacher-layout test updated to look for the pause in the actual tools group.

## Verification

Run `npm test`, `npm run build`, and with an isolated backend configured for Playwright:

```
npx playwright test teacher-quick-actions.spec.js teacher-speaking.spec.js teacher-pointer.spec.js room-connection.spec.js teacher-layout.spec.js
```

Manual: lobby -> intro -> active round -> revealed -> summary; check primary action, local pronunciation, pointer on/off, speaking pause/resume, menu dismissal, link copying offline, and no new horizontal overflow at narrow widths. Check specialized game controls and themes. Confirm the child screen actually pauses/resumes, pointer is visible when enabled, and reconnect does not replay mutations.

Container validation: 46/46 Node unit tests passed (including 4 new policy tests). Vite build is blocked by Windows native dependencies in the provided ZIP on Linux. Playwright runtime not executed; requires owner acceptance on the actual app.
