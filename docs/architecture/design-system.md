# OlivePulse design system — Stage 20 "Olive Pulse v2"

Approved 7 December 2026; replaces Stage 19 "Pastel Aurora" (and Stage 18 before it). Source design: the mockup
`HR and Task Management System/Olive Pulse v2.dc.html`. Plan and step history (20A–20Z): [stage-20-plan.md](stage-20-plan.md).

- **Source of truth:** colour tokens in [`client/src/lib/themes.js`](../../client/src/lib/themes.js) (dark and light,
  per workspace accent) with first-paint fallbacks, shape, type and motion in
  [`client/src/styles/index.css`](../../client/src/styles/index.css); components in
  [`client/src/components/ui`](../../client/src/components/ui) and [`components/layout`](../../client/src/components/layout).
- **Live reference:** the Admin-only style guide at `/style-guide` (Ctrl K "style"). It renders the real components
  and reads token values from the live CSS — switch dark / light and the workspace to see every set.
- **Rule for new screens:** build them from the shared components. Do not hand-style buttons, inputs, tables or panels
  inside a page, and never name a colour (no hex values, no `text-white`, no Tailwind palette colours): use the
  tokens. If something is missing, add it to `components/ui` and show it in the style guide.

## Character

Dark first, calm and dense: charcoal page, flat panels with hairline borders and a deep soft shadow, big confident
numbers in Bricolage Grotesque, small mono uppercase labels. Colour means something: the **workspace accent** (lime
in Attendance & HR, violet in Task Operations) marks where you are and the main action; status colours mark state.
Status is a pill with a hairline border and a dot, never a solid block. Numbers use tabular figures.

## Modes and accents

- **Dark** (default) and **light**, chosen with the sun/moon button in the header, remembered per browser
  (`localStorage` `op_mode`; the full token set is saved as `op_theme_set` for the no-flash start in
  `client/public/theme-init.js`). Dark sets `data-theme="dark"`, light `data-theme="light"` on `<html>`.
- **Accent** follows the header's workspace switch (`data-app` on `<html>`): `hrms` = lime `#B3EE55`, `tasks` =
  violet `#C4ACFF` as fills (with dark text `#0F190C` on them); as text the accent is `#B3EE55` / `#CAB4FF` in dark
  and `#2E5F00` / `#6346A3` in light.
- `lib/brand.js` paints the tokens on `<html>` (`initTheme`, `setColourMode`, `toggleColourMode`, `setThemeApp`).
  There are no personal themes and no company colour any more.
- **Checked:** `lib/themes.test.js` tests all four combinations for WCAG 2.2 AA (text ≥ 4.5:1 on every surface,
  ink ≥ 7:1, control borders ≥ 3:1, text on the accent fill, and every badge colour on its tint over every surface). Do not add new failing pairs.

## Colours (tokens)

| Token | Dark | Light | Use |
|---|---|---|---|
| `app` | `#0D0E11` | `#F1F0EB` | Page |
| `surface` / `surface-alt` / `raised` | `#16171A` / `#202226` / `#1B1C20` | `#FEFDFC` / `#EBE9E4` / `#FFFFFF` | Panels / inputs, hover rows, icon tiles / menus |
| `line` / `line-strong` | `#24262A` / `#313337` | `#DCDBD6` / `#CCCAC5` | Hairlines / strong hairlines, outlined buttons |
| `ink` / `ink-muted` / `ink-faint` | `#F4F5F8` / `#A8ABB1` / `#8A8D93` | `#16181D` / `#52555B` / `#606369` | Text / labels / eyebrows, placeholders |
| `primary` (+ `-hover`, `-press`, `-soft`) | accent text | accent text | Links, current tab icon, focus ring |
| `fill` (+ `-hover`, `-press`), `on-fill` | accent fill, dark text | same | Primary buttons, hero tile, tab underline, checked boxes |
| `success` / `warning` / `danger` / `info` (dots, bars, borders) | `#5FD37F` / `#F9BB51` / `#FD7273` / `#71C1F7` | `#18703A` / `#8F5600` / `#B42A29` / `#1666AA` | Status colour |
| `success-text` / `warning-text` / `danger-text` / `info` (text) | `#5FD37F` / `#F9BB51` / `#FF9494` / `#71C1F7` | `#125E2F` / `#764700` / `#9C2322` / `#104F86` | Status text: AA on every surface and on its own 12–18% tint (badges, tiles) |
| `neutral-text` / `-soft` / `-line` | muted | muted | Pending, in progress |
| `chart-*`, `chart-track` | status colours, `surface-alt` | same | Chart series |
| `scrim` | `#000000` | `#121418` | Behind dialogs (`bg-scrim/50`) |
| `paper` | `#FFFFFF` | `#FFFFFF` | Only behind the two-step QR code |

Older token names (`glass*`, `pastel-*`, `side-*`, `hero-*`, `grad-*`) still exist so older styles keep working;
they map to the flat panel colours. Do not use them in new screens.

## Fonts (self-hosted)

| Use | Font | Package | Tailwind |
|---|---|---|---|
| Interface text | Geist (variable) | `@fontsource-variable/geist` | `font-sans` (default) |
| Headings, page titles, big numbers | Bricolage Grotesque (variable, opsz) | `@fontsource-variable/bricolage-grotesque` | `font-heading` |
| Codes (TSK-0001), times, eyebrows, table headers | Geist Mono (variable) | `@fontsource-variable/geist-mono` | `font-mono` |

Page titles: Bricolage 700, 24–32px (`clamp`), tracking −0.035em. KPI numbers 44px, hero number 60px, tracking
−0.04em. Eyebrows and table headers: Geist Mono 10.5–11px, uppercase, tracking 0.1em, `ink-faint`. Panel titles:
Geist 600 15px with a 12.5px muted description. `td`, `dd`, `time` and `font-mono` use tabular figures; add
`tabular-nums` to every timer, KPI and number column.

## Icons (Material Symbols Rounded)

- `<Icon name="fingerprint" size={20} fill={false} label? />` (`ui/Icon.jsx`). Decorative unless `label` is given.
  The glyph is drawn by CSS from `data-icon`, so the name never becomes page text.
- `icon` props on Button, LinkButton, Panel, KpiCard, Segmented take a symbol name (`icon="add"`) or a named icon
  component from `ui/symbols.jsx` (`import { Plus } from '…/ui/symbols.jsx'`; same names the app used before).
- Sizes: `ICON` in `ui/iconSizes.js` (14 / 16 default / 18 / 20 / 28); header buttons 20, icon tiles 18.
- **The font is a subset** (`src/assets/fonts/material-symbols-rounded-subset.woff2`, ~245 KB, list in `icons.txt`).
  A new icon name makes `src/styles/icons.test.js` fail until the font is rebuilt: see
  [`client/scripts/subset-icons.md`](../../client/scripts/subset-icons.md).

## Shape, size, motion

- **Radius:** controls 10px (`rounded-sm`/`-md`) · small cards 12–14px (`rounded-lg`/`-xl`) · panels, KPI cards and
  the hero 20px (`rounded-2xl`) · dialogs 22px (`rounded-3xl`) · pills and initials round.
- **Sizes:** the root text size is 14px, so use the px tokens: `h-control` 34px (buttons, inputs) · header buttons
  40px · `h-touch` 44px on phones (`max-sm:`) · `size-check` 20px · table rows 48 / 32px.
- **Panels:** `border-line bg-surface` with `shadow-[0_14px_34px_-22px_var(--color-glass-shadow)]`; the border
  brightens to `line-strong` on hover. No glass blur except the header.
- **Motion:** Framer Motion inside `MotionConfig reducedMotion="user"` (spring 400 / 30): the sliding tab underline,
  the workspace pill (CSS, small overshoot), animated numbers, chart drawing, rise-in entrances, the logo pulse and
  the sun/moon pop. Buttons lift 1px on hover and press to 0.98. Everything stops with reduced motion and with
  "Pause animations" (Ctrl K, `data-motion="off"`).

## Buttons

| Variant | Look | Use |
|---|---|---|
| `primary` | accent fill, dark text | Save, submit, approve — the action of a form or dialog |
| `ink` | ink fill, page-coloured text | The page's main call to action in the PageHeader ("New task", "New employee") |
| `secondary` | transparent, `line-strong` border | Other actions |
| `ghost` | text only | Close, small inline actions |
| `danger` | outlined, red text | Destructive actions |

## Layout and navigation

- **Header** (`layout/Header.jsx`): sticky, frosted, full width with a hairline; content centred at most 1560px.
  Row 1: ☰ (below 1024px) · logo (accent tile with a pulsing dot, "Olive**Pulse**") · the workspace switch in the
  middle (`WorkspaceSwitcher`: Attendance & HR / Task Operations, sliding accent pill, Alt+1 / Alt+2) · search
  (Ctrl K) · sun/moon · bell · round avatar (account menu; name and role in its tooltip and menu). Row 2 (from
  1024px): `TopNav` underlined tabs with icons; the HR entity switch at its right in Attendance & HR.
- **Menus:** pages, permissions and `when` rules in `navItems.js`; sections and menus in `sidebar.js`
  (`sidebar.test.js` fails if a page is missing or placed twice). Below 1024px ☰ opens `MobileMenu` (the
  `Sidebar` in a modal dialog, 44px rows).
- **Page content:** centred, at most 1560px (`AppShell`), 28px side padding (16px on phones).
- **Command palette** (Ctrl K): pages, switch workspace, pause animations. **Skip to content** is the first link;
  after a page change the focus moves to the page content.

## Components

| Component | File | Notes |
|---|---|---|
| PageHeader | `ui/PageHeader.jsx` | Mono eyebrow, Bricolage title, optional `scope` pill (accent dot), description, actions (bottom-aligned) |
| HeroStat, HeroKpiRow | `ui/HeroStat.jsx` | Dashboard headline tile on the accent: label + chip, 60px number (`/ total`), segmented bar, legend. Row = hero 1.35fr + three cards |
| KpiCard, KpiGrid, DeltaChip, AnimatedNumber | `ui/KpiCard.jsx` | Icon tile + label, 44px number, hint, optional sparkline and change chip; `to` links the card |
| Panel, DetailList | `ui/Panel.jsx` | Flat 20px panel; title 15px, optional icon tile |
| Button, LinkButton | `ui/Button.jsx`, `ui/LinkButton.jsx`, `ui/buttonStyles.js` | See **Buttons**. `icon`, `iconOnly` + `label`, `loading`, `disabled` |
| TextField, PasswordField, SelectField, FilterSelect, SearchInput, TextAreaField | `ui/*` | 34px, 10px corners, `surface-alt` fill, `field` border, accent focus ring; muted 12.5px labels |
| Checkbox, RadioCards, Segmented | `ui/*` | Segmented: panel box, the chosen option an ink pill |
| Tabs | `ui/Tabs.jsx` | Underlined tabs on a hairline; 2px accent line slides to the current tab |
| Table (+ Th, Tr, Td, SortTh, CountLink, CodeChip, TableGroupRow), DensityToggle, ColumnChooser | `ui/Table.jsx`, `ui/TableTools.jsx` | Mono uppercase headers on a hairline, faint row lines, `surface-alt` hover; sticky header with `maxHeight`; `stack` turns rows into cards on phones |
| Badge, Tag | `ui/Badge.jsx`, `ui/Tag.jsx` | Pills with a hairline and dot / mono pills |
| Dialog (and drawer) | `ui/Dialog.jsx` | Native modal, 22px corners, Bricolage title; starts in its first field and returns focus |
| DashboardHero | `ui/DashboardHero.jsx` | The employee home's greeting panel (mono live line, Bricolage greeting, ring) |
| Charts: TrendBars, ComboChart, AreaChart, DonutChart, StackedBar, ProgressBar, ProgressRing, Sparkline | `ui/*` | No chart library; every point links to its report |
| Alert, EmptyState, StatusMessage, Spinner, Skeleton | `ui/*` | Messages and loading (skeletons, never spinners for page loads) |
| SelectMenu / FilterSelect / SearchSelect | `ui/*` | Never a bare `<select>`; lists float in a portal (`ui/floating.js`) |
| MasterDetail, MasterTabs, MasterRow, DetailHead, DetailStats, DetailSection, CoverageBars, DetailNote, DecisionBar, DetailEmpty | `ui/MasterDetail.jsx` | Stage 21C list + detail pattern (mockup "Leave & approvals"): tabs with counts, rows with avatar / name / line / status pill (chosen row: accent edge + tint), detail pane with stat tiles, mono labels, coverage bars, notes and the 46px Decline / Approve bar. Use it for every "look at one, act on it" list |
| RosterGrid (+ `rosterKinds.js`) | `ui/RosterGrid.jsx` | Stage 21D roster (mockup "Roster & attendance"): people × days table, ‹ › month navigation in the title, legend, today in the accent, 34px cells by kind (present / late with the check-in time, leave, waiting leave, absent, missing, to check, scheduled with the shift code, temporary, off, holiday), Coverage row, scrollable with the keyboard. Use it for every people-by-day calendar |
| SettingsLayout, SettingsSection, SettingRow | `ui/SettingsLayout.jsx` | Stage 21F settings pages (mockup "Settings"): a 214px sticky section menu that follows the scroll (chips on phones) and the sections on the right; each section is an anchor with a heading and a size container |
| Switch | `ui/Switch.jsx` | Stage 21F on/off setting (`role="switch"`), 44 × 26 track in the accent; label + description; optional icon tile. Use instead of a Yes / No select |
| RangeField | `ui/RangeField.jsx` | Stage 21F slider with the value in a mono pill (grace periods); the range grows to fit a saved value |
| Board, BoardColumn, BoardCard | `ui/Board.jsx` | Stage 21G (mockup "Sprint board"): columns without a box (status dot via `dot`, name, mono count), cards as flat 14px panels that lift on hover and rise in (`index` staggers) |
| PersonCell | `ui/PersonCell.jsx` | Stage 21H: a person in a list — avatar, name (link with `to`), mono second line (code, e-mail, role); muted when inactive. Use in every column that names a person |
| Icon, symbols, renderIcon | `ui/Icon.jsx`, `ui/symbols.jsx`, `ui/renderIcon.jsx` | See **Icons** |

## Built-in accessibility of the shared components

- **Dialog/drawer** starts in its first field (or `data-autofocus`) and gives focus back to its opener.
- **Charts** name each point with its visible text; the hero and KPI numbers give screen readers the final value.
- **Definition lists** contain only `<dt>`/`<dd>`.
- **AppShell** moves focus to the page content after a page change.
- Responsive grids start with `grid-cols-1`, so a wide child can never stretch the page on phones.

## Accessibility checklist for new screens

- Keyboard: every action reachable with Tab; visible 2px focus ring in the accent.
- Touch: 44px targets on phones (built into the shared components).
- Motion: no essential animation; reduced motion and "Pause animations" stop everything.
- Text contrast ≥ 4.5:1 and control borders ≥ 3:1 in both modes and both accents — use the tokens, never opacity on text.
- A control's accessible name contains its visible text (WCAG 2.5.3).
- Errors use `role="alert"`; loading uses `role="status"` / `aria-busy`.

## Page and form layout

- **Forms** (`<form className="op-form">`): from 1280px the cards sit two per row, the first takes the whole row; the
  Save bar stays at the bottom of the screen.
- **Fields** inside a card: `FormGrid`, columns follow the card's width (1 → 2 → 3 → 4).
- **Dashboards:** PageHeader → HeroKpiRow → detail cards in a 2 : 1 grid (1 column below 1280px).
- **View pages:** `DetailList` label-over-value tiles in 1–4 columns by card width; `wide: true` for long text.
- Tables scroll sideways inside their card on phones.
