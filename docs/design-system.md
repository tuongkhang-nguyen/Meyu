# MeYu design system

UX2.1 standardizes the shared controls used by MeYu. The default palette and Nunito Variable are inherited across screens.

## Architecture

1. [design-tokens.css](../frontend/src/design-tokens.css) defines the default palette and the shared scales.
2. [ui-components.css](../frontend/src/ui-components.css) implements shared components in the `meyu-ui` cascade layer. Unlayered feature CSS controls layout and specialized visual treatments regardless of lazy-loading order.
3. [themes.css](../frontend/src/themes.css) applies palette overrides and seasonal room motifs. Set `data-website-palette` on the element that owns the palette and `data-room-theme` on the room or preview that owns the motifs. A nested `GARDEN` scope restores the default palette. Shared surfaces mix colors where they are used so they respond to local overrides.

## Tokens

| Purpose | Tokens |
| --- | --- |
| Identity and surfaces | `--brand`, `--brand-strong`, `--brand-soft`, `--accent`, `--surface`, `--surface-raised` |
| Text and borders | `--ink`, `--ink-muted`, `--line`, `--control-border` |
| Feedback | `--success`, `--warning`, `--danger`, `--info` |
| Typography | `--font-ui`, `--text-xs` through `--text-2xl`, `--weight-normal` through `--weight-heavy`, `--leading-control`, `--leading-body` |
| Spacing | `--space-1`, `--space-2`, `--space-3`, `--space-4`, `--space-6`, `--space-8`, `--space-12` (4, 8, 12, 16, 24, 32, 48 px) |
| Radius | `--radius-xs` through `--radius-xl` (6, 8, 12, 16, 24 px), `--radius-pill` |
| Component shadows | `--shadow-panel`, `--shadow-menu`, `--shadow-dialog`. These specify geometry. Mix the local ink with transparency at the component. |
| Controls and icons | `--control-size` (48 px), `--control-size-compact` (44 px), `--control-size-student` (56 px), `--icon-size-sm` / `--icon-size` / `--icon-size-lg` (16 / 20 / 24 px) |
| Focus and motion | `--focus-width`, `--focus-offset`, `--transition-fast`, `--transition-standard` |

## Components

| Use | Shared styles and semantics |
| --- | --- |
| Buttons | `.button.primary`, `.secondary`, `.quiet` and `.danger` provide the main variants. Use `.danger-action` for quieter destructive actions, `.compact` where a teacher control already fits a 44 px target and `.icon-only` with an accessible name. Use native `disabled` for unavailable buttons and `aria-pressed` for toggles. |
| Fields | Native input, select, textarea, checkbox and radio. Use a real label. `.ui-field` styles labels and `.ui-help` styles supporting copy. Link help with `aria-describedby` when it explains a specific input. Preserve the existing validation and apply `aria-invalid` when it reports an error. |
| Surfaces | `.ui-panel` for teacher settings and controls. `.panel` is the existing generic surface and also supports student views. The catalog retains its stronger border, clear hover and matching panel radius. |
| Feedback | `.ui-badge` and `.ui-feedback` accept `data-tone="success"`, `warning`, `danger` or `info`. Omitting the tone is neutral. Keep readable status text and retain the appropriate live region. `.error`, `.connection`, `.teacher-connection`, `.loading` and `CatalogStatus` continue to work. |
| Dialogs and menus | Keep native `dialog`, `details` or `popover` and existing event handlers. `.close-room-dialog` provides shared chrome and `.create-actions` lays out dialog actions. Existing teacher and curriculum menu wrappers share chrome and item styles. |
| Icons | Use `Icon` from [art.jsx](../frontend/src/art.jsx). The default is 20 px. Pass 16 or 24 for standard small and large icons. Custom illustrations retain their own sizes. |

```jsx
<button type="button" className="button quiet compact icon-only" aria-label="Đóng" onClick={dismiss}>
  <Icon name="close" />
</button>

<label className="ui-field" htmlFor="lesson-search">Tìm bài học</label>
<input id="lesson-search" type="search" aria-describedby="lesson-search-help" />
<small id="lesson-search-help" className="ui-help">Nhập tên bài học.</small>

<p className="ui-feedback" data-tone="success" role="status">Đã lưu bài học.</p>
```

## Teacher and student boundaries

- Use compact controls in teacher management where room is limited. Keep keyboard focus visible and keep descriptive labels, text and icons on feedback.
- Keep student controls at their existing touch sizes. Game stages, answer tiles, score and reward treatments, mascot art, desk scenes, Wheel and racing HUDs own their geometry and animation.
- Preserve room appearance snapshots. Website palette changes apply to the website and local previews. Seasonal attributes still control the rooms and motifs that own them. Keep both the system reduced-motion preference and existing `data-reduce-motion` behavior.
- Keep existing native dialog behavior. Curriculum drawers and PDF review retain their widths, viewport sizing and internal layout. Teacher popovers retain their fixed collision-aware positioning, while curriculum details menus retain their anchored positioning.
- Existing student panels keep their raised shadow, catalog cards emphasize border and hover, and teacher panels use a quieter shadow. These treatments preserve the visual roles of the same base surface.
- Extend this layer through tokens or existing component classes first. Use feature CSS for placement, layout and genuine exceptions. Verify a light/default palette, a custom palette, keyboard focus and viewport sizing for every new shared component.
