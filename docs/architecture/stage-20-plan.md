# Stage 20 — "Olive Pulse v2" redesign (approved 7 Dec 2026; built 20A–20Z)

Source design: `HR and Task Management System/Olive Pulse v2.dc.html` (a mockup, not code to copy).
Decisions from the product owner (7 Dec 2026):

- v2 **fully replaces** Stage 19 "Pastel Aurora" (7 personal themes and the company-colour override are removed).
- Payroll and Performance screens shown in the mockup are **skipped** (not in the requirements / schema blueprint; no fake data).
- Build in small sub-stages; the product owner tests after each one.

## The new look in one paragraph

Dark first (charcoal `oklch(0.165 0.006 265)`), with a warm off-white light mode via a sun/moon button.
Flat panels with thin hairline borders instead of frosted glass. Each workspace has its own accent:
**Attendance & HR = lime**, **Task Operations = violet**. The accent follows the header switch
(`data-app`). Fonts: **Bricolage Grotesque** (headings and big numbers), **Geist** (body text), **Geist Mono**
(codes, small uppercase labels, times). Icons: **Material Symbols Rounded**.

## Design tokens (from the mockup)

| Token | Dark | Light | Use |
|---|---|---|---|
| `--bg` | 0.165 0.006 265 | 0.955 0.007 95 | page |
| `--panel` / `--panel2` | 0.205 / 0.25 | 0.995 / 0.935 | cards / inputs, hovers |
| `--line` / `--line2` | white 7% / 13% | ink 9% / 16% | borders |
| `--ink` / `--mute` / `--dim` | 0.97 / 0.74 / 0.6 | 0.21 / 0.45 / 0.56 | text levels |
| `--att`, `--att-ink` | lime 0.88 0.19 128 | ink 0.5 0.15 135 | Attendance accent |
| `--task`, `--task-ink` | violet 0.8 0.13 295 | ink 0.5 0.15 295 | Tasks accent |
| `--red`, `--amber` | status colours | | danger / warning |
| `--acc`, `--acc-ink`, `--on` | = workspace accent; `--on` = dark text on accent | | buttons, active tab |

All values are written as tokens in `client/src/styles/index.css`, never in pages. The existing token *names*
the components use today (cards, text, status, …) are mapped onto these so most pages change look without edits.
Both modes are checked for WCAG 2.2 AA in `themes.test.js`. Some `--dim` text may fail AA in light mode; I'll
darken it slightly and tell you if I do.

## Shape and spacing

Controls 34px high with a 10px radius, cards 20px, small cards 12–14px, pills 99px. Soft deep shadow (`--shadow`).
Content width: the mockup caps it at **1560px, centred**. This replaces the "no max-width" rule.

## The shell (header)

One frosted header bar, then the page:

- Row 1: logo · sliding **workspace switch** (Attendance / Tasks, a pill that slides; Alt+1 / Alt+2) · search
  "Search anything… Ctrl K" · sun/moon · bell with red dot · round avatar (name and role in a tooltip and the account menu).
- Row 2: **underlined tab navigation** with icons and count badges (same menu groups as `sidebar.js`).
- Below 1180px the grids stack. Below 1024px ☰ opens the menu panel (we keep `MobileMenu.jsx`).
- The mockup's "PREVIEW AS" role switcher is only for the mockup. It is not built.
- The current entity switch (HR) stays, restyled.

## Motion

Entry animations from the mockup (rise-in, bars grow, lines draw, rings fill, the "present now" pulse, the
icon pop on theme switch). Everything still stops with reduced motion and "Pause animations" (`data-motion="off"`).
The Stage 19 continuous banner and glow animations are removed.

## Sub-stages (stop and test after each)

| Step | What | Main files |
|---|---|---|
| **20A** | Fonts, icon font, tokens, dark/light, workspace accent; remove the 7 themes and company colour | `styles/index.css`, `lib/themes.js` (+test), `lib/brand.js`, `ThemeMenu.jsx` → sun/moon, `main.jsx`, `package.json` |
| **20B** | New header, workspace switch, tab nav, search, mobile menu | `components/layout/*` |
| **20C** | Shared UI components restyled, `<Icon>` (Material Symbols) replacing lucide, style guide updated | `components/ui/*`, `features/styleGuide` |
| **20D** | Two home dashboards in the v2 layout, using real data only | `features/home/overview/*` |
| **20E+** | Remaining pages, a group at a time: tasks/projects/reports → attendance/leave/biometric → HR/employees/org → admin/settings/auth | `features/*` |
| **20Z** | Remove lucide and the old fonts, update `design-system.md`, CLAUDE.md, run the accessibility scan and the full test suite | |

## New packages (latest on npm, 7 Dec 2026)

`@fontsource-variable/geist` 5.3.1, `@fontsource-variable/geist-mono` 5.3.1,
`@fontsource-variable/bricolage-grotesque` 5.3.1, `material-symbols` 0.50.0 (self-hosted, no Google CDN).
Removed at 20Z: `@fontsource-variable/plus-jakarta-sans`, `@fontsource-variable/jetbrains-mono`, `lucide-react`.

## Not changed

No backend, database or API changes, so MariaDB vs MySQL is not affected.

## Questions for the product owner

1. The mockup's workspace switch has a third **Payroll** button, and the app already has payroll pages (Stage 10).
   Should those existing pages stay reachable (restyled, inside Attendance & HR as now)? Assumed **yes**.
2. Is a 1560px max content width OK (from the mockup)? Assumed **yes**.

## 20D — dashboards (built 7 Dec 2026)

Same data and APIs as the Stage 19 data map (stage-19-plan.md); no server changes. New layout per the mockup:
page title (workspace · date eyebrow, greeting, scope pill, ink main action) → accent hero tile + three KPI cards
(`components/ui/HeroStat.jsx`) → detail cards in a 2 : 1 grid.

| Dashboard | Hero tile | KPI cards | Detail rows |
|---|---|---|---|
| Task Operations | Open tasks, split by open status group; chip = projects · due this week | Completed this week · Daily updates on time · Overdue | Completion trend + status donut · project progress, daily updates by team, overdue · deadline calendar + upcoming deadlines · recent tasks |
| Attendance & HR | Present today / active people; on time, late, on leave, absent; chip = share | Needs your decision (requests + leave) · Absent today · On leave today (holidays in hint) | Attendance rate + presence donut · attendance calendar + leave requests · summary + by department · monthly employee report |

Not built (no data): the live punch ticker, the 15-minute check-in flow, the attendance density heatmap, sprints,
geofence. "Late today" moved from a KPI card into the hero's parts.

## 20E — pages (built 7 Dec 2026)

Every page group moved to Material Symbols (via `components/ui/symbols.jsx`, same names as the old icons) and the
page "New …" buttons became the `ink` variant: tasks, projects, reports, daily reports · attendance (hrms), leave,
biometric · employees, org, access, admin, alerts, audit, notifications, profile, requests, settings, system, payroll,
the employee home, sign-in and the app chooser. The HR home (`/hrms`) and the employee home lost their pastel banners
(PageHeader + KPI cards / a flat DashboardHero).

## 20Z — clean-up (7 Dec 2026)

- Removed `lucide-react`, `@fontsource-variable/plus-jakarta-sans`, `@fontsource-variable/jetbrains-mono`, the
  LucideProvider, `WelcomeBanner.jsx` and the unused Stage 18/19 CSS (aurora, banner shine, glow borders, the old home
  tiles, `kpi-mesh`, `hero-surface`).
- Icon font cut from 5.4 MB to ~245 KB (`client/src/assets/fonts/`, how-to in `client/scripts/subset-icons.md`,
  guarded by `src/styles/icons.test.js`). `material-symbols` is now a dev dependency (only to rebuild the subset).
- Two icon names had changed in this font version: `smartphone` → `mobile`, `feedback` → `chat_error`.
- design-system.md rewritten for Stage 20; CLAUDE.md UI rule updated.
- Server: the `/branding` API and its setting are no longer used by the client (the company colour is gone). The
  product owner chose to keep them (7 Dec 2026).

### 20Z — test run and fixes

- Server suite: 80 files, 571 tests passed (olivepulse_test). Client: 28 files, 125 tests passed.
- Browser suite (own servers on 4100/5199, olivepulse_test): 38 of 38 pass after these fixes:
  - Logo links had the name "Home" but show "OlivePulse" (WCAG 2.5.3) → name is now the visible text + ", home"
    (also wrong since Stage 19).
  - Light-mode status text too faint on grey areas and on its own tint; dark faint text too faint on inputs →
    separate status-text shades and `ink-faint` #8A8D93; themes.test.js now checks every badge colour on every surface.
  - Cards at the bottom edge stayed half transparent (scroll-reveal fade) → they rise in without fading.
  - The logo's "Pulse" faded its colour on a mode change (mid-fade contrast) → no colour transition on it.
  - The "Waiting for your approval" home panel (D-127) had been missing since Stage 19 → back on the Task Operations
    dashboard when something waits (`WaitingForApproval` in HomeSections.jsx).
  - Tests updated for Stage 19/20: theme test (dark default, sun/moon, op_mode), sizes (34px controls, 38px tabs,
    28px segments, 38.3px header tabs), grouped menus, and a `useMode` helper so the dark/light scans really switch.
