# OlivePulse design system

Direction: **Stage 5G "New visual identity"** — approved 19 October 2026 as [Amendment 7.2-B](../requirements/OlivePulse_Requirements.md) (replaces 7.2-A). Reference image: [docs/design/reference-dark.png](../design/reference-dark.png). Stage 5G is built in parts; parts 1 (tokens, fonts, theme switch), 2 (top bar navigation), 3 (controls), 4 (tables, lists, badges, Cards/Table), 5 (panels, dashboards, charts), 6 (sign-in pages, dialogs, illustrations, empty, loading and error states) and 7 (command palette check, preview page removed) are done — Stage 5G is complete.

- **Source of truth:** tokens in [`client/src/styles/index.css`](../../client/src/styles/index.css); components in [`client/src/components/ui`](../../client/src/components/ui) and [`components/layout`](../../client/src/components/layout).
- **Live reference:** the Admin-only style guide at `/style-guide` (top bar → Admin → Style guide, or Ctrl K “style”). It renders the real components and reads token values from the live CSS, for the theme on screen.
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
| `scrim` | `#1C1A16` | `#000000` | Dims the page behind dialogs and the command palette (`bg-scrim/50`) |

**Contrast (WCAG AA, checked for both themes):** text on the page 15.5 / 16.6:1; secondary text on a panel 6.5 / 6.7:1 and on a table header 5.7 / 6.2:1; amber links 5.9 / 8.9:1; the active item 5.2 / 7.7:1; primary button text 8.8 / 9.2:1; status badges ≥ 5.2:1; input borders 3.7:1; focus ring 5.5 / 9.5:1; chart bars 4.9 / 4.1:1 (light / dark).

**Contrast rules:** small text on a `*-soft` background uses the `*-text` shade. Amber text is always `primary` (never `fill`), and anything on `fill` uses `on-fill`.

## Shape, spacing, elevation

- Radius (Amendment 7.2-B): **pills** (`rounded-full`) for buttons, tabs, the search box, badges, tags, menu items and the top bar; icon-only buttons, icon badges and initials are circles · inputs, selects and text areas `rounded-lg` 10px · number tiles, cards, choice cards and chart areas `rounded-xl` 12px · panels, board columns, menus and dialogs `rounded-2xl` 16px · checkboxes `rounded-sm` 6px.
- **Exact sizes come from px tokens.** The root text size is 14px, so Tailwind's numbered sizes are 12.5% smaller than their usual px (`h-9` = 31.5px, `h-11` = 38.5px). Wherever a size is promised, use a token: `h-control` 38px (buttons, inputs) · `h-touch` / `size-touch` 44px (every tap target on phones, `max-sm:`; table rows) · `h-item` 36px (menu items, top-bar pills, tabs) · `h-segment` 32px (Segmented buttons) · `size-check` 20px (checkbox). The general spacing scale (`p-4` = 14px, gaps, widths) is the approved density and stays as it is. `e2e/tests/11-sizes.spec.js` measures these sizes on the style guide.
- **Motion:** every state change (hover, focus, press) uses one quick, calm curve — 150 ms, `--ease-standard` — set once as Tailwind's default transition. `prefers-reduced-motion` turns it off.
- **No shadows.** Tailwind's shadow utilities are removed. Separate things with 1px borders and surface tints. Dialog backdrop: `bg-scrim/50`. Dialogs rise in slightly (180 ms) and the backdrop fades in; both are instant with reduced motion.

## Icons (lucide-react)

`LucideProvider` in `App.jsx` sets **stroke 1.75** and **16px** for every icon. Sizes come from [`iconSizes.js`](../../client/src/components/ui/iconSizes.js):

| Name | Size | Where |
|---|---|---|
| `ICON.inline` | 14 | Next to small text links ("← Employees", "Change") |
| `ICON.control` | 16 (default) | Inside buttons, inputs, badges, alerts |
| `ICON.nav` | 18 | Top-bar icon buttons, panel title tiles, list tiles |
| `ICON.feature` | 20 | Empty states, top-bar menu button |
| `ICON.hero` | 28 | Full-page messages |

Placement: icons sit **before** the label in buttons and links, always with `aria-hidden="true"`. Icon-only buttons need a `label` (screen readers + tooltip).

## Navigation (Stage 5G part 2, Amendment 7.2-B option B)

- **Floating pill top bar** (`layout/TopBar.jsx`, sticky, `bg-raised/90` with a thin border): logo (link to Home) · menu groups · search with **Ctrl K** (⌘ K on a Mac) · theme switch · bell · avatar menu.
- **Groups** (`layout/navItems.js`): Home · Work (Tasks, Daily updates, Projects) · People (Employees, Reporting tree) · Reports · Admin (10 pages, two columns). Each item keeps its permission and `when` rule, so every role sees exactly the pages it may open; a group with no visible pages is left out and a group with one page is a plain link. The bell is the Notifications page; the avatar menu holds the "My account" pages and Sign out; its button is named after the visible initials first ("TP, account menu for …"), so voice control works.
- **Current page:** `activeItem()` picks the item whose address matches the longest part of the page address, so sub-pages highlight their item (`/tasks/42` → Work › Tasks, `/employees/tree` → People › Reporting tree). `also` adds pages that are not in the menu (the delivery log belongs to Email). The group pill and the item are amber (`bg-primary-soft text-primary`, `aria-current="page"`); the avatar gets an amber ring on account pages, the bell on the inbox.
- **Dropdowns** (`layout/NavMenu.jsx`, a disclosure): Enter/Space opens and closes; ↓ / ↑ open on the first / last link and move between links (wrapping), Home / End jump; Escape closes and returns the focus to the button; Tab out or a click outside closes. No shadow: `bg-raised`, thin border, 16px corners.
- **Command palette** (`layout/CommandPalette.jsx`): a native modal dialog with a combobox and a listbox of the same pages as the menu (plus "Switch theme"). ↑ ↓ move, Enter opens, Escape closes and gives the focus back. Ctrl K does nothing while another dialog is open.
- **Phones and small windows (< 1024px):** logo, bell and a menu button. The menu (`layout/MobileMenu.jsx`) is a full-screen native modal dialog — focus stays inside, Escape closes and returns to the menu button — with search, the theme switch, the groups, "My account" and Sign out; every row is 44px. It appears at once (no fade, so the page never shows through).
- **Skip to content** is the first link on every page; after a page change the focus moves to the page content (`AppShell`).

## Components

| Component | File | Notes |
|---|---|---|
| Button | `ui/Button.jsx` | Pills: `primary` (amber `fill`, dark `on-fill` text) / `secondary` (thin `line-strong` border, `field` on hover) / `ghost` / `danger` (soft red border). `icon`, `iconOnly` + `label` (a circle), `loading`, `disabled`. States: hover, pressed (darker + 1px nudge), amber focus ring, loading (spinner + `aria-busy`; keeps its colours, waiting cursor), disabled (quiet colours per variant, not faded) |
| LinkButton | `ui/LinkButton.jsx` | A router link that looks like a Button |
| TextField, PasswordField, SelectField, FilterSelect, SearchInput | `ui/*` | Label (13px, medium), hint and error wired for screen readers. 10px corners; **SearchInput is a pill** like the top-bar search. Focus: amber border + 1px outline (red when the field has an error). Errors always carry an icon: `FieldError` (and `FieldHint` for help text) — also for groups such as a fieldset of checkboxes |
| PersonPicker | `ui/PersonPicker.jsx` | Choosing a person (Stage 6, D-93): one real `<select>` with optional groups (`<optgroup>`, e.g. **Team members** / **All employees**) and, for more than 8 people, a SearchInput above it that narrows the list (the chosen person always stays). Same label, hint and error wiring as SelectField. Used for assignees, adding members and choosing sub-project Leads |
| FilePicker, FileList, AttachmentsEditor | `ui/Attachments.jsx` (rules in `ui/attachmentRules.js`) | Files (Stage 6, D-103): **FilePicker** is a secondary "Add files" button over a hidden file input (accepts only the allowed types); **FileList** shows each file with a round type icon, the name as a link (pictures open in a new tab, others download), size · who · when, and a ghost remove button where allowed; **AttachmentsEditor** = list + picker + upload one by one with every error listed, and a reason dialog when an Admin removes someone else's file. `checkLocalFile` refuses wrong types, empty and >10 MB files before uploading; the server checks again |
| RadioCards | `ui/RadioCards.jsx` | One choice of a few, as cards with a title and a help line (e.g. Inherit / Required / Exempt); real radio buttons in a fieldset, the whole card is the click target; error and an optional note under the cards |
| Panel, DetailList | `ui/Panel.jsx` | 16px corners, thin border, no shadow; optional round `icon` badge (amber on `primary-soft`) in the header. DetailList labels are 13px and muted, so the values stand out |
| Table, TableHead, Th, TableBody, Tr, Td, CodeChip | `ui/Table.jsx` | 44px rows, a quiet **monospace** header (uppercase, muted) on a hairline — no tinted band — and a hover tint; scrolls sideways on phones. Numbers use even-width digits (`tabular-nums`) in the normal font, so a row never mixes fonts. `stack` (5F): on phones each row becomes a card — first column as its title, the others as "LABEL value" lines named from the header; empty cells are left out; still a real table for screen readers. Use `stack` for lists whose first column names the row (tasks, people, projects, days, the audit and delivery logs); keep wide number grids (reports, permission matrix) scrolling sideways, and never stack a table with `SortTh`. **CodeChip** = a record number (TSK-0001) as a monospace pill |
| Badge | `ui/Badge.jsx` | Status pills in **monospace** (11px); tones `success`, `warning`, `danger`, `info`, `primary`, `neutral` |
| Tag | `ui/Tag.jsx` | A neutral monospace pill for a short label such as a project code (PRJ-0001) — like "Oracle SQL" in the reference. Status → Badge; record number → CodeChip |
| Segmented | `ui/Segmented.jsx` | Two or three views as one pill row (Cards / Table); real buttons with `aria-pressed` in a labelled group; the current one amber; 32px (44px on phones) |
| TaskCards, TaskLayoutSwitch | `features/tasks/TaskCards.jsx` | The Cards / Table switch of the task lists (Tasks, Project tasks): cards show the same fields and link as the table row; the title is the link and the whole card is the click target. The choice is remembered per browser (`useTaskLayout`, `localStorage` key `op_task_layout`, try/catch) |
| Avatar | `ui/Avatar.jsx` | Round initials; decorative (name always shown next to it) |
| PersonList | `ui/PersonList.jsx` | Initials + linked name + detail |
| Checkbox | `ui/Checkbox.jsx` | Real checkbox; checked = amber `fill` with a dark tick; `locked` + `lockedReason` (lock icon, amber when on); `changed` shows an amber dot |
| StatGrid | `ui/StatGrid.jsx` | Numbers with labels, the numbers in **monospace**; tiles have 12px corners; each number links to the list it counts; a tone colours only non-zero values. The whole tile is the click target (the link stretches over it), with a hover tint and the focus ring around the tile |
| InboxList, InboxItem | `ui/InboxList.jsx` | Clickable messages with an unread dot, bold title and a soft evergreen tint (the notification inbox) |
| FilterBar | `ui/FilterBar.jsx` | The filter row above a list or report: search, filters and actions on one wrapping line; on phones two filters per row and the search box across the whole row. `extra` goes under the row ("More filters", the chosen period, an error). Every list and report uses it |
| Board, BoardColumn, BoardCard | `ui/Board.jsx` | Columns side by side (tasks by status), 16px corners, cards 12px with a hover border; scrolls sideways inside itself on narrow screens; the board itself takes the keyboard focus, so it can be scrolled with the arrow keys |
| Tabs | `ui/Tabs.jsx` | Page-level tabs that are links (each tab has its own URL), e.g. My tasks / Team tasks / All tasks. Pills like the top bar: the current tab is amber (`bg-primary-soft text-primary`), the others have a thin border; 36px (44px on phones); scrolls sideways on narrow screens |
| TextAreaField | `ui/TextAreaField.jsx` | Multi-line text with the same label, hint and error wiring as TextField |
| TextButton | `ui/TextButton.jsx` | Small link-style action inside text ("Change") |
| TableGroupRow | `ui/Table.jsx` | Heading row grouping table rows |
| SortTh | `ui/Table.jsx` | Column header that sorts on the server; arrow + `aria-sort` (reports, RPT-002); the faint arrow brightens on hover |
| CountLink | `ui/Table.jsx` | A number that opens the records it counts (drill-down, D-80); 0 is plain text; red/amber tones; needs an `aria-label` |
| TrendBars | `ui/TrendBars.jsx` | Trend chart in the reference style (D-86), no chart library. `variant="bars"`: rounded slate-teal bars; `variant="line"`: a thin amber line with a soft fill and a dot per week. The highlighted week (`highlightKey`, by default the last week with a value) is amber. Each week writes its value (monospace) above and its label below, and is one link to its report; `max` for percentages; an empty week shows "—" (the line breaks), a zero gets a small mark. Place charts on `rounded-xl border bg-app bg-grid` (the grid texture) |
| ProgressBar | `ui/ProgressBar.jsx` | A thin slate-teal bar on a light track (e.g. a project's completion); decorative — the number is always written next to it |
| Illustration | `ui/Illustration.jsx` | The line-and-node drawing of the reference (part 6): four record nodes with status dots, dashed lines to an amber ring with the page’s icon in the middle. Only tokens, so it follows the theme. Decorative (`aria-hidden`): the text next to it always says what it means |
| EmptyState | `ui/EmptyState.jsx` | A list with nothing to show: the Illustration with the list’s icon on the grid texture (12px corners), a title, an explanation and an optional action. For full-width lists and reports; small home panels keep a one-line "No …" text |
| StatusMessage | `ui/StatusMessage.jsx` | A page-level message — page not found (with a monospace "404"), no access, the server cannot be reached: the Illustration, an `h1`, the explanation and an action. `fullPage` centres it on the grid outside the app (then `as="main"`) |
| AuthLayout | `features/auth/AuthLayout.jsx` | The signed-out pages (sign in, activate, forgot and reset password): a 16px card with a monospace breadcrumb ("olivepulse / sign in"); from 1024px the Illustration with a lock on the grid beside the form |
| Alert | `ui/Alert.jsx` | Inline message, 12px corners; tones error (`role="alert"`), success, warning, info. Always its own height (also inside the home grid). Every "Could not load …" message is an error Alert |
| Spinner, FullPageSpinner | `ui/Spinner.jsx` | Amber spinner with a text label (`role="status"`); a page that is still downloading shows it centred in the page area |
| Dialog | `ui/Dialog.jsx` | Native modal dialog, 16px corners, thin border, `bg-scrim/50` backdrop; rises in (180 ms) unless reduced motion; titles get unique ids (dialogs can stack) |
| Pagination, PageHeader, BackLink | `ui/*` | Pagination shows "Page 2 of 7" and the arrows only when there is more than one page |
| AppShell, TopBar, NavMenu, AccountMenu, MobileMenu, CommandPalette, NotificationBell, ThemeToggle, Brand | `layout/*` | See **Navigation** above |

## Built-in accessibility of the shared components (5D-2)

- **Dialog** starts in its first field (or an element with `data-autofocus`) and gives focus back to the button that opened it when it closes.
- **FilterSelect** links its hidden label by id: the name is the label only.
- **TrendBars** names each bar with its visible text; pass `labelPrefix` (e.g. "week of") for extra words for screen readers.
- **AppShell** moves focus to the page content after a page change (not after a filter change).
- Responsive grids start with `grid-cols-1`, so a wide child can never stretch the page on phones.

## Accessibility checklist for new screens

- Keyboard: every action reachable with Tab; visible focus ring (2px, amber `primary`).
- Touch: 44px targets on phones (built into the shared components).
- Motion: no essential animation; `prefers-reduced-motion` disables transitions and the pressed nudge.
- Text contrast ≥ 4.5:1; control borders ≥ 3:1 — use the tokens above.
- Errors use `role="alert"`; loading uses `role="status"` / `aria-busy`.

## Page and form layout (redesign, 25 Nov 2026)

- **Forms** (`<form className="op-form">`): full width. From 1280 px the cards sit two per row; the first card (the
  main content) always takes the whole row. The Save bar stays at the bottom of the screen.
- **Fields** inside a card: `FormGrid` (components/ui/FormGrid.jsx), or the class string
  `op-fields grid grid-cols-1 gap-x-4 gap-y-3 @xl:grid-cols-2 @4xl:grid-cols-3 @6xl:grid-cols-4`. Columns follow the
  **card's** width (every Panel body is a CSS container): 1 → 2 → 3 → 4. Text areas, checkboxes and file pickers are
  always full width; give other wide fields `col-span-full`.
- **Settings-style pages** (`op-page`): cards 1 per row on small screens, 2 from 1280 px, 3 from 1800 px. Alerts
  and anything that is not a card or a form take the whole row (or add `op-wide`).
- **View pages**: `DetailList` shows label-over-value tiles in 1–4 columns by card width; `wide: true` for long text.
- Never cap a page with `max-w-*`; let the grid use the space. Tables scroll sideways inside their card on phones.
