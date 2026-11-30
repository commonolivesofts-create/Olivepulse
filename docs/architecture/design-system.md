# OlivePulse design system — Stage 18 (Slate, Emerald & Indigo)

Direction: the **Stage 18** redesign, approved 30 November 2026. It replaces Stage 17 (Navy & Gold, cancelled) and
Grove (Stage 16). Plan, KPI data map and step history: [stage-18-plan.md](stage-18-plan.md). Done: 18A (tokens, motion
library, rules), 18B (shell: sidebar, header, workspace switch), 18C (fonts, cards, buttons, badges, tabs, tables), 18D (admin dashboards), 18E (Aurora Glass), 18F (refinement: rounder cards, soft shadows, pastel colours, floating sidebar), 18G (user panel, skeletons, dropdown), 18H (every page). Sections below that still describe Grove components are updated as each component is rebuilt in
18B–18E.

- **Source of truth:** tokens in [`client/src/styles/index.css`](../../client/src/styles/index.css); components in
  [`client/src/components/ui`](../../client/src/components/ui) and
  [`components/layout`](../../client/src/components/layout).
- **Live reference:** the Admin-only style guide at `/style-guide` (Admin module → System → Style guide, or Ctrl K
  “style”). It renders the real components and reads token values from the live CSS, for the theme on screen.
- **Rule for new screens:** build them from the shared components. Do not hand-style buttons, inputs, tables or panels
  inside a page, and never name a colour (no hex values, no `text-white`, no Tailwind palette colours): use the tokens
  below. If something is missing, add it to `components/ui` and show it in the style guide.

## Character

"Quiet chrome, high density" (in the spirit of Linear, Raycast, Stripe): neutral slate surfaces, hairline borders,
compact padding, no heavy shadows. The accent tells you where you are: **emerald/teal** in Task Operations,
**indigo/violet** in Attendance & HR, **cobalt** in the unified user panel. Status is always a translucent pill with a
1px border, never a solid block. Numbers use tabular figures so timers and columns never jitter.

## Themes (light and dark)

- The theme is the `data-theme` attribute on `<html>` (`light` or `dark`). `index.css` holds the light values in
  `@theme` and the dark values under `:root[data-theme='dark']`, with the **same token names**, so every utility
  (`bg-surface`, `text-ink` …) follows the theme by itself.
- **Choosing:** the sun/moon button in the header switches at once. Until a person chooses, the theme follows their
  system setting, live. The choice is saved in this browser only (`localStorage` key `op_theme`, in try/catch).
- **No flash:** `client/public/theme-init.js` sets `data-theme` before anything is drawn.
- **Tests:** `src/lib/theme.test.js`; the browser tests scan every main page in both themes
  (`e2e/tests/07-accessibility.spec.js`) and check the system default, the remembered choice and the no-flash start
  (`08-theme.spec.js`).

## Fonts (self-hosted)

| Use | Font | Package | Tailwind |
|---|---|---|---|
| Headings and all interface text | Inter (variable) | `@fontsource-variable/inter` | `font-sans` (default), `font-heading` |
| Codes (TSK-0001), times, money, numbers, `code`/`kbd` | JetBrains Mono (variable) | `@fontsource-variable/jetbrains-mono` | `font-mono` |

Stage 18C replaced Manrope and Spline Sans Mono. Inter uses its clearer letter shapes (`cv02 cv03 cv04 cv11`); `td`,
`dd`, `time` and `font-mono` use tabular figures.
Both are bundled with the app; there are no requests to outside font services.

**Type scale.** Screens name the kind of text, never a pixel size.

| Token | Size / line height | Use |
|---|---|---|
| `text-title` | 21 / 1.2, tracking −0.02em | Page titles (extra-bold, from `PageHeader`) |
| `text-headline` | 20 / 1.25 | Sign-in card title, a day's heading |
| `text-kpi` | 26 / 1.15 | KPI card numbers (tabular, `KpiCard`) |
| `text-figure` | 22 / 1.1 | Big numbers in counters (tabular) |
| `text-heading` | 16 / 1.35 | Dialog and empty-state titles, sub-menu module name |
| `text-body` | 14 / 1.5 | Default text |
| `text-small` | 13 / 1.45 | Field labels, table cells, panel titles (bold), secondary text |
| `text-caption` | 12 / 1.35 | Badges, help under choices, meta lines |
| `text-overline` | 11 / 1.3 | Table headers and section labels (bold, `uppercase tracking-wider`) |

## Colours

Values come from the Stage 18 brief **exactly**, including pairs below WCAG AA (see "Known contrast failures" in
[stage-18-plan.md](stage-18-plan.md), accepted by the product owner). Do not add new failing pairs.

| Token | Light | Dark | Use |
|---|---|---|---|
| `app` | `#F8FAFC` | `#090D16` | App background canvas |
| `surface` / `surface-alt` | `#FFFFFF` / `#F1F5F9` | `#0F172A` / `#1E293B` | Cards, tables, dialogs / hover rows, table headers, secondary panels |
| `raised` | `#FFFFFF` | `#0F172A` | Menus, command palette |
| `line` / `line-strong` | `#E2E8F0` / `#CBD5E1` | `#1E293B` / `#334155` | Hairlines / stronger dividers |
| `field` | `#64748B` | `#64748B` | Input and control borders (4.8 / 3.75:1, ≥ 3:1) |
| `ink` / `ink-muted` / `ink-faint` | `#0F172A` / `#475569` / `#94A3B8` | `#F8FAFC` / `#94A3B8` / `#64748B` | Headings and KPIs / labels and metadata / placeholders and timestamps |
| `primary` (+ `-hover`, `-press`, `-soft`) and `fill` | see workspace table | same | Links, icons, current item, focus ring / primary buttons |
| `on-fill` | `#FFFFFF` | `#FFFFFF` | Text on primary buttons |
| `grad-from` → `grad-to` | see workspace table | same | The workspace gradient (`bg-brand-gradient`, 135°) |
| `teal` / `teal-soft` | `#64748B` / `#F1F5F9` | `#94A3B8` / `#1E293B` | Slate: secondary data (chart bars, balances, progress) |
| `accent` | `#F59E0B` | `#FBBF24` | Small highlights only (the "changed" dot) — never text |
| `rail` / `on-rail` / `on-rail-muted` | `#0F172A` / `#F8FAFC` / `#94A3B8` | `#090D16` / same / same | The dark band (header, menu, app chooser) |
| `pulse` | workspace light accent | same | Accent marks on the dark band |
| `success` / `-text` | `#059669` | `#34D399` | Completed, on time, present |
| `warning` / `-text` | `#D97706` | `#FBBF24` | Late, due soon |
| `danger` / `-text` | `#DC2626` | `#F87171` | Overdue, absent, errors, destructive |
| `neutral-text` | `#475569` | `#CBD5E1` | Pending, in progress |
| `info` | `#2563EB` | `#60A5FA` | Information, holidays |
| `*-soft` / `*-line` | status colour at 10% / 20% | same | Pill background / pill border (success #10B981, warning #F59E0B, danger #EF4444, neutral #64748B, info #2563EB) |
| `paper` | `#FFFFFF` | `#FFFFFF` | Always white: only behind the two-step QR code |
| `scrim` | `#0F172A` | `#000000` | Dims the page behind dialogs (`bg-scrim/50`) |

**Workspace accents** (`data-workspace` on `<html>`, set by the AppShell from the Tasks/HRMS switch):

| Workspace | `primary` / `fill` | hover | press | soft (light / dark) | gradient | `pulse` |
|---|---|---|---|---|---|---|
| `tasks` (default) | `#059669` | `#047857` | `#065F46` | `#ECFDF5` / `#0D2E35` | `#059669 → #0D9488` | `#34D399` |
| `hr` | `#4F46E5` | `#4338CA` | `#3730A3` | `#EEF2FF` / `#1B1F4C` | `#4F46E5 → #7C3AED` | `#818CF8` |
| `user` | `#2563EB` | `#1D4ED8` | `#1E40AF` | `#EFF6FF` / `#13254D` | `#2563EB → #4F46E5` | `#60A5FA` |

The `hero-*` and `grad-violet/-cyan/-pink/-emerald/-orange` tokens remain only for older Home styles and are
removed as those components are rebuilt. Do not use them in new screens.

**Contrast rules:** never lower a text colour with opacity. Pills use the `*-text` shade on the `*-soft` tint with
a `*-line` border.

## Shape, size, motion

- **Radius:** controls (buttons, inputs, selects, menu links) `rounded-sm` 6px · cards and panels `rounded-xl` /
  `rounded-2xl` 8px · dialogs, drawers and the command palette `rounded-3xl` 8px (Stage 18) · **pills** (`rounded-full`) for
  badges, tags, filter pills, the search box and Segmented switches; initials are circles.
- **Exact sizes come from px tokens.** The root text size is 14px, so Tailwind's numbered sizes are 12.5% smaller than
  their usual px (`h-8` = 28px, `size-10` = 35px). Wherever a size is promised, use a token or an exact value:
  `h-control` 32px (buttons, inputs) · `h-item` 32px (tabs, sub-menu links) · `h-segment` 26px (Segmented buttons) ·
  `h-touch` / `size-touch` 44px (every tap target on phones, `max-sm:`) · `size-check` 20px (checkbox) · rail buttons
  40px · header 48px (56px on phones) · table rows 38px comfortable / 30px compact (44px on phones).
  `e2e/tests/11-sizes.spec.js` measures these on the style guide.
- **Motion (Stage 18):** Framer Motion (`framer-motion`) inside `MotionConfig reducedMotion="user"` in
  `main.jsx`, default spring stiffness 400 / damping 30: shared-element tab and switch indicators (`layoutId`),
  drawers, button press `whileTap={{ scale: 0.98 }}`, staggered list entrances and animated KPI numbers (added with
  the components in 18B). CSS state changes (hover, focus) keep one 150 ms curve. `prefers-reduced-motion` turns
  everything off.
- **Elevation:** resting surfaces have no shadow (Tailwind's shadow utilities are removed; `--op-elev` is `none` since 18A). Floating layers (menus,
  dialogs, the command palette) keep `op-float`.

## Icons (lucide-react)

`LucideProvider` in `App.jsx` sets **stroke 1.75** and **16px** for every icon. Sizes come from
[`iconSizes.js`](../../client/src/components/ui/iconSizes.js): `ICON.inline` 14 · `ICON.control` 16 (default) ·
`ICON.nav` 18 (rail and header buttons) · `ICON.feature` 20 (empty states, the menu button, the logo tile) ·
`ICON.hero` 28 (full-page messages). Icons sit **before** the label, with `aria-hidden="true"`; icon-only buttons need
a `label` (screen readers + tooltip).

## Navigation (Stage 18B)

- **Sidebar** (`layout/Sidebar.jsx`, navigation named "Main", from 1024px): 240px, the logo at the top, then the
  sections with **one level of single links** (icon + name, 32px). Section headings fold open and closed (buttons with
  `aria-expanded`); the section of the current page always opens. The current page — also on its sub-pages — has
  `aria-current="page"`, the accent colour and a sliding marker (Framer Motion `layoutId`). A button at the bottom
  collapses it to 60px icons (names stay as `aria-label` and tooltip). Both choices are remembered per browser
  (`olivepulse.sidebar.*`, in try/catch).
- **Which page goes where:** pages, permissions and `when` rules stay in `layout/navItems.js`; `layout/sidebar.js`
  only places each page in a section (Overview, My space, Work, People, Attendance, Shifts & devices, Leave &
  approvals, Payroll, Reports, Organisation, Setup, Administration). `sidebar.test.js` fails if a page is missing or
  placed twice. Account pages are in the account menu; Notifications is the bell.
- **Header** (`layout/Header.jsx`, 48px, 56px on phones): search with **Ctrl K** (⌘ K on a Mac), the
  **[ Task Operations | Attendance & HR ]** switch (`layout/WorkspaceSwitcher.jsx`, Admins with both apps; sliding
  gradient pill; switching changes the accent, the sidebar and opens the app's start page), theme switch, bell,
  account menu.
- **Command palette** (`layout/CommandPalette.jsx`): native modal dialog with a combobox and a listbox of the pages
  this person may open (each with its sidebar section) and quick actions (switch workspace, switch theme). ↑ ↓ move,
  Enter opens, Escape closes and gives the focus back.
- **Phones and small windows (< 1024px):** the header gets a ☰ button that opens the same sidebar as a slide-in
  native modal dialog (`MobileSidebar`); rows are 44px.
- **Skip to content** is the first link on every page; after a page change the focus moves to the page content.

## Every page (Stage 18H)

- **Signed-out pages** (`AuthLayout`): pastel aurora, a welcome panel (logo, headline, three feature cards) on wide
  screens and the form on a `glass` card with 20px corners. **App chooser:** the same aurora with two `glass lift` cards.
- **No hand-made boxes:** cards on pages use `glass` (with `lift` when clickable) and 16px corners; wide grids that
  scroll sideways (attendance month, schedule, leave calendar) sit in a `glass rounded-2xl` frame; repeated form
  blocks use `border-glass-line bg-surface-alt/40`. Dialogs and pickers float on `bg-raised` with `border-glass-line`.
- **`Segmented`:** the chosen option sits on a sliding white pill, like the workspace switch.

## Loading, dropdowns and the user panel (Stage 18G)

- **Skeletons everywhere:** `Spinner` now draws shimmering placeholder rows (icon box, two lines, a pill) with an
  sr-only "Loading…" in `role="status"`; `rows` sets how many. Every page that waits for data uses it. While a page's
  code downloads, the shell shows `PageSkeleton` (title, four cards, a list card). `FullPageSpinner` stays for app start.
- **Dropdown (`SelectMenu`):** a button (`role="combobox"`) showing the chosen option and a floating rounded list
  (`role="listbox"`, check on the chosen option, fade/scale in). Keyboard: Enter / Space / ↓ ↑ open, ↑ ↓ Home End move,
  Enter / Space choose, Escape closes, a letter jumps. A hidden native `<select>` keeps `name`, `value`, `required` and
  fires the normal change event, so forms, `onChange` and FormData are unchanged. `SelectField` and `FilterSelect`
  use it.
- **Unified user panel** (`features/home/UserDashboard.jsx`): for people without the workspace switch (cobalt accent).
  Hero → Attendance pulse + Urgent focus → KPIs → grouped tasks (Overdue / Today / Upcoming / No due date, inline Start
  / Complete through the normal task transition) beside recent attendance and leave balances.

## Refinement (Stage 18F)

- **Shape:** `rounded-sm` 8px controls · `rounded-xl` 12px small tiles · `rounded-2xl` 16px cards (Panel, Pane, KpiCard,
  attention cards) · `rounded-3xl` 20px dialogs, the hero and the sidebar.
- **Depth:** `glass` cards are bright (white 90% / slate 88%) with a hairline edge and three soft shadow layers;
  `lift` raises a clickable card 2px with a deeper shadow on hover (no movement with reduced motion).
- **Colour:** pastel washes `--color-pastel-1/2/3` per workspace (Tasks mint · sky · light teal, HR periwinkle ·
  lavender · blush, user light blue · periwinkle · mint) for the aurora and the light hero. Primary buttons are a
  solid `fill` with a soft shadow; KPI icon tiles are `primary-soft`; the workspace switch is a sliding white pill.
  Gradients remain only in thin chart lines and rings.
- **Sidebar:** floating 264px panel (76px collapsed), 8px from the window edge, 20px corners; links 36px with the icon
  in a 26px box (solid accent box on the current page, plus a light accent background that slides and a dot); the
  signed-in person's avatar, name and role at the bottom above the Collapse button.

## Aurora Glass (Stage 18E)

- **Surfaces:** `glass` (cards: Panel, Pane, KpiCard, StatGrid, attention cards) and `glass-strong` (sidebar, header) —
  see-through, blurred (18px), light top edge, soft depth. Tokens `--color-glass*` per theme; text always sits on a
  ≥ 62% opaque surface.
- **Aurora** (AppShell): three blurred clouds in `grad-from`, `grad-to` and `aurora-3` drifting slowly (26–38s) behind
  every page; strength per theme (`--color-aurora-strength`).
- **`DashboardHero`:** dark banner (rail colour) in both themes with its own aurora, dot grid, light sweep, rotating
  border, live clock, pulsing live dot, headline from real numbers, stat chips and a `ProgressRing`.
- **`KpiCard` v2:** `series` → `Sparkline` (draws itself, gradient area, end dot), `delta` → `DeltaChip` (green when the
  change is good: `goodWhen`), rotating gradient border on hover (`glow-border`).
- **Charts:** `bar-rise` columns (14-day attendance), `ring-fill`, `spark-draw`.
- **Stopping motion:** `prefers-reduced-motion` and **Pause animations** in Ctrl K (`lib/motion.js`, `data-motion="off"`
  on `<html>`, remembered per browser, applied by `public/theme-init.js`) stop every continuous effect (WCAG 2.2.2).

## Cards and effects (Stage 18C)

- **`Panel`** — the standard card: 8px corners, hairline border, icon in a tinted tile, fades in on scroll.
- **`KpiCard` / `KpiGrid`** — label, big tabular number that counts up (Framer Motion `animate`, aria-hidden; screen
  readers get the final value), icon tile (`brand` gradient or a status tint), hint line, optional breakdown, faint
  workspace glow (`kpi-mesh`), lifts 2px on hover. `value={null}` shows "—": never invent a number. `to` links the
  whole card to the list it counts.
- **`StatGrid`** — small number tiles, each its own card.
- **`AttentionStrip`** — "Needs your attention", the first block of every dashboard: one card per waiting thing with
  its count in the status colour, most urgent first (danger → warning → info), zero counts left out, "All clear" in
  green when empty; cards come in one after another.
- **Dashboard order (18D):** greeting → attention strip → 4 KPI cards → main view (work behind the numbers, wide; what
  is coming, narrow) → trends, teams, people and system. `Board` / `Pane` (features/home) are groups of cards.
- **Buttons** — primary uses the workspace gradient (`bg-brand-gradient`), every button presses to scale 0.98.
- **`Badge`** — the pill rule: `*-soft` tint, `*-line` 1px border, `*-text` colour, dot.
- **`Tabs`** — the accent underline slides to the current tab (`layoutId`).
- **Tables** — 40px rows (32px compact), header on `surface-alt`, hover row tint.
- **`scroll-reveal`** (CSS class) — fade and rise as an element scrolls into view; scroll-driven CSS, so no JavaScript
  and nothing hidden in browsers without support; off with reduced motion.

## Components

| Component | File | Notes |
|---|---|---|
| Button, LinkButton | `ui/Button.jsx`, `ui/LinkButton.jsx`, `ui/buttonStyles.js` | 7px corners, flat: `primary` (olive fill) / `secondary` (thin border) / `ghost` / `danger`. `icon`, `iconOnly` + `label` (square), `loading`, `disabled`. Hover darkens, pressed nudges 1px, olive focus ring |
| TextField, PasswordField, SelectField, FilterSelect, SearchInput, TextAreaField | `ui/*` | 7px corners, `field` border, olive focus ring (red with an error), no glow. SearchInput is a pill. Label, hint and error wired for screen readers |
| Checkbox, RadioCards, Segmented | `ui/*` | Real inputs/buttons; Segmented is a pill row with `aria-pressed` |
| Panel, DetailList | `ui/Panel.jsx` | 10px corners, thin border, no shadow; compact header (44px) with a small olive icon and a bold 13px title |
| Table, TableHead, Th, Tr, Td, SortTh, CountLink, CodeChip, TableGroupRow | `ui/Table.jsx` | Bold uppercase 11px header on `surface-alt`; rows 38px or 30px (`useTableDensity`), 44px on phones; hover tint. `maxHeight` (e.g. `max-h-[70vh]`) scrolls the table inside itself with a **sticky header**. `stack` turns rows into cards on phones (lists whose first column names the row). Hide optional columns by rendering `{isShown('key') && <Th>…}` |
| DensityToggle, ColumnChooser | `ui/TableTools.jsx` | Comfortable / Compact rows for every table (remembered per browser, `olivepulse.tableDensity`); a Columns menu of checkboxes. Place them at the right of a FilterBar |
| useColumnVisibility | `ui/columnVisibility.js` | Which optional columns a list shows, remembered per browser under `olivepulse.columns.<list>`; `required` columns are always shown |
| FilterBar, FilterPill | `ui/FilterBar.jsx`, `ui/FilterPill.jsx` | The filter row above a list; the filters that are on, as removable pills ("Role  Manager  ×") under it |
| Badge | `ui/Badge.jsx` | Status pill with a dot in the status colour (shape + colour); tones `success`, `warning`, `danger`, `info`, `primary`, `neutral` |
| Tag, CodeChip | `ui/Tag.jsx`, `ui/Table.jsx` | Monospace pills for short labels and record numbers |
| Tabs | `ui/Tabs.jsx` | Page tabs that are links: underline style, current tab bold with an olive line; 32px (44px on phones) |
| Dialog (and drawer) | `ui/Dialog.jsx` | Native modal dialog, 14px corners, `bg-scrim/50`. **`drawer`** makes it a full-height panel on the right (the Employees quick look). Starts in its first field; gives focus back to the opener |
| PulseStrip | `ui/PulseStrip.jsx` | **Grove signature.** One person's day: grey shift band, olive worked bar (amber when late), punch dots (red when a punch is missing). Times are minutes after midnight; overnight shifts pass `dayEnd` above 1440. `role="img"` with the facts in words. Used in the attendance register |
| EvidenceLine | `ui/EvidenceLine.jsx` | Where a finding comes from, in monospace, with an optional "See the rows" link. Every insight, briefing or forecast shows one |
| StatGrid | `ui/StatGrid.jsx` | Numbers with labels (monospace); each links to the list it counts; a tone colours only non-zero values |
| TrendBars, ComboChart, StackedBar, ProgressBar | `ui/*` | Charts without a library; bars in slate, the highlighted value olive; every point is a link to its report and its name contains its visible text |
| Avatar, PersonList | `ui/*` | Round initials (`sm`, `md`, `lg` 48px, `xl`); decorative |
| Alert, EmptyState, StatusMessage, Spinner, Skeleton, Illustration | `ui/*` | Messages, empty lists (line-and-node Illustration), page-level errors, loading |
| Board, InboxList, Attachments, PersonPicker, SearchSelect, Pagination, PageHeader, BackLink, TextButton | `ui/*` | As before; restyled by the tokens |
| AppShell, ModuleRail, SubNav, Header, BottomBar, MobileMenu, CommandPalette, AccountMenu, NavMenu, NotificationBell, ThemeToggle, AppSwitch, Brand | `layout/*` | See **Navigation** |

## Screen patterns

- **Home (16D):** greeting · for people who look after attendance: *Today in brief* (one sentence from today's numbers
  by a fixed template, with its EvidenceLine), today's counts, *Needs attention* (critical alerts → your approvals →
  other alerts → attendance gaps) and *Coming up* · *Your day* (daily update and rhythm) · the work boards. Real data
  only; nothing is predicted.
- **Lists (16E):** a Panel holding FilterBar (filters left, DensityToggle and ColumnChooser right) → FilterPills →
  a bar for chosen rows (`bg-primary-soft`) → the Table → Pagination. Quick looks open in a drawer.
- **Profiles (16E):** PageHeader, then an "At a glance" strip (avatar, status and role badges, a few key facts), then
  the detail panels.

## Built-in accessibility of the shared components

- **Dialog/drawer** starts in its first field (or `data-autofocus`) and gives focus back to its opener.
- **PulseStrip** says the day in words; **charts** name each point with its visible text; **chart week links** keep a
  space between label and value so the visible text matches the name.
- **Definition lists** contain only `<dt>`/`<dd>` (icons go inside the `<dt>`).
- **AppShell** moves focus to the page content after a page change.
- Responsive grids start with `grid-cols-1`, so a wide child can never stretch the page on phones.

## Accessibility checklist for new screens

- Keyboard: every action reachable with Tab; visible 2px olive focus ring.
- Touch: 44px targets on phones (built into the shared components).
- Motion: no essential animation; reduced motion disables everything.
- Text contrast ≥ 4.5:1 and control borders ≥ 3:1 — use the tokens, never opacity on text.
- A control's accessible name contains its visible text (WCAG 2.5.3).
- Errors use `role="alert"`; loading uses `role="status"` / `aria-busy`.

## Page and form layout

- **Forms** (`<form className="op-form">`): full width; from 1280px the cards sit two per row, the first card takes the
  whole row; the Save bar stays at the bottom of the screen.
- **Fields** inside a card: `FormGrid`, columns follow the card's width (1 → 2 → 3 → 4).
- **Settings-style pages** (`op-page`): cards 1 per row on small screens, 2 from 1280px, 3 from 1800px.
- **View pages:** `DetailList` shows label-over-value tiles in 1–4 columns by card width; `wide: true` for long text.
- Never cap a page with `max-w-*`. Tables scroll sideways inside their card on phones.
