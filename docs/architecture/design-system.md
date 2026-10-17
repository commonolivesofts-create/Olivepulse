# OlivePulse design system

Direction: **"Field Studio" with the deep-ink console sidebar** — chosen 15 October 2026. Base rules: requirements Section 7.2 plus [Amendment 7.2-A](../requirements/OlivePulse_Requirements.md).

- **Source of truth:** tokens in [`client/src/styles/index.css`](../../client/src/styles/index.css); components in [`client/src/components/ui`](../../client/src/components/ui) and [`components/layout`](../../client/src/components/layout).
- **Live reference:** the Admin-only style guide at `/style-guide` (sidebar → Administration → Style guide). It renders the real components and reads token values from the live CSS.
- **Rule for new screens:** build them from the shared components. Do not hand-style buttons, inputs, tables or panels inside a page; if something is missing, add it to `components/ui` and show it in the style guide.

## Fonts (self-hosted)

| Use | Font | Package |
|---|---|---|
| Headings (h1–h3, panel titles, big numbers) | Bricolage Grotesque (variable) | `@fontsource-variable/bricolage-grotesque` |
| Everything else | Figtree (variable) | `@fontsource-variable/figtree` |

Both are bundled with the app; there are no requests to Google Fonts. Tailwind: `font-sans` (default) and `font-heading`.

**Type scale (Stage 5F).** Screens name the kind of text, never a pixel size: each token sets the size and its line height (and tracking for the big sizes) once, in `index.css`. Hand-typed sizes such as `text-[13px]` are no longer used.

| Token | Size / line height | Font | Use |
|---|---|---|---|
| `text-title` | 24 / 1.2, tracking −0.02em | Bricolage, semibold | Page titles |
| `text-headline` | 20 / 1.25 | Bricolage, semibold | Sign-in card title, a day's heading |
| `text-figure` | 22 / 1.1 | Bricolage, semibold, tabular | Big numbers in counters |
| `text-heading` | 16 / 1.35 | Bricolage, semibold | Panel, dialog and empty-state titles |
| `text-body` | 14 / 1.5 | Figtree | Default text (also the page default) |
| `text-small` | 13 / 1.45 | Figtree | Field labels (medium), hints, table cells, secondary text |
| `text-caption` | 12 / 1.35 | Figtree | Badges, help under choices, meta lines |
| `text-overline` | 11 / 1.3 | Figtree | Table headers and section labels (with `uppercase tracking-wider`), counters |

Headings balance their line breaks, and paragraphs avoid a lone last word (`text-wrap`).

## Colours

| Token | Hex | Use |
|---|---|---|
| `primary` | `#136C65` | Primary buttons, links, selected states |
| `primary-hover` / `primary-press` | `#0F5A54` / `#0B4743` | Button hover / pressed, primary button edge |
| `primary-soft` | `#E3EFE9` | Selected backgrounds, icon tiles, initials |
| `accent` | `#D9A441` | Small highlights only — never text |
| `ink` / `ink-muted` | `#22313A` / `#5F6A70` | Text / secondary text (4.9:1 on `app`) |
| `app` | `#F5F2EA` | Page background (sand) |
| `surface` / `surface-alt` | `#FFFDF8` / `#F8F4EA` | Panels, tables / table headers, hover rows |
| `line` / `line-strong` | `#E7E1D4` / `#CFC7B6` | Decorative dividers |
| `field` | `#8F8672` | Input and control borders (3.5:1, WCAG 1.4.11) |
| `side`, `side-active`, `side-line` | `#14242F`, `#1F3A45`, `#22394A` | Sidebar background, active item, dividers |
| `side-text`, `side-muted`, `side-accent` | `#C3D0D8`, `#7F95A3`, `#4FB3A6` | Sidebar text, labels, active icon and focus ring |
| `success` / `-text` / `-soft` | `#2F8767` / `#23704F` / `#E4F2EC` | Completed, active |
| `warning` / `-text` / `-soft` | `#A66D24` / `#85561A` / `#F7EEDF` | Due, invited, at risk |
| `danger` / `-text` / `-soft` / `-tint` | `#BD5552` / `#A0403D` / `#F9E8E7` / `#F2D3D1` | Overdue, errors, destructive; `-tint` = danger button pressed |
| `info` / `-soft` | `#3663A4` / `#E8EEF8` | Information |

**Contrast rule:** small text on a `*-soft` background uses the `*-text` shade (≥ 5:1). The base status colour is for icons, dots and borders.

## Shape, spacing, elevation

- Radius: `rounded-sm` 6px (chips) · `rounded-md` 8px (tiles) · `rounded-lg` 10px (buttons, inputs, panels, dialogs) · `rounded-full` for badges and initials only (Amendment 7.2-A).
- Controls: `h-control` 38px; `h-touch` 44px on phones (`max-sm:`), applied automatically by buttons and inputs.
- **Motion:** every state change (hover, focus, press) uses one quick, calm curve — 150 ms, `--ease-standard` — set once as Tailwind's default transition. `prefers-reduced-motion` turns it off.
- **No shadows.** Tailwind's shadow utilities are removed. Separate things with 1px borders and surface tints. Dialog backdrop: `bg-side/45`.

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
| Panel, DetailList | `ui/Panel.jsx` | Optional `icon` tile in the header |
| Table, TableHead, Th, TableBody, Tr, Td, CodeChip | `ui/Table.jsx` | 44px rows, scrolls sideways on phones. `stack` (5F): on phones each row becomes a card — first column as its title, the others as "LABEL value" lines named from the header; empty cells are left out; still a real table for screen readers. Use `stack` for lists whose first column names the row (tasks, people, projects, days, the audit and delivery logs); keep wide number grids (reports, permission matrix) scrolling sideways, and never stack a table with `SortTh`. CodeChip has the 6px chip radius |
| Badge | `ui/Badge.jsx` | Pills; tones `success`, `warning`, `danger`, `info`, `primary`, `neutral` |
| Avatar | `ui/Avatar.jsx` | Round initials; decorative (name always shown next to it) |
| PersonList | `ui/PersonList.jsx` | Initials + linked name + detail |
| Checkbox | `ui/Checkbox.jsx` | Real checkbox; `locked` + `lockedReason` (lock icon, green when on); `changed` shows a pollen dot |
| StatGrid | `ui/StatGrid.jsx` | Numbers with labels; each number links to the list it counts; a tone colours only non-zero values |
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
