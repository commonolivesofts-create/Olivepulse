# Grove redesign — implementation plan (Stage 16)

Approved direction: **Concept C · Grove** (30 Nov 2026), with Concept A's table density and Concept B's
evidence line under insights. Prototype: https://claude.ai/artifact/2h4uVn6b6D69WLN9pEqYmZ (demonstration data only).

This plan **replaces Amendment 7.2-B** (pill top bar, blue accent, Geist, Talent-style motion layer) once the
plan is approved. Routes, permissions, APIs, business logic and the database stay exactly as they are in
Stages 16A–16F. AI features that need backend work are in 16G and need separate approval.

**Status (30 Nov 2026):** 16A–16F done. 16G (AI layer) approved in principle, including the `insights` table and an
external AI provider; not started. Not done in 16E and left for later: the Leave approvals split view with a team
calendar (needs a team-calendar API on that page). The written reference is
[design-system.md](design-system.md).

## 1. Design system (final)

### Colour tokens (client/src/styles/index.css — same token names where they exist)

| Token | Light | Dark | Use |
|---|---|---|---|
| `--color-app` | `#f1f2ec` | `#10120c` | Page |
| `--color-surface` | `#fbfbf8` | `#171a11` | Panels, tables, dialogs |
| `--color-surface-alt` | `#e7e9df` | `#1f2318` | Table headers, hover rows |
| `--color-raised` | `#fbfbf8` | `#1f2318` | Menus, command palette |
| `--color-line` | `#d7dacd` | `#2f3426` | Hairlines |
| `--color-line-strong` | `#c3c7b6` | `#40463a` | Stronger dividers |
| `--color-field` | `#7a7f6a` | `#7f8670` | Input borders (≥ 3:1) |
| `--color-ink` | `#1a1d13` | `#eceee3` | Text |
| `--color-ink-muted` | `#555a48` | `#a2a791` | Secondary text |
| `--color-primary` | `#4c6a1c` | `#a8c84a` | Olive: links, active item, focus |
| `--color-primary-soft` | `#e3ead0` | `#273118` | Active item background |
| `--color-fill` / `--color-on-fill` | `#4c6a1c` / `#ffffff` | `#a8c84a` / `#141a07` | Primary buttons |
| `--color-pulse` (new) | `#a8c84a` | `#a8c84a` | Pulse marks on the dark rail only |
| `--color-rail` / `--color-on-rail` (new) | `#1a1d13` / `#f1f2ec` | `#0a0b07` / `#eceee3` | Module rail |
| `--color-teal` → renamed use: secondary data | `#3c6884` | `#83b0cc` | Normal chart bars, balances |
| success / warning / danger / info | `#2f7a45` `#9c5a10` `#ad3b30` `#3c6884` | `#73c48b` `#e2a456` `#ee8a7e` `#83b0cc` | Status, each with a `-soft` and `-text` |
| `--color-forecast` (new) | `#a86c14` | `#e2aa4c` | Forecasts only (dashed borders) |

Removed: `hero-*`, `grad-*` gradient tokens, aurora and rotating-border styles. Every pair is re-measured for
WCAG 2.2 AA in both themes before 16A is finished; values may shift slightly to pass.

### Typography

- Body and headings: **Manrope Variable** (`@fontsource-variable/manrope` 5.3.0). Body 13px / 1.45, labels 11px
  uppercase +0.06em, section titles 13px 600, page titles 21px 800 −0.02em.
- Codes, times, money, KPIs: **Spline Sans Mono Variable** (`@fontsource-variable/spline-sans-mono` 5.3.0), tabular numbers.
- Replaces the two Geist packages.

### Shape, density, motion

- Radius: controls 7px, cards 10px, dialogs/drawers 14px, filters and tags pills. Thin borders, no shadows except
  floating menus and dialogs.
- Controls 30–32px high; table rows 30px (compact) or 38px (comfortable), chosen per user.
- Motion: menu/dialog fade 120–160ms only. All other motion layers are removed. Reduced motion = none.
- Grid texture removed; the line-and-node illustrations stay (recoloured).

## 2. Shell and navigation

- **Module rail** (60px, dark): Home, People, Time, Leave and requests, Payroll, Reports, Admin. Tasks app keeps
  its own modules (Home, Tasks, Daily updates, Projects) — the Tasks/HRMS switch stays.
- **Sub-nav** (196px): pages of the current module only, grouped; counts for pages with waiting work; entity
  switcher and app switch at the bottom. Collapsible; hidden below 1024px (rail only); phones get a bottom tab bar
  + sheet menu.
- **Header** (48px): search / Ctrl K, live “people in today” pulse (only for users with `attendance.view_team`),
  notifications, account, theme switch.
- `navItems.js` keeps every route and every `permission` / `when` rule; only the grouping changes (mapping in
  the prototype, screen 02). `navItems.test.js` is extended so no page is lost.

## 3. Stages (stop and test after each)

| Stage | What | Main files |
|---|---|---|
| **16A Tokens and fonts** | New tokens both themes, fonts, remove gradients/motion layer; app keeps today’s layout but in Grove colours | `styles/index.css`, `main.jsx`, `package.json`, `public/theme-init.js` (check only) |
| **16B Shell** | Module rail, sub-nav, header, mobile tab bar; regroup menu | `components/layout/*` (AppShell, TopBar→Header, NavMenu→ModuleRail + SubNav, MobileMenu, Brand, AppSwitch, navItems.js + test) |
| **16C Shared components** | Restyle Button, Tag, Badge, Panel, Table (density, sticky header, column chooser), FilterBar (pills), Tabs, Dialog, new `Drawer`, new `PulseStrip`, `EvidenceLine` | `components/ui/*`, style guide page |
| **16D Home** | New Home without hero/aurora: KPI strip, briefing built from existing dashboard API, needs-attention list, coming up | `features/home/*` |
| **16E Key screens** | Attendance today (pulse strip), register, employees + quick-look drawer, profile, approvals with detail pane | `features/hrms`, `features/employees`, `features/leave`, `features/requests` |
| **16F Sweep + checks** | Every remaining page checked in both themes, axe scan 0 issues, docs and user-guide screenshots | all pages, `docs/architecture/design-system.md`, `docs/testing/accessibility.md` |
| **16G AI layer (separate approval)** | Action centre endpoint, rule-based insights worker job, form/approval check endpoints, search parser | server: new read-only endpoints; DB: `insights` table (**not in blueprint — needs approval**) |

16A–16F are frontend only. No API, route, permission or schema changes.

## 4. Testing and regression

- After each stage: `npm run lint`, `npm test` (client and server), `npm run build`.
- Navigation test: every route reachable from the old menu is still reachable for each role.
- Browser check of each changed page in light, dark, 1440px, 1024px and 390px.
- Accessibility: existing axe E2E suite (43 page states) must stay at 0 issues, both themes.
- Tests only against `olivepulse_test`, never `olivepulse_dev`.

## 5. Open questions

1. 16G: may I add an `insights` table (and use an external AI provider at all)? Not needed until 16G.
2. Payroll Admin / HR Admin landing page: Home (shared) or their module first? Default: Home.
