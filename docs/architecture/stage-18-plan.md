# Stage 18 — Slate, Emerald & Indigo redesign (plan)

Requested 30 Nov 2026. Replaces **Stage 17 Navy & Gold** completely (cancelled) and the Grove look (Stage 16).
Save point before this stage: commit `708114b`. Routes, permissions, API calls, request bodies, auth and the
database do not change in 18A–18I except the read-only dashboard fields of 18E.

**Status:** 18A–18H done, 18I in progress (30 Nov 2026). In 18I the product owner asked to remove the sidebar: the shell is now a top navigation. 18G also added skeleton loading on every page and a modern dropdown (both asked for by the product owner). 18F (requested after 18E): cards were too flat and heavy and the gradients too strong — rounder corners, soft shadows, light pastel colours, solid buttons and a new floating sidebar. After 18D the product owner asked for a more modern, eye-catching look (glass cards, continuous animation, new KPIs) and allowed backend changes; 18E is that layer, and the later steps moved down one letter. Fonts changed to Inter + JetBrains Mono (user asked for more professional fonts). The user asked for a completely new design of every screen. Anything else that needs server work is in 18J and needs separate approval.

## Decisions

Answered by the user:

1. **Direction:** the brief's look replaces Grove and Navy & Gold.
2. **Colours:** the brief's **exact** hex values, even where they fail WCAG 2.2 AA (list below). The AA rule in
   CLAUDE.md is relaxed in 18A to "AA except the listed brief colours".
3. **Navy & Gold:** cancelled. Its colours are replaced in 18A. Note: its 17B shell (hidden ☰ slide-in menu, dark
   header band, app chooser after sign-in) **was already built** — see decision 4.

Defaults (change any of them before 18A starts):

4. **Navigation (answered):** a new always-visible **sidebar** with single links under clear section headings
   (`components/layout/sidebar.js`), collapsible to icons, a slide-in panel below 1024px; a light 48px header with the
   animated `[ Task Operations | Attendance & HR ]` switch. The 17B ☰-only menu and dark header band are removed. The
   app chooser after sign-in stays.
5. **Who gets which home:** a person with team-level access (`reports.view` or `attendance.view_team`) gets the
   **Admin workspace** with the `[ Task Operations | Attendance & HR ]` switch. Everyone else gets the
   **Unified user panel** (no switch, cobalt accent).
6. **Fonts:** keep the fonts the app uses now (the brief names none).
7. **Clock In / Clock Out:** the app has **no web punch** — attendance comes only from biometric devices and
   imports. Until 18J is approved, the Attendance Pulse card shows today's first-in / last-out from the devices,
   the worked time so far and the status, with a "My attendance" button instead of Clock In.
8. **"1-click complete"** on the Urgent Focus card uses the existing task status change. If the task's workflow
   needs review first, the button does the next allowed step (e.g. "Send for review") and says so.
9. **Motion:** `framer-motion` 14.14.0 (latest on npm). Whole app wrapped in `MotionConfig reducedMotion="user"`,
   so a computer set to "reduce motion" gets no animation.
10. **Client-side search on tables:** filters the rows already on screen. Tables that page on the server keep
    their existing server search — the quick filter never replaces it.

## Colour tokens (client/src/styles/index.css)

Existing token names are kept so pages do not change; values change.

| Token | Light | Dark |
|---|---|---|
| `--color-app` | `#F8FAFC` | `#090D16` |
| `--color-surface` | `#FFFFFF` | `#0F172A` |
| `--color-surface-alt` / hover | `#F1F5F9` | `#1E293B` |
| `--color-line` | `#E2E8F0` | `#1E293B` |
| `--color-ink` | `#0F172A` | `#F8FAFC` |
| `--color-ink-muted` | `#475569` | `#94A3B8` |
| `--color-ink-faint` (new) | `#94A3B8` | `#64748B` |
| Tasks accent `--color-primary` / hover | `#059669` / `#047857` | same |
| Tasks gradient | `135deg, #059669 → #0D9488` | same |
| HR accent `--color-primary` / hover | `#1E3A8A` / `#1E40AF` (Deep Navy, changed 1 Dec 2026 from `#4F46E5`) | dark: text `#7DD3FC`, fill `#1D4ED8` |
| HR gradient | `135deg, #1E3A8A → #0F766E` (navy → teal; was indigo → violet) | same |
| User portal accent / gradient | `#2563EB → #4F46E5` | same |
| Success pill | bg `#10B981`/10%, text `#059669`, border `#10B981`/20% | text `#34D399` |
| Warning pill | bg `#F59E0B`/10%, text `#D97706`, border `#F59E0B`/20% | text `#FBBF24` |
| Danger pill | bg `#EF4444`/10%, text `#DC2626`, border `#EF4444`/20% | text `#F87171` |
| Neutral pill | bg `#64748B`/10%, text `#475569`, border `#64748B`/20% | text `#CBD5E1` |

The accent is switched by a `data-workspace="tasks|hr|user"` attribute on `<html>`, so every component that
already uses `--color-primary` follows the mode without changes.

**Known contrast failures (accepted by the user):** white on `#059669` 3.77; `#059669` text on white 3.77;
white on `#0D9488` 3.74; faint `#94A3B8` on white 2.56; dark faint `#64748B` on `#0F172A` 3.75; `#4F46E5` text on
`#0F172A` 2.84; light pills success 3.43, warning 2.95, danger 4.23 (AA needs 4.5). The axe colour-contrast rule
will report these; 18I records them in docs/testing/accessibility.md instead of hiding other failures.

## Shape, density, motion

- Radius 6–8px (controls 6px, cards 8px, dialogs 8px); pills stay pills. Hairline borders, no heavy shadows.
- Padding `p-3`–`p-4`. Table rows 40px (the density switch keeps a 32px compact option).
- `tabular-nums` on all times, timers, KPI numbers and table number columns.
- Springs `stiffness 400, damping 30` for tab indicators, the workspace switch and drawers; button press
  `scale 0.98`; staggered list entrance; animated KPI numbers.

## KPIs and their data (no fake numbers)

| KPI | Source (existing request) | Status |
|---|---|---|
| **Admin · Tasks** Completion velocity | `/reports/dashboard` → `thisWeek.completed`, change vs `trends[-2]` (18D: `thisWeek.rate` is daily-update compliance, not task completion) | Ready |
| Overdue bottlenecks | `/reports/dashboard` → `tasks.overdue` | Ready |
| Active workload ratio | open tasks (`tasks.open`) ÷ active people (employee summary; shown only with ALL data scope) | Computed |
| Avg. resolution time | `tasks.resolution.avgHours` (18E, `completed_at − created_at`, last 30 days vs the 30 before) | Ready |
| **Admin · HR** Live presence (present / late / absent) | `/hrms/dashboard` → `today.*` | Ready |
| Punctuality rate % | (present + half day − late) ÷ (present + half day) | Computed |
| Pending approvals | `waiting.leave + waiting.requests` / my approvals | Ready |
| Overtime alerts | my approvals with `type.kind = OVERTIME` ("Overtime to approve"); people who do not approve see Missing punches instead | Ready |
| **User** Today's logged hours | my attendance month → today's `workedMinutes` | Ready (device-delayed) |
| Priority tasks completed | task list, done + high/urgent, this week | Computed |
| Monthly punctuality streak | my attendance month rows (`lateApplicableMinutes`) | Computed |
| Tasks due in 48h | task list filtered by due date | Computed |
| Leave balance mini-card | `/leave/balances` | Ready |
| Recent attendance logs | my attendance month | Ready |

A KPI without data is not shown (no placeholder).

## Steps (stop and test after each)

| Step | What | Main files | Server? |
|---|---|---|---|
| **18A Tokens & rules** | New tokens both themes, `data-workspace` accents, gradient tokens, radius/density values; install framer-motion + `MotionConfig`; update CLAUDE.md UI rule, design-system.md; mark Stage 17 cancelled | `styles/index.css`, `main.jsx`, `package.json`, `CLAUDE.md`, docs | No |
| **18B New shell** | Grouped single-link sidebar (collapsible, remembered per browser), light header, animated workspace switch, Ctrl K quick action "Switch to …"; old rail/sub-nav/☰ menu files removed | `components/layout/*` | No |
| **18C Shared components** | `Button` (gradient primary, press), `StatusBadge` (pill rule, replaces Badge/Tag styles), `KpiCard` (animated number), `Table` → compact (sticky header, 40px, hover row actions, quick filter), `Tabs` (layoutId indicator), `Drawer` (spring), panels, forms, dialogs; clean out old Grove/Navy style layers; style guide | `components/ui/*`, `styles/index.css`, `StyleGuidePage.jsx` | No |
| **18D Admin workspace** | Switch morphs accent, swaps the 4 KPIs and the main view (no page reload) | `features/home/*` | No |
| **18E Aurora Glass + data** | Glass cards/sidebar/header, drifting aurora background, dashboard hero (live clock, ring, shine), KPI v2 (sparklines, change chips, rotating border), 14-day attendance chart, "Pause animations"; backend read-only fields `tasks.resolution` and HR `trend`; sidebar shows only the current workspace's pages; switch for every manager with both apps | `styles/index.css`, `components/ui/*`, `features/home/*`, `layout/*`, `server/src/modules/reports/dashboard.js`, `hrms/hrmsReports.service.js` | Yes (read-only) |
| **18F Refinement** | 16px cards with soft layered shadows and hover lift, bright card surfaces, pastel washes instead of strong gradients (aurora and a light hero), solid primary buttons, soft icon tiles, white sliding workspace pill, floating sidebar with icon boxes and profile card | `styles/index.css`, `components/ui/*`, `components/layout/*` | No |
| **18G Unified user panel** | Hero, Attendance pulse (live timer from device punches) + Urgent focus (one-click Start / Complete), KPIs (logged today, priority done, on-time streak, due in 48h), grouped task list with inline Start / Complete beside recent attendance and leave balances; cobalt accent for people without the switch; **skeleton loading on every page** (Spinner → skeleton rows, PageSkeleton while a page downloads); **modern dropdown** (SelectMenu behind SelectField / FilterSelect, hidden native select keeps name / value / onChange) | `features/home/UserDashboard.jsx`, `userPanel.js`, `components/ui/Spinner.jsx`, `SelectMenu.jsx`, `SelectField.jsx` | No |
| **18H Every page** | Sign-in pages (aurora, welcome panel, glass form card), app chooser (aurora, glass cards), task cards and board, employee header strip, wide calendar/month grids, form sub-cards, dialogs, search picker, sliding Segmented pill, soft daily-update marks; every other page already uses the restyled shared components | `features/auth/AuthLayout.jsx`, `layout/ChooseAppPage.jsx`, `components/ui/*`, `features/*` | No |
| **18I Top navigation + checks** | No sidebar: two-row header with TopNav menus and panels; Attendance & HR shows only HR pages (Settings → Task Operations); dropdown polish and new entity switcher; app chooser only for people with the switch; phone search; dark-theme accent text and info text made AA; e2e tests updated (top nav, dropdowns via the hidden select, accepted contrast list); accessibility notes | `components/layout/*`, `components/ui/SelectMenu.jsx`, `features/hrms/EntitySwitcher.jsx`, `styles/index.css`, `e2e/*`, `docs/*` | No |
| **18J Server extras (separate approval)** | **Web Clock In/Out** (new feature: needs a spec change, new endpoint and probably new columns — not in the blueprint) | server | **Yes** |

## Testing

- After each step: `npm run lint`, `npm test` (client and server), `npm run build`.
- Existing tests that check form field names, submit handlers and API calls must pass unchanged.
- Tests only against `olivepulse_test`, never `olivepulse_dev`.
