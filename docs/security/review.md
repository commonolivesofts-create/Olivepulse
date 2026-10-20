# Security review (Stage 5D-2)

Reviewed 2026-10-17 against spec **10.1 Mandatory security controls** (decision D-89). Each control is marked:

- ✅ **done** — in place and checked (test or inspection named);
- 🔧 **fixed** — found missing in this review and fixed;
- ⏭ **5E** — belongs to the production set-up (server, TLS, database account), planned for Stage 5E;
- ⚠️ **accepted** — a known limit, explained in simple words, for the product owner to approve;
- — **not applicable** — the feature does not exist in V1.

Automated checks added in this review: `tests/security.routes.test.js` (route walker), `tests/security.headers.test.js`, `npm audit` in both CI jobs, and the browser scan in [accessibility.md](../testing/accessibility.md), which also checks that the security policy blocks nothing the app needs.

## Authentication

| Control (10.1) | Status | How / evidence |
|---|---|---|
| Strong password hashing | ✅ | Argon2id, 64 MiB memory, 3 passes, 4 lanes (`password.service.js`) — above the OWASP minimum. A wrong email still runs a dummy hash, so timing does not reveal accounts. |
| Password rules | ✅ | At least 12 characters, not a common password, not the email (`password.service.js`). |
| Secure invitation, verification and reset | ✅ | Random tokens, stored only hashed, single use, expire (invite 72 h, reset 30 min); reset ends all sessions; same answer for every email (AC-13; `auth.activate`, `auth.reset` tests). |
| Session invalidation | ✅ | Logout, sign out everywhere, password change, deactivation, idle 2 h and absolute 12 h limits (`auth.session` tests). |
| Rate limiting | ✅ | Failed sign-ins, activation, forgot/reset password, password confirmation, wrong two-step codes (per IP), report downloads (per user). |
| Optional MFA for privileged accounts | ✅ | Two-step sign-in for Admins (5D-1, `auth.mfa` tests). |
| Account lock-out after many failed sign-ins | ✅ done (5E) | A per-account slowdown, never a lock-out — see **A-1** below. |

## Authorization

| Control | Status | How / evidence |
|---|---|---|
| Permission **and** data scope on every API path; deny by default | ✅ | The **route walker** lists all 125 routes and checks: every non-public route needs sign-in (401 signed out); every route with a permission refuses a person without it (403) **before** reading any input; no route is unguarded. Data scope is checked in the services (`access.negative`, `employees.scope`, `tasks`, `reports` tests). |
| Lookups, counts, KPIs, exports, deep links | ✅ | Option lists, counts, dashboards and CSV use the same scoped queries as the screens (`reports`, `reports.work`, `dashboard` tests). Out-of-scope records answer 404. |
| File downloads | — | No uploaded files in V1 (attachments are P1). CSV downloads are covered above. |
| Every route documented | 🔧 | The route walker also checks that every route is in the [API inventory](../api/api-inventory.md), so a new route cannot be forgotten in the docs. |

## Input and output

| Control | Status | How / evidence |
|---|---|---|
| Schema validation | ✅ | zod on every body, query and URL part (`validate.js`); unknown fields refused (`.strict()`) where it matters. |
| Prepared / parameterized SQL | ✅ | Sequelize or `replacements` everywhere. Checked every raw query: the only text put into SQL are sort columns from a fixed list and `ASC`/`DESC`. |
| Output encoding | ✅ | React escapes everything; no `dangerouslySetInnerHTML`, `innerHTML` or `eval` anywhere. Email HTML is escaped (`templates.js`). CSV cells that a spreadsheet would run as formulas are made safe. The QR code is shown as an image, which cannot run scripts. |
| Content Security Policy | 🔧 | **API:** helmet's strict policy (it only sends JSON). **Web app:** new policy in `client/securityHeaders.js` — only OlivePulse's own scripts, styles, fonts and images (plus the QR image), no inline scripts, no frames (`frame-ancestors 'none'`). Used by `npm run preview`; the browser scan found **0 blocked items on 43 page states**. The production web server gets the same headers in 5E. |
| Other browser headers | 🔧 | Web app: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin` (other sites never see a page address with a reset link), `Permissions-Policy` (no camera, microphone, location, payment), `Cross-Origin-Opener-Policy`. API: helmet's defaults, `X-Powered-By` removed (`security.headers` test). |
| CORS allowlist | ✅ | Only the own web app address; answers never name another site, so other sites cannot read them (`security.headers` test). |
| CSRF protection for cookie-authenticated changes | ✅ | Origin check plus a double-submit token on every change; the route walker checks all 57 changing routes refuse a missing token. |
| Request size | ✅ | JSON bodies over 1 MB are refused (413). |

## Secrets

| Control | Status | How / evidence |
|---|---|---|
| Encrypted at rest / outside the code | ✅ | SMTP password and two-step secrets encrypted with keys from `server/.env` (AES-256-GCM); session, reset and activation tokens and recovery codes stored only hashed. |
| No real passwords in Git, logs, web storage or email | ✅ | Git history searched (`.env`, keys, passwords, private keys): **nothing real** — see **A-2**. Logs show only request id, method and address, never bodies or cookies, and redact passwords and tokens. The browser keeps no secrets (session cookie is HttpOnly; the password confirmation lives in memory only). Emails never contain passwords, codes or secrets. |
| Least-privilege SQL account | ⏭ 5E | The app needs `SELECT, INSERT, UPDATE, DELETE` on its own database; migrations need `CREATE, ALTER, DROP, INDEX, REFERENCES` too. Plan: two MySQL users (app and migrations), set up with the server in 5E. |
| Production TLS | ⏭ 5E | Cookies are already `Secure` whenever `NODE_ENV=production`; HTTPS itself is set up on the server in 5E (HSTS header is already sent). |

## Files

| Control | Status |
|---|---|
| Type/size checks, safe names, private storage, signed downloads, malware scanning | ✅ / ⚠️ Attachments (Stage 6, D-103 … D-112): type checked by content, 10 MB, 60 uploads per person per 15 min, random keys outside the web root, cleaned names, downloads only through the access check of the task or report (instead of signed URLs, which are meant for cloud storage), pictures in a CSP sandbox, the rest downloaded. ⚠️ No virus scanning yet (risk R-28). |

## Operations

| Control | Status | How / evidence |
|---|---|---|
| Audit of sign-in and sensitive actions | ✅ | Sign-ins (success, failure with reason), password and role changes, permission matrix, two-step sign-in, settings, recalculations, report downloads — append-only `audit_logs`. |
| Trusted proxy and client IP | ✅ / ⏭ | `TRUST_PROXY` setting (0 by default); set to 1 behind the production reverse proxy in 5E so rate limits see real addresses. |
| Logging with request correlation | ✅ | Every request has a request id, returned in error answers and written in the audit log. |
| Encryption in transit | ✅ done (5E) | HTTPS with Let's Encrypt (renewed automatically), HTTP redirected, HSTS; the API listens on 127.0.0.1 only behind Nginx. |
| Server sign-in (SSH) | ✅ done (5E, 2026-10-20) | Keys only: password login is off (`/etc/ssh/sshd_config.d/10-olivepulse-hardening.conf`). Root may still sign in, with a key, because another operator needs it (owner's decision). fail2ban blocks an address for 1 hour after 3 failures; the firewall allows only 22, 80 and 443; automatic security updates on. The provider's web console (root password) is the fallback ([runbook → Server sign-in](../deployment/runbook.md#server-sign-in-ssh)). |
| Monitoring and alerts | ✅ done (5E) | Every 5 minutes: API, website, worker, email, disk, certificate, backups; Admins are emailed when something is wrong ([runbook → Monitoring](../deployment/runbook.md#monitoring)). Limits: risk R-25. |
| Retention policy | ✅ done (5D-3) | The worker's daily housekeeping removes ended sessions and used links after 30 days and read notifications after 12 months; the audit log is never deleted ([worker guide](../deployment/worker.md), `tests/retention.test.js`). |
| Secure backups and restore drills | ✅ done (5E) | Nightly backup kept 14 days, readable by the app user only; a restore test passed on 2026-10-20 ([runbook → Backups](../deployment/runbook.md#backups)). Off-server copies are manual (risk R-24). |
| Dependencies | 🔧 | `npm audit` now runs in both CI jobs and fails on high or critical problems in shipped packages. Today: **0 vulnerabilities** in server and client. |

## Abuse and resilience

| Control | Status | How / evidence |
|---|---|---|
| Throttled reset and sign-in | ✅ | See rate limiting above. |
| Email outage retries | ✅ | 1, 5, 30, 120 minutes, Admin alert (4D). |
| Concurrency / duplicate requests | ✅ | Row versions on tasks, `updatedAt` checks on reports, unique keys for notifications, jobs, deliveries and saved days. |
| Outbox, worker health, stale jobs | ✅ | Transactional outbox, worker status on System status and the Admin home, jobs safe to run twice. |
| Rate limits across several servers | ⚠️ | See **A-3** (existing risk R-18). |

## Findings (accepted, not fixed) — decided 2026-10-17

Accessibility findings B-1 and B-2 are in [accessibility.md](../testing/accessibility.md).

**A-1 · No lock-out of an account after many wrong passwords.**
*What it means:* if someone tries many passwords for one email, OlivePulse slows them down **per computer (IP address)**, 10 failed tries per 15 minutes, but it never locks the account itself.
*Why accept:* locking accounts lets anyone lock out a colleague (or every Admin) just by typing wrong passwords for their email. The protection we have instead: passwords of 12+ characters that are not common, slow Argon2id hashing, the same answer for every email, and two-step sign-in for Admins. An attacker using many computers can still try slowly; against a 12-character password that is not on the common list this is not practical.
*Recommendation:* accept for V1.
**Decision (product owner, 2026-10-17): ✅ accepted for now — revisit in 5E.** If OlivePulse will be reachable from the internet, 5E proposes a per-account slowdown (longer waits after repeated wrong passwords for one email, from any computer — never a lock-out). Risk R-23.
**Done in 5E (2026-10-20), before go-live on the internet:** `services/loginThrottle.service.js`. The first 5 wrong passwords for an email within 15 minutes change nothing; then that account waits 15 s, 30 s, 1 min … doubling, at most 15 minutes, from **any** computer. While it waits the password is not checked at all. Never a lock-out: after the wait the right password works, and a success clears the count. Addresses without an account behave the same. The count is forgotten 15 quiet minutes after the last wait. Kept in memory (one API process, A-3), with a cap of 50,000 addresses. Tests: `tests/auth.throttle.test.js`.

**A-2 · Test and CI passwords are visible in the code.**
*What it means:* the automated tests use made-up passwords such as `Correct-Horse-Battery-42`, and the CI workflow uses `ci-root-password` for a database that exists only for a few minutes inside GitHub's test machine.
*Why accept:* none of them belongs to a real account or a real database; they cannot be used against OlivePulse. Real secrets are only in `server/.env`, which Git ignores (checked: no `.env` was ever committed).
*Recommendation:* accept.
**Decision (product owner, 2026-10-17): ✅ accepted.**

**A-3 · Rate limits are counted in the API's memory (risk R-18).**
*What it means:* the "too many tries" counters reset when the API restarts, and each API process counts on its own.
*Why accept:* V1 runs one API process, so the limits work. If the production set-up in 5E ever runs several API processes (or restarts very often), the counters must move to the database or Redis first.
*Recommendation:* accept for V1; re-check in 5E.
**Decision (product owner, 2026-10-17): ✅ accepted for now — revisit in 5E together with how many API processes production will run.** Risk R-18.

**A-4 · `npm audit` in CI checks only the shipped packages, not the development tools.**
*What it means:* tools that only run on developer computers or in CI (ESLint, Vitest, Vite) are not checked by that CI step.
*Why accept:* they never run on the production server and never see real data; a problem in them cannot reach users. They are still updated with the rest. Today they also have 0 known problems.
*Recommendation:* accept.
**Decision (product owner, 2026-10-17): ✅ accepted.**
