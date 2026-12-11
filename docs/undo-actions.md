# UX2.19 — Undo Actions

## Scope (UN01–UN10)
- UN01: Undo deletion of an unsaved card, restoring its content and original position.
- UN02: Undo/redo card movement using stable draft keys.
- UN03: Undo/redo picture selection, removal and confirmed upload association in the draft. The uploaded server asset itself is not deleted or uploaded again.
- UN04: Append (single, quick vocabulary, Excel into an existing editor) is one history operation per batch.
- UN05: Redo is available after undo; a new card edit clears redo.
- UN06: The editor toolbar contains two compact icon-only Undo and Redo buttons beside the readiness status, with accessible names and native title hints. The duplicate inline Undo toast is removed; operation feedback is announced in a visually hidden status region, and history errors remain visible.
- UN07: At most 30 operations per history stack, in memory only.
- UN08: History starts fresh on editor mount, confirmed save, and generation prop changes. A detected lesson revision or storage generation conflict clears history while retaining the current draft. A remote storage change is not proactively monitored; the existing save request detects conflicts.
- UN09: Existing revision, generation, navigation guard and uncertain mutation checks remain in place. Undo/redo is disabled during requests, uploads, conflicts or uncertain mutation outcomes.
- UN10: No Undo for saved lesson/curriculum deletion, server imports, backup/restore, room closure, results, stars, or any other server mutation.

## Semantics
History is an inverse-operation stack, not full draft snapshots. It preserves text edits to other cards and text edits made after moving a card or changing its picture. Undoing an added card removes that card (including edits to it); redo restores its most recent content. Ordinary typing, lesson name/note and game configuration are not added to structural history. No global keyboard shortcut overrides the browser's input undo. Importing a new lesson from the library establishes the initial draft, rather than an undoable append. History is not persisted across page reloads.

The existing generation and revision contract is unchanged. No undo operation sends a network request. Undo can restore an image reference, but it does not guarantee the underlying uploaded asset still exists. Existing preview/save validation remains authoritative.

## Manual acceptance
1. Add three cards, edit fields, delete the middle card, undo and redo via the two arrow buttons in the toolbar.
2. Move a card, edit its word, then undo movement. The new word should remain.
3. Choose a picture, remove it, undo and redo; no new upload should occur.
4. Append multiple words via quick entry or Excel; one Undo removes the entire batch; Redo restores it.
5. Save; both history buttons should be disabled. Edit again; only new edits should be undoable.
6. Switch lesson or reload; the prior history should not be available.
7. Simulate a revision/storage-generation conflict; draft remains and history clears.
8. Start an image upload or save; verify history controls are disabled until the request completes.
9. Test a small viewport and keyboard focus, and confirm teacher/student gameplay and server deletion flows are unchanged.

## Verification
Run `npm test`, `npm run build`, and `npx playwright test draft-undo.spec.js` from `frontend` using existing isolated Playwright fixtures. The Playwright spec is supplied for runtime verification; do not assume it passed before running it.
