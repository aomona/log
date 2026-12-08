# Interface Design System — `editor.log.aomona.me`

## Direction & Feel

- **Quiet editorial Notion workspace** harmonized with `log.aomona.me`'s monochrome ink palette (`@log/shared/styles/site-theme.css` and `.void-md` from `@log/shared/styles/article-content.css`).
- **Writing-first canvas**: No boxed outer cards around the document. Controls stay out of the way in a slim 44px translucent sticky topbar, a collapsible left rail, and contextual floating menus (`/` slash commands, selection bubble menu, left-gutter `+` / `⋮⋮` block handles).

## Surfaces & Depth Strategy

- **Canvas surface**: `bg-white` (`#ffffff`) in light mode / `bg-zinc-950` in dark mode.
- **Sidebar surface**: Soft warm-neutral rail `#f7f7f5` (light) / `#161618` (dark) separated by a 1px hairline border (`border-zinc-200/80 dark:border-zinc-800/80`).
- **Floating overlays** (slash menu, bubble menu, block menu, `•••` popover, dialogs, toasts): `border-zinc-200/90 dark:border-zinc-800`, `bg-white/98 dark:bg-zinc-900/98`, `backdrop-blur-md`, crisp `shadow-xl` / `shadow-2xl`.
- **Spacing base unit**: `4px` (`0.25rem`). Document column width: `49rem` (`784px`, standard) / `66rem` (`1056px`, full-width toggle).

## Typography & Hierarchy

- **Page title**: Borderless auto-resizing `<textarea>` (`2rem` mobile / `2.375rem` desktop, `leading-[1.22]`, `font-bold`, `tracking-[-0.025em]`).
- **Body**: Synced 1:1 with `log.aomona.me` via `.void-md` — never override `.void-md` typography tokens.
- **UI chrome & properties**: `12px–13px` (`text-xs` / `0.8125rem`), `tabular-nums` for dates, PR numbers, reading time, and character counts; monospace for slugs, branches, and commit SHAs.

## Key Component Patterns

- **Topbar**: `h-11` (`44px`), sticky translucent (`bg-white/85 backdrop-blur-md`), left breadcrumb + sync pill, right segmented Visual/MD switch + primary save (`h-7 px-2.5 rounded-md`) + PR button + `•••` Popover API menu (`position-area: block-end span-inline-start` with JS fallback).
- **Sidebar**: Desktop collapsible `w-64` (`256px`, `Cmd/Ctrl + \`), mobile scroll-snap `<dialog>` drawer (`--drawer-width: min(18rem, 82dvw, 100dvw - 24px)`). Page items: `rounded-md px-2 py-1.5 text-xs`, active state `bg-zinc-200/90 dark:bg-zinc-800`.
- **Page Properties**: 2-column borderless key-value rows (`7.25rem minmax(0, 1fr)`), hover/focus soft tint (`bg-zinc-100/85 dark:bg-zinc-800/65`), inline tag pills (max 2).
- **Floating Editor Menus**:
  - **Slash Command Menu**: `w-72 max-h-80 rounded-lg p-1.5`, grouped into 基本ブロック / メディア・高度なブロック, 32px bordered icon tiles, bilingual keyword filtering.
  - **Bubble Menu**: `h-7` icon/text controls (`rounded-md`), Turn-into dropdown, inline URL link form, contextual table controls.
  - **Block Gutter**: `-left-11` (`20px × 20px` `+` and `⋮⋮` buttons) with drag-and-drop block reordering and 2px hairline drop indicator.
- **Dialogs**: Native `<dialog>` (`closedby="any"` / `closedby="closerequest"`), `rounded-xl border-zinc-200 dark:border-zinc-800 shadow-2xl`, `h-8 rounded-md` action buttons.
