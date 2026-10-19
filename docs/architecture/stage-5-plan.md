# Stage 5 plan — Reporting and launch

> **Status (2026-10-17):** D-75 … D-87, D-89, D-91 and D-92 ✅ confirmed as proposed. D-88 ✅ decided: **no XLSX for now** (kept in [future-ideas](future-ideas.md)). D-90 ✅ decided: **option (a)**, optional authenticator-app MFA for Admins; the `user_mfa` table is approved in principle — its exact columns are shown for approval when 5D starts, and the blueprint is updated then. **Order:** build 5A → 5D first; the deployment questions are asked again before 5E is planned.

Source: requirements 6.1 (dashboards), 6.2 (reports), 6.3 (metric definitions, RPT-001 … RPT-003), 10.1 (security controls), 10.2 (quality targets), 11.4 (AC-12, AC-14, AC-15), 12 (Stage 5: "Employee/project/task/time analytics, exports, hardening, deployment — verified KPI reconciliation, E2E, security checks, ops runbook"); master prompt "Productivity analytics and reporting" and Stage 5; decisions D-7 (CSV first), D-11 (no fake dashboards), D-15 (MFA later), risk R-21 / D-70 … D-74 (saved finished days).

## Split into checkpoints

| Part | Contents | New tables |
|---|---|---|
| **5A — Report foundation, compliance and employee reports** (✅ built 2026-10-17) | Shared report engine (filters, date presets, scope, sorting, stable pagination, totals and CSV from **one** query per report — AC-12); *Daily submission register* and *Employee work summary* (6.2) with compliance from the saved finished days; CSV export with audit; Reports menu | — |
| **5B — Task, project, team and activity reports** (✅ built 2026-10-17) | *Task performance*, *Project progress*, *Team capacity signal*, *Activity/audit* (6.2) with drill-downs and CSV; metric definitions shown on every report (RPT-003) | — |
| **5C — Dashboards and speed** (✅ built 2026-10-17) | Complete role dashboards (6.1) from the same report queries, 8-week trends, Admin delivery/job failures; code splitting (future-ideas) | — |
| **5D — Hardening** (✅ built 2026-10-17: 5D-1, 5D-2, 5D-3) | Security review against 10.1 with fixes; accessibility review (WCAG 2.2 AA-oriented) with fixes; automated E2E suite in the repo and in CI (incl. accessibility scan); performance check with 500 employees; data retention; optional authenticator-app MFA for Admins (D-90) | `user_mfa` (approved in principle; columns shown at 5D) |
| **5E — Deployment and operations** (planned after the deployment questions are answered) | Production set-up for the chosen server, HTTPS, MySQL 8, worker as a service, backups and a restore drill, monitoring and alerts, upgrade test (AC-14), runbook | — |
| **5F — UI polish** (✅ decided 2026-10-17; parts 1–3 built and committed; **parts 4–6 replaced by 5G** on 2026-10-19) | Option A: polish **within** Section 7.2 and Amendment 7.2-A (shadowless, thin borders, 6–10px radius). Built: **1** tokens and type · **2** controls · **3** tables and lists (last commit `8666091`). ~~**4** panels, dialogs and dashboards · **5** shell and mobile navigation · **6** empty, error and loading states~~ — **replaced by Stage 5G** | — |
| **5G — New visual identity** (✅ **complete** 2026-10-19 — parts 1–7 built; the preview page `/design-preview` is removed; recorded as [Amendment 7.2-B](../requirements/OlivePulse_Requirements.md), described in [design-system.md](design-system.md) and CLAUDE.md) | A complete redesign after the reference [docs/design/reference-dark.png](../design/reference-dark.png): a warm charcoal dark theme and a matching warm off-white light theme (sun/moon toggle in the top bar, follows the system setting, remembered per browser, no flash on load), a faint grid texture, one amber accent and a slate-teal for secondary data, softly rounded panels with thin borders and no shadows, pill buttons, tags and navigation, a bold sans-serif with a monospace for codes, numbers and small labels, charts and line-and-node illustrations in the same style. Both themes meet WCAG AA. The product owner approved changing the Section 7.2 rules; the final design is recorded as **Amendment 7.2-B** once approved. **Step 1:** an Admin-only preview page (`/design-preview`, removed at the end) with two navigation options — (A) sidebar, (B) floating top bar with grouped menus and a Ctrl K command palette. **Step 2** (after approval), each part left uncommitted until checked, with before/after screenshots in both themes (desktop and phone), all tests and lint passing and the accessibility scan at zero serious problems in **both** themes: **1** tokens, fonts and the theme switch · **2** shell: navigation, top bar, theme toggle, mobile menu · **3** controls · **4** tables, lists and the Cards/Table switch · **5** panels, dashboards and charts · **6** sign-in pages, dialogs, illustrations, empty/loading/error states · **7** the Ctrl K command palette (option B was chosen: built with the top bar in part 2; in part 7 checked — only the pages the person may open, ↑ ↓ / Enter / Escape, the phone menu — with a browser test added), the preview page removed and CLAUDE.md updated. Only the tokens, `components/ui`, `components/layout`, the style guide and the docs change; no behaviour, data, API or validation changes; no heavy UI or animation libraries | — |

Each part ends with a test stop and a commit, as before. 5A comes first because every later part (dashboards, exports, the KPI reconciliation tests) reuses its report engine.

**Not in Stage 5 unless you ask:** task attachments (P1), bulk employee import (P1, EMP-005b), XLSX and PDF export, custom scorecards (P2). (The dark theme, put off on 2026-10-17, is now part of 5G.)

## 5A decisions (✅ confirmed 2026-10-17)

<a id="d-75"></a>
**D-75 · Who sees reports** — new permissions (rows in the catalog, no new columns): `reports.view` and `reports.export`. Every report uses the caller's **data scope** (Admin everyone, Manager themselves + their reporting tree, Employee only themselves), exactly like the screens — out-of-scope filters return nothing, never an error that reveals data. Defaults: Admin both; Manager both; Employee `reports.view` (their own work summary and register only), `reports.export` off but grantable. The *Activity/audit* report stays Admin-only (`audit.view`).

<a id="d-76"></a>
**D-76 · Date presets and boundaries (RPT-001)** — *Today, This week, This month, Last month, Custom*. Days are counted in the **company time zone**; a week is **Monday to Sunday**; "This week/month" end today. Custom ranges up to 366 days. Instants (completed, due) are placed on the company-zone date they fall on.

<a id="d-77"></a>
**D-77 · Daily submission register (6.2)** — filters: period, manager (their tree), employee, state. Columns per person: expected days, submitted, on time, late, missing, excused, exempt (*Optional* days), and the **compliance rate = submitted ÷ expected** with late shown separately (6.3). Finished days come from `daily_compliance_days`; days not saved yet (today, or a worker that is behind) are worked out live with the same rules (`compliance.js`), and the report says so. People appear when they had at least one saved or live day in the period — also people who are inactive now, so past months stay complete. Drafts never count.

<a id="d-78"></a>
**D-78 · Employee work summary (6.2)** — per person (or one person): tasks **assigned** in the period (assignment history), **completed** in the period, **overdue** (open and past due at the end of the period, or now for current periods), **logged work** = minutes in submitted daily reports (self-reported, 6.3; shown as *Unknown* when no time was entered, never 0), compliance (D-77), and **blockers** = submitted reports with blockers, each a link to the report.

<a id="d-79"></a>
**D-79 · CSV export (D-7, RPT-002)** — a *Download CSV* button on every report downloads **exactly** the rows of the screen with the same filters and scope (the same service function builds both). UTF-8 with a BOM so Excel shows names correctly; dates in the company time zone; cells starting with `= + - @` are made safe (no spreadsheet formulas); at most 100,000 rows (otherwise "narrow the filters"). Each export is **audited** (report, filters, row count — not the data) and rate-limited. Downloads are generated on request and never stored on the server, so no export table is needed.

<a id="d-80"></a>
**D-80 · Drill-down, sorting and paging (RPT-002)** — every number links to the records it counts (e.g. *Missing 3* → those three days); columns sort on the server; paging is stable (sort key + id), 25/50/100 per page; totals cover all pages.

### Built in 5A — details worth knowing

- **Exports** use `format=csv` on each report GET instead of a separate `POST /reports/exports`, so screen, totals and file come from one query (see the API inventory).
- **Register numbers** count expected days only: a report written on a day off is not counted; today's day before its deadline (*Due today*) is left out of the rate.
- **Live days**: days that are not saved yet (today, or a worker that is behind) are worked out with today's rules, and the report says how many.
- **Employees** see the Reports menu with only themselves and no download button (D-75).
- New shared components `SortTh` and `CountLink` (`ui/Table.jsx`), shown in the style guide.

### Found while building 5A — for the 5D review

- `FilterSelect` (`ui/SelectField.jsx`) wraps its `<select>` in a `<label>`; automated tools read the label **plus every option** as its name ("PeriodTodayThis week…"). Check with a screen reader and fix in the accessibility review (D-91).
- Grids like `grid gap-4 lg:grid-cols-2` let a wide child (e.g. a scrolling board) stretch the column on phones. Fixed on the style guide with `grid-cols-1`; check the other pages that use the pattern (employee, project, task detail, profile).

## 5B decisions (✅ confirmed 2026-10-17)

<a id="d-81"></a>
**D-81 · Task performance (6.2)** — filters: project, assignee, status, priority, due range. Metrics: **cycle time** = completed − first *In progress* (from status history), shown as *Unavailable* when the task never was in progress (6.3: "display unavailable rather than fabricate"); **status aging** = time since the last status change for open tasks; **completion timeliness** = on-time completion rate (completed on/before due ÷ completed with a due date); **reopen count** from status history. Only tasks the viewer may see (D-30).

<a id="d-82"></a>
**D-82 · Project progress (6.2)** — filters: project, owner, member, date range. **Completion %** = completed non-cancelled ÷ non-cancelled tasks (6.3); status mix; **due risk** = open tasks overdue and due in the next 7 days; **remaining effort** = sum of estimates of open tasks, with "N tasks without an estimate" (never counted as 0). Counts include only tasks the viewer may see, so a member never learns about hidden tasks (AC-12 "honor scope").

<a id="d-83"></a>
**D-83 · Team capacity signal (6.2)** — Managers' tree / Admin everyone, per person: open tasks, estimated open work (with the unknown count), overdue open tasks, due in the next 7 days, share of the team's open tasks. **No score or ranking** (RPT-003); a short note explains that these are signals, not performance ratings.

<a id="d-84"></a>
**D-84 · Activity/audit report (6.2)** — the audit log with filters for employee, task, project, date range and event type, showing actor, old/new value, time and reason, plus CSV. Admin only.

<a id="d-85"></a>
**D-85 · Explaining the numbers (RPT-003)** — each report has a "How these numbers are calculated" panel with the 6.3 definitions in plain words. No single productivity score anywhere; nothing triggers employment or pay actions.

### Built in 5B — details worth knowing

- **Task performance** is also the drill-down for the project and capacity numbers. Those numbers describe tasks *as they are now*, so their links use "All tasks, any time" (`when=any`); the report itself defaults to tasks active in the period (created before it ended, not closed before it began).
- **Completion timeliness** uses the last completion inside the period and the task's due time; the rate leaves out tasks without a due date (6.3). Median values are shown for cycle time and time in status, so one very old task does not distort the number.
- **Project progress** status mix, open, overdue and remaining effort are *now*; "Completed in period" uses the period.
- **Activity** is paged by the database (the audit log can be very large); everything else is computed in memory for the people in scope.
- The audit log page and the activity report now share `AuditActor` and `AuditRecord` (`features/audit/AuditParts.jsx`).

## 5C decisions (✅ confirmed 2026-10-17; D-88 decided)

<a id="d-86"></a>
**D-86 · Dashboards (6.1)** — built from the same report queries, so a dashboard number always equals the report it links to. *Admin:* headcount, active projects, work by status, urgent overdue tasks, compliance by team (each direct report of the Admin's tree), 8-week trends (compliance and completed tasks), email/worker failures. *Manager:* team workload, blocked/overdue tasks, missing updates, project progress of their projects, this week's summary. *Employee:* the current widgets plus project assignments and recent submission history. Trends use a small shared **bar-chart component** (added to the style guide) with a text/table alternative for screen readers — no chart library.

<a id="d-87"></a>
**D-87 · Code splitting (future-ideas)** — pages are loaded per section (React `lazy` + a loading spinner), so the first download is smaller and the build's 500 kB warning disappears. Measured before/after.

<a id="d-88"></a>
**D-88 · XLSX (optional, P1)** — ✅ **Decided: no XLSX for now.** CSV only (D-79). Added to [future-ideas](future-ideas.md): "add XLSX if users ask for it".

### Built in 5C — details worth knowing

- **One request** (`GET /reports/dashboard`) builds the home blocks by calling the report functions themselves (register, work summary, task performance, project progress), so a number and the report it opens always agree; `tests/dashboard.test.js` checks this for every role.
- **Teams** are the people reporting directly to you, each with everyone below them (an Admin at the top without direct reports sees the top-level people instead).
- **Trends**: 8 Monday-to-Sunday weeks, the last one up to today. Weeks before the calendar start show "—".
- **System health** on the Admin home uses the same worker and email checks as System status.
- **Code splitting**: 49 pages are downloaded when first opened (`app/lazyPage.js`, a loading spinner in the page area). Sign-in pages, Home and Not found stay in the first download. If a page file is missing after a new version is deployed, the page reloads once to fetch the new files. First download 619 kB → 299 kB (175 → 91 kB compressed); no build warning.
- New shared component `TrendBars` (`ui/TrendBars.jsx`), in the style guide.
- Fixed: the home page grid on phones (the same `grid-cols-1` fix as the style guide); the four detail pages remain on the 5D list.

## 5D split (✅ confirmed 2026-10-17)

| Part | Contents |
|---|---|
| **5D-1 — Two-step sign-in** (✅ built 2026-10-17) | `user_mfa` (recovery codes as JSON hashes), `MFA_SECRET_KEY`, set-up with QR code, sign-in step, recovery codes, turning off, removal by another Admin, emergency `npm run mfa:reset`; note recommending two Admin accounts ([admin-accounts.md](../deployment/admin-accounts.md)) |
| **5D-2 — Security and accessibility review** (✅ built 2026-10-17 — [security review](../security/review.md), [accessibility review](../testing/accessibility.md)) | `docs/security/review.md`, route walker test, CSP, `npm audit` in CI, axe scan, keyboard pass, contrast, FilterSelect name, the four detail pages |
| **5D-3 — Browser tests, speed, retention** (✅ built 2026-10-17 — [testing](../testing/README.md#browser-tests-e2e-stage-5d-3), [speed test](../testing/performance.md)) | `e2e/` Playwright suite as a third CI job, CSV/screen reconciliation per role, speed test on `olivepulse_test` only, retention in housekeeping |

### Built in 5D-1 — details worth knowing

- **Codes:** RFC 6238 (SHA-1, 6 digits, 30 seconds — what every authenticator app supports), one step of clock difference allowed, built on Node's crypto. The step of the last accepted code is saved, so a code never works twice.
- **Sign-in:** the password step answers `mfaRequired` with a 5-minute signed challenge and **no session**; the session is created only after a correct code. Wrong codes: 10 per IP per 15 minutes. A password reset does not skip the code.
- **Recovery codes:** 10, like `ABCDE-FGHJK`, stored as HMAC hashes, each used once; making new ones replaces all.
- **Who:** only Admins can turn it on; someone who had it keeps it if their role changes. Removal by another Admin needs `users.reset_mfa` (Admin only, never grantable) and a password confirmation — never for yourself.
- **Security emails** (no codes or secrets in them): on, off, recovery code used, new codes, removed by an Admin, removed on the server.
- **New dependency:** `qrcode` 1.5.4 (server) draws the QR code as SVG.

## 5D decisions (✅ confirmed 2026-10-17; D-90 decided: option a)

<a id="d-89"></a>
**D-89 · Security review (10.1)** — a written checklist in `docs/security/review.md`, each control marked *done / fixed / accepted*: hashing, sessions, rate limits; permission **and** scope on every route including counts, lookups, exports and deep links (a test that walks all routes); validation and parameterized SQL; a strict Content-Security-Policy checked against the built app; HSTS and secure cookies in production; CORS allowlist; CSRF; secrets only in `.env`; least-privilege SQL account; trusted proxy; logging with request IDs; `npm audit` in CI; no secrets in Git history. File uploads are not built (attachments are P1), so those controls are marked *not applicable*.

<a id="d-90"></a>
**D-90 · MFA for Admins (AUTH-003, 10.1 "optional MFA for privileged accounts")** — two options:
- **(a) Authenticator-app codes (TOTP) for Admins**, optional or required for Admins, with one-time recovery codes. Needs a new table, e.g. `user_mfa` (user, encrypted secret, enabled at, hashed recovery codes) — **blueprint approval required**.
- **(b) No MFA in V1**: keep the password confirmation for sensitive actions (D-15) and record it as an accepted risk.
Recommended: **(a), optional for Admins**, because Admins can change roles, permissions and email settings.
✅ **Decided: (a)** — optional for Admins. The `user_mfa` table is approved in principle; its exact columns are shown to the product owner when 5D starts, then added to the blueprint.

<a id="d-91"></a>
**D-91 · Accessibility review (10.2, WCAG 2.2 AA-oriented)** — automated scan (axe) of every main page in the E2E suite with **no serious or critical issues**; a manual keyboard pass (tab order, visible focus, dialogs, menus, skip link); colour contrast of the design tokens checked; form errors read out by screen readers; table headers and chart text alternatives. Results and fixes listed in `docs/testing/accessibility.md`.

<a id="d-92"></a>
**D-92 · Tests, speed and retention** —
- **E2E in the repo:** the browser checks I ran by hand become a Playwright test suite in `e2e/`, run in CI against `olivepulse_test`, covering the master prompt's acceptance flows and the accessibility scan.
- **KPI reconciliation (AC-12):** tests that every dashboard number, report total and CSV row count match the underlying records, for each role.
- **Performance (10.2):** a script fills **only `olivepulse_test`** with 500 employees, ~20,000 tasks and a year of daily reports, then measures the report endpoints; target p95 under 2 seconds with 50 simultaneous users. This made-up data never goes into `olivepulse_dev` or production.
- **Retention:** audit logs kept forever (append-only); read notifications older than 12 months removed; expired sessions and used tokens removed after 30 days; job records 30 days (already). Done by the worker's daily housekeeping.

## 5E — Deployment (after your answers — the questions are asked again before 5E)

Planned once the questions below are answered: production `.env` and secrets, HTTPS, MySQL 8 set-up and least-privilege account, running the API and the worker as services that restart by themselves, serving the built web app, migrations on deploy (never `sync`), backups with a tested restore, monitoring/alerts (health, worker, email, disk), the upgrade test on a copy of real data (AC-14) and an operations runbook in `docs/deployment/`.

### Questions for the product owner

1. **Where will it run?** A company server (on-premises), a cloud virtual machine (which provider?), or a managed platform?
2. **Which operating system?** Windows Server or Linux (e.g. Ubuntu)? Is Docker allowed?
3. **Database:** MySQL 8 on the same server, a separate company database server, or a managed cloud database?
4. **Who can reach it?** Only inside the company network / VPN, or from the internet?
5. **Address and HTTPS:** is there a domain name (e.g. pulse.yourcompany.com)? Who provides the certificate — company IT or free Let's Encrypt?
6. **Email:** which real SMTP service will send the emails (Microsoft 365, Google Workspace, another)?
7. **Backups:** where may backups be stored, and how long should they be kept?
8. **Who operates it**, and how do they connect (Remote Desktop, SSH)? Do you want a separate staging (test) copy before production?
