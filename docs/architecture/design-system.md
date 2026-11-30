# OlivePulse design system — Grove

Direction: **Grove** (Stage 16), approved 30 November 2026. It replaces Amendment 7.2-B (Stage 5G, the pill top bar
with an amber/blue accent). Plan and stage history: [grove-redesign-plan.md](grove-redesign-plan.md). Stages 16A
(tokens, fonts), 16B (shell), 16C (shared components), 16D (Home), 16E (key screens) and 16F (sweep, docs) are done.

- **Source of truth:** tokens in [`client/src/styles/index.css`](../../client/src/styles/index.css); components in
  [`client/src/components/ui`](../../client/src/components/ui) and
  [`components/layout`](../../client/src/components/layout).
- **Live reference:** the Admin-only style guide at `/style-guide` (Admin module → System → Style guide, or Ctrl K
  “style”). It renders the real components and reads token values from the live CSS, for the theme on screen.
- **Rule for new screens:** build them from the shared components. Do not hand-style buttons, inputs, tables or panels
  inside a page, and never name a colour (no hex values, no `text-white`, no Tailwind palette colours): use the tokens
  below. If something is missing, add it to `components/ui` and show it in the style guide.

## Character

Olive for the name, a pulse for the working day. Flat and calm: thin borders, no shadows on resting surfaces, no
gradients, no grid texture, no decorative motion. One accent (olive, lime in the dark theme) with slate for secondary
data. The signature is the **pulse strip** — a person's day drawn from real punches — not decoration.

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
| Headings and all interface text | Manrope (variable) | `@fontsource-variable/manrope` | `font-sans` (default), `font-heading` |
| Codes (TSK-0001), times, money, numbers, `code`/`kbd` | Spline Sans Mono (variable) | `@fontsource-variable/spline-sans-mono` | `font-mono` |

Both are bundled with the app; there are no requests to outside font services.

**Type scale.** Screens name the kind of text, never a pixel size.

| Token | Size / line height | Use |
|---|---|---|
| `text-title` | 21 / 1.2, tracking −0.02em | Page titles (extra-bold, from `PageHeader`) |
| `text-headline` | 20 / 1.25 | Sign-in card title, a day's heading |
| `text-figure` | 22 / 1.1 | Big numbers in counters (tabular) |
| `text-heading` | 16 / 1.35 | Dialog and empty-state titles, sub-menu module name |
| `text-body` | 14 / 1.5 | Default text |
| `text-small` | 13 / 1.45 | Field labels, table cells, panel titles (bold), secondary text |
| `text-caption` | 12 / 1.35 | Badges, help under choices, meta lines |
| `text-overline` | 11 / 1.3 | Table headers and section labels (bold, `uppercase tracking-wider`) |

## Colours

| Token | Light | Dark | Use |
|---|---|---|---|
| `app` | `#F1F2EC` | `#10120C` | Page background |
| `surface` / `surface-alt` | `#FBFBF8` / `#E7E9DF` | `#171A11` / `#1F2318` | Panels, tables, dialogs / table headers, hover rows |
| `raised` | `#FBFBF8` | `#1C2015` | Menus, command palette |
| `line` / `line-strong` | `#D7DACD` / `#C3C7B6` | `#2F3426` / `#40463A` | Dividers |
| `field` | `#767B66` | `#80876F` | Input and control borders (≥ 4.2:1, WCAG 1.4.11) |
| `ink` / `ink-muted` | `#1A1D13` / `#555A48` | `#ECEEE3` / `#A2A791` | Text / secondary text |
| `primary` (+ `-hover`, `-press`) | `#4C6A1C` | `#A8C84A` | **Olive as text:** links, icons, the current item, the focus ring |
| `primary-soft` | `#E3EAD0` | `#273118` | Current item, briefing and selection backgrounds, initials |
| `fill` (+ `-hover`, `-press`) / `on-fill` | `#4C6A1C` / `#FFFFFF` | `#A8C84A` / `#141A07` | Primary buttons, a checked box |
| `accent` | `#7F9E2C` | `#A8C84A` | Small highlights only (the "changed" dot) — never text |
| `teal` / `teal-soft` | `#3C6884` / `#DFE9EF` | `#83B0CC` / `#16242D` | **Slate:** secondary data (normal chart bars, balances, progress) |
| `rail` / `on-rail` / `on-rail-muted` | `#1A1D13` / `#F1F2EC` / `#B4B8A6` | `#0A0B07` / `#ECEEE3` / `#A2A791` | The module rail (dark in both themes) |
| `pulse` | `#A8C84A` | `#A8C84A` | The current-module mark and the logo tile, on the rail only |
| `success` / `-text` / `-soft` | `#2F7A45` / `#276A3B` / `#E1EFE3` | `#73C48B` / same / `#16291B` | Present, approved, active |
| `warning` / `-text` / `-soft` | `#9C5A10` / `#874C0B` / `#F6E9D6` | `#E2A456` / same / `#352711` | Late, pending, due |
| `danger` / `-text` / `-soft` / `-tint` | `#AD3B30` / `#9A3329` / `#F6E3E0` / `#EFD0CB` | `#EE8A7E` / same / `#381B17` / `#4A221D` | Absent, missing punch, errors, destructive |
| `info` / `-soft` | `#30566F` / `#DFE9EF` | `#83B0CC` / `#16242D` | Information, holidays |
| `paper` | `#FFFFFF` | `#FFFFFF` | Always white: only behind the two-step QR code |
| `scrim` | `#1A1D13` | `#000000` | Dims the page behind dialogs (`bg-scrim/50`) |

The `hero-*` and `grad-*` tokens remain only for the Home KPI tiles (`op-tone-*`); they map to Grove colours. Do not
use them in new screens.

**Contrast (WCAG AA, measured for both themes, light / dark):** text on the page 15.2 / 16.1:1; secondary text on the
page 6.3 / 7.6:1 and on a table header 5.8 / 6.5:1; olive links on a panel 6.0 / 9.2:1; the current item 5.0 / 7.2:1;
primary button text 6.2 / 9.3:1; status badges ≥ 5.5 / 6.4:1; info on its soft background 6.3 / 6.8:1; input borders
4.2 / 4.7:1; rail text 15:1, muted rail text 8.6:1.

**Contrast rules:** small text on a `*-soft` background uses the `*-text` shade. Never lower a text colour with
opacity (the weekday letters on the Home day tiles failed that way in Stage 16D).

## Shape, size, motion

- **Radius:** controls (buttons, inputs, selects, menu links) `rounded-sm` 7px · cards and panels `rounded-xl` /
  `rounded-2xl` 10px · dialogs, drawers and the command palette `rounded-3xl` 14px · **pills** (`rounded-full`) for
  badges, tags, filter pills, the search box and Segmented switches; initials are circles.
- **Exact sizes come from px tokens.** The root text size is 14px, so Tailwind's numbered sizes are 12.5% smaller than
  their usual px (`h-8` = 28px, `size-10` = 35px). Wherever a size is promised, use a token or an exact value:
  `h-control` 32px (buttons, inputs) · `h-item` 32px (tabs, sub-menu links) · `h-segment` 26px (Segmented buttons) ·
  `h-touch` / `size-touch` 44px (every tap target on phones, `max-sm:`) · `size-check` 20px (checkbox) · rail buttons
  40px · header 48px (56px on phones) · table rows 38px comfortable / 30px compact (44px on phones).
  `e2e/tests/11-sizes.spec.js` measures these on the style guide.
- **Motion:** state changes (hover, focus, press) use one 150 ms curve. Only menus, dialogs and loading skeletons
  animate; there are no entrance, hover-lift or ambient animations. `prefers-reduced-motion` turns everything off.
- **Elevation:** resting surfaces have no shadow (Tailwind's shadow utilities are removed). Floating layers (menus,
  dialogs, the command palette) keep `op-float`.

## Icons (lucide-react)

`LucideProvider` in `App.jsx` sets **stroke 1.75** and **16px** for every icon. Sizes come from
[`iconSizes.js`](../../client/src/components/ui/iconSizes.js): `ICON.inline` 14 · `ICON.control` 16 (default) ·
`ICON.nav` 18 (rail and header buttons) · `ICON.feature` 20 (empty states, the menu button, the logo tile) ·
`ICON.hero` 28 (full-page messages). Icons sit **before** the label, with `aria-hidden="true"`; icon-only buttons need
a `label` (screen readers + tooltip).

## Navigation (Stage 16B)

- **Module rail** (`layout/ModuleRail.jsx`, from 1024px): the lime logo tile (link to Home) and one 40px button per
  module the person can open — Home, Work, People, Time, Leave and requests, Payroll, Reports, Admin. A button opens
  the module's first page; the current module has `aria-current="true"` and the lime mark.
- **Sub-menu** (`layout/SubNav.jsx`, navigation named "Main"): the module name and only that module's pages, in
  sections. The current page — also on its sub-pages — is olive (`aria-current="page"`). Admins with both apps get the
  **Tasks | HRMS** switch at the bottom.
- **Which page goes where:** pages, permissions and `when` rules stay in `layout/navItems.js`; `layout/modules.js`
  only places each page in a module and section. `modules.test.js` fails if a page is missing or placed twice.
  Account pages and Notifications show a "My account" sub-menu.
- **Header** (`layout/Header.jsx`, 48px): search with **Ctrl K** (⌘ K on a Mac), theme switch, bell, account menu.
- **Command palette** (`layout/CommandPalette.jsx`): native modal dialog with a combobox and a listbox ("Pages") of
  the pages this person may open. ↑ ↓ move, Enter opens, Escape closes and gives the focus back.
- **Phones and small windows (< 1024px):** a header with the logo, bell and menu button, and a tab bar at the bottom
  (`layout/BottomBar.jsx`: the first four modules and **More**). The full menu (`layout/MobileMenu.jsx`, a native
  modal dialog) lists every module with its sections, then My account and Sign out; rows are 44px.
- **Skip to content** is the first link on every page; after a page change the focus moves to the page content.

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
