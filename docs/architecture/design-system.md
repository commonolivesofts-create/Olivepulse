# OlivePulse design system

Direction: **Stage 5G "New visual identity"** — approved 19 October 2026 as [Amendment 7.2-B](../requirements/OlivePulse_Requirements.md) (replaces 7.2-A). Reference image: [docs/design/reference-dark.png](../design/reference-dark.png). Stage 5G is built in parts; part 1 (tokens, fonts, theme switch) is done, the sections on shape, components and navigation below still describe the 5F look until parts 2–7 change them.

- **Source of truth:** tokens in [`client/src/styles/index.css`](../../client/src/styles/index.css); components in [`client/src/components/ui`](../../client/src/components/ui) and [`components/layout`](../../client/src/components/layout).
- **Live reference:** the Admin-only style guide at `/style-guide` (sidebar → Administration → Style guide). It renders the real components and reads token values from the live CSS, for the theme on screen.
- **Rule for new screens:** build them from the shared components. Do not hand-style buttons, inputs, tables or panels inside a page, and never name a colour (no hex values, no `text-white`, no Tailwind palette colours): use the tokens below. If something is missing, add it to `components/ui` and show it in the style guide.

## Themes (light and dark)

- The theme is the `data-theme` attribute on `<html>` (`light` or `dark`). `index.css` holds the light values in `@theme` and the dark values under `:root[data-theme='dark']`, with the **same token names**, so every utility (`bg-surface`, `text-ink` …) follows the theme by itself.
- **Choosing:** the sun/moon button (`layout/ThemeToggle.jsx`) switches at once (colour transitions are paused for two frames). Until a person chooses, the theme follows their system setting, live. The choice is saved in this browser only (`localStorage` key `op_theme`, read and written in try/catch — a blocked storage just means it is not remembered). No database change.
- **No flash:** `client/public/theme-init.js` runs in `<head>` before anything is drawn and sets `data-theme` (a file, because the CSP allows no inline scripts). `src/lib/theme.js` has the same rules for the app; `hooks/useTheme.js` gives `{ theme, toggleTheme }` to components.
- **Tests:** `src/lib/theme.test.js`; the browser tests scan every main page in both themes (`e2e/tests/07-accessibility.spec.js`) and check the system default, the remembered choice and the no-flash start (`08-theme.spec.js`).

## Fonts (self-hosted)

| Use | Font | Package | Tailwind |
|---|---|---|---|
| Headings and all interface text | Geist (variable) | `@fontsource-variable/geist` | `font-sans` (default), `font-heading` |
| Codes (TSK-0001), numbers, tags, small labels, `code`/`kbd` | Geist Mono (variable) | `@fontsource-variable/geist-mono` | `font-mono` |

Both are bundled with the app; there are no requests to outside font services.

**Type scale (Stage 5F).** Screens name the kind of text, never a pixel size: each token sets the size and its line height (and tracking for the big sizes) once, in `index.css`. Hand-typed sizes such as `text-[13px]` are not used.

| Token | Size / line height | Use |
|---|---|---|
| `text-title` | 24 / 1.2, tracking −0.02em | Page titles (semibold) |
| `text-headline` | 20 / 1.25 | Sign-in card title, a day's heading (semibold) |
| `text-figure` | 22 / 1.1 | Big numbers in counters (semibold, tabular) |
| `text-heading` | 16 / 1.35 | Panel, dialog and empty-state titles (semibold) |
| `text-body` | 14 / 1.5 | Default text (also the page default) |
| `text-small` | 13 / 1.45 | Field labels (medium), hints, table cells, secondary text |
| `text-caption` | 12 / 1.35 | Badges, help under choices, meta lines |
| `text-overline` | 11 / 1.3 | Table headers and section labels (with `uppercase tracking-wider`), counters |

Headings balance their line breaks, and paragraphs avoid a lone last word (`text-wrap`).

## Colours

| Token | Light | Dark | Use |
|---|---|---|---|
| `app` | `#F5F2EB` | `#121110` | Page background (with the `bg-grid` texture) |
| `surface` / `surface-alt` | `#FCFAF6` / `#F0ECE3` | `#191816` / `#201E1B` | Panels, tables, dialogs / table headers, hover rows |
| `raised` | `#FCFAF6` | `#1C1B18` | Floating top bar, menus, command palette |
| `line` / `line-strong` | `#E5DFD3` / `#D2CABB` | `#2A2825` / `#3A3732` | Decorative dividers |
| `field` | `#8A8273` | `#77726A` | Input and control borders (3.7:1, WCAG 1.4.11) |
| `grid-line` | ink 5% | white 3.5% | The graph-paper lines of `bg-grid` |
| `ink` / `ink-muted` | `#1C1A16` / `#615B50` | `#F3F0EA` / `#A39E93` | Text / secondary text |
| `primary` | `#8F5300` | `#F5A83A` | **Amber as text:** links, icons, the active item, the focus ring |
| `primary-hover` / `primary-press` | `#7A4600` / `#663A00` | `#F8BB63` / `#E39528` | Link hover / pressed |
| `primary-soft` | `#F7EAD3` | `#2C2416` | Selected backgrounds, icon tiles, initials |
| `fill` / `fill-hover` / `fill-press` | `#F2A33A` / `#E8962A` / `#D6861C` | `#F5A83A` / `#F8B85C` / `#E09327` | **Amber as a fill:** primary buttons, a checked box, the highlighted chart value |
| `on-fill` | `#1B1305` | `#1B1305` | Text and icons on `fill` |
| `accent` | `#F2A33A` | `#F5A83A` | Small highlights only (the "changed" dot) — never text |
| `teal` / `teal-soft` | `#4F7573` / `#E3ECEA` | `#5D807E` / `#1E2827` | Secondary data: normal chart bars, progress |
| `success` / `-text` / `-soft` | `#2F8767` / `#23704F` / `#E4F2EC` | `#6CC79A` / `#6CC79A` / `#15251C` | Completed, active |
| `warning` / `-text` / `-soft` | `#B5601E` / `#96480F` / `#FBEADC` | `#F2955A` / `#F2955A` / `#2A1D13` | Due, invited, at risk (orange, so never mistaken for the amber accent) |
| `danger` / `-text` / `-soft` / `-tint` | `#BD5552` / `#A0403D` / `#F9E8E7` / `#F2D3D1` | `#F2837A` / `#F2837A` / `#2C1715` / `#3A1D1A` | Overdue, errors, destructive; `-tint` = danger button pressed |
| `on-danger` | `#FFFFFF` | `#1B1305` | Text on a solid danger fill (the unread count) |
| `info` / `-soft` | `#3663A4` / `#E8EEF8` | `#8AB2E8` / `#172131` | Information |
| `paper` | `#FFFFFF` | `#FFFFFF` | Always white: only behind the two-step QR code, so phones can scan it |
| `side*` | charcoal in both themes | | The sidebar until 5G part 2 replaces it with the top bar |

**Contrast (WCAG AA, checked for both themes):** text on the page 15.5 / 16.6:1; secondary text on a panel 6.5 / 6.7:1 and on a table header 5.7 / 6.2:1; amber links 5.9 / 8.9:1; the active item 5.2 / 7.7:1; primary button text 8.8 / 9.2:1; status badges ≥ 5.2:1; input borders 3.7:1; focus ring 5.5 / 9.5:1; chart bars 4.9 / 4.1:1 (light / dark).

**Contrast rules:** small text on a `*-soft` background uses the `*-text` shade. Amber text is always `primary` (never `fill`), and anything on `fill` uses `on-fill`.

## Shape, spacing, elevation

- Radius: `rounded-sm` 6px (chips) · `rounded-md` 8px (tiles) · `rounded-lg` 10px (buttons, inputs, panels, dialogs) · `rounded-full` for badges and initials only (Amendment 7.2-A).
- Controls: `h-control` 38px; `h-touch` 44px on phones (`max-sm:`), applied automatically by buttons and inputs.
- **Motion:** every state change (hover, focus, press) uses one quick, calm curve — 150 ms, `--ease-standard` — set once as Tailwind's default transition. `prefers-reduced-motion` turns it off.
- **No shadows.** Tailwind's shadow utilities are removed. Separate things with 1px borders and surface tints. Dialog backdrop: `bg-side/45`. Dialogs rise in slightly (180 ms) and the backdrop fades in; both are instant with reduced motion.

## Icons (lucide-react)

`LucideProvider` in `App.jsx` sets **stroke 1.75** and **16px** for every icon. Sizes come from [`iconSizes.js`](../../client/src/components/ui/iconSizes.js):

| Name | Size | Where |
|---|---|---|
| `ICON.inline` | 14 | Next to small text links ("← Employees", "Change") |
| `ICON.control` | 16 (default) | Inside buttons, inputs, badges, alerts |
| `ICON.nav` | 18 | Sidebar items, panel title tiles, list tiles |
| `ICON.feature` | 20 | Empty states, top-bar menu button |
| `ICON.hero` | 28 | Full-page messages |

Placement: icons sit **before** the label in buttons and links, always with `aria-hidden="true"`. Icon-only buttons need a `label` (screen readers + tooltip).

## Components

| Component | File | Notes |
|---|---|---|
| Button | `ui/Button.jsx` | `primary` / `secondary` / `ghost` / `danger`; `icon`, `iconOnly` + `label`, `loading`, `disabled`. States: hover, pressed (darker + 1px nudge), focus ring, loading (spinner + `aria-busy`; keeps its colours, waiting cursor), disabled (quiet colours per variant, not faded) |
| LinkButton | `ui/LinkButton.jsx` | A router link that looks like a Button |
| TextField, PasswordField, SelectField, FilterSelect, SearchInput | `ui/*` | Label (13px, medium), hint and error wired for screen readers. Focus: evergreen border + 1px outline (red when the field has an error). Errors always carry an icon: `FieldError` (and `FieldHint` for help text) — also for groups such as a fieldset of checkboxes |
| RadioCards | `ui/RadioCards.jsx` | One choice of a few, as cards with a title and a help line (e.g. Inherit / Required / Exempt); real radio buttons in a fieldset, the whole card is the click target; error and an optional note under the cards |
| Panel, DetailList | `ui/Panel.jsx` | Optional `icon` tile in the header. DetailList labels are 13px and muted, so the values stand out |
| Table, TableHead, Th, TableBody, Tr, Td, CodeChip | `ui/Table.jsx` | 44px rows, scrolls sideways on phones. `stack` (5F): on phones each row becomes a card — first column as its title, the others as "LABEL value" lines named from the header; empty cells are left out; still a real table for screen readers. Use `stack` for lists whose first column names the row (tasks, people, projects, days, the audit and delivery logs); keep wide number grids (reports, permission matrix) scrolling sideways, and never stack a table with `SortTh`. CodeChip has the 6px chip radius |
| Badge | `ui/Badge.jsx` | Pills; tones `success`, `warning`, `danger`, `info`, `primary`, `neutral` |
| Avatar | `ui/Avatar.jsx` | Round initials; decorative (name always shown next to it) |
| PersonList | `ui/PersonList.jsx` | Initials + linked name + detail |
| Checkbox | `ui/Checkbox.jsx` | Real checkbox; `locked` + `lockedReason` (lock icon, green when on); `changed` shows a pollen dot |
| StatGrid | `ui/StatGrid.jsx` | Numbers with labels; each number links to the list it counts; a tone colours only non-zero values. The whole tile is the click target (the link stretches over it), with a hover tint and the focus ring around the tile |
| InboxList, InboxItem | `ui/InboxList.jsx` | Clickable messages with an unread dot, bold title and a soft evergreen tint (the notification inbox) |
| FilterBar | `ui/FilterBar.jsx` | The filter row above a list or report: search, filters and actions on one wrapping line; on phones two filters per row and the search box across the whole row. `extra` goes under the row ("More filters", the chosen period, an error). Every list and report uses it |
| Board, BoardColumn, BoardCard | `ui/Board.jsx` | Columns side by side (tasks by status); scrolls sideways inside itself on narrow screens |
| Tabs | `ui/Tabs.jsx` | Page-level tabs that are links (each tab has its own URL), e.g. My tasks / Team tasks / All tasks |
| TextAreaField | `ui/TextAreaField.jsx` | Multi-line text with the same label, hint and error wiring as TextField |
| TextButton | `ui/TextButton.jsx` | Small link-style action inside text ("Change") |
| TableGroupRow | `ui/Table.jsx` | Heading row grouping table rows |
| SortTh | `ui/Table.jsx` | Column header that sorts on the server; arrow + `aria-sort` (reports, RPT-002); the faint arrow brightens on hover |
| CountLink | `ui/Table.jsx` | A number that opens the records it counts (drill-down, D-80); 0 is plain text; red/amber tones; needs an `aria-label` |
| TrendBars | `ui/TrendBars.jsx` | Small bar chart for trends (D-86): value written above each bar (readable without the bars), each bar links to its report, `max` for percentages; no chart library |
| Alert, EmptyState, Spinner, Pagination, Dialog, PageHeader, BackLink | `ui/*` | Dialog titles get unique ids (dialogs can stack). Pagination shows "Page 2 of 7" and the arrows only when there is more than one page |
| AppShell, Sidebar, Brand, navItems | `layout/*` | Deep-ink sidebar ≥ 1024px; drawer below |

## Built-in accessibility of the shared components (5D-2)

- **Dialog** starts in its first field (or an element with `data-autofocus`) and gives focus back to the button that opened it when it closes.
- **FilterSelect** links its hidden label by id: the name is the label only.
- **TrendBars** names each bar with its visible text; pass `labelPrefix` (e.g. "week of") for extra words for screen readers.
- **AppShell** moves focus to the page content after a page change (not after a filter change).
- Responsive grids start with `grid-cols-1`, so a wide child can never stretch the page on phones.

## Accessibility checklist for new screens

- Keyboard: every action reachable with Tab; visible focus ring (2px evergreen; teal on the sidebar).
- Touch: 44px targets on phones (built into the shared components).
- Motion: no essential animation; `prefers-reduced-motion` disables transitions and the pressed nudge.
- Text contrast ≥ 4.5:1; control borders ≥ 3:1 — use the tokens above.
- Errors use `role="alert"`; loading uses `role="status"` / `aria-busy`.
