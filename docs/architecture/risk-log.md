# Risk log

Likelihood (L) and Impact (I): **H** high · **M** medium · **L** low. Review this log at the end of every stage; close risks whose mitigation is in place and tested.

| ID | Risk | L | I | Mitigation | Stage | Status |
|---|---|---|---|---|---|---|
| R-01 | **Data-scope leak:** a manager or employee sees records outside their scope through a list, count, dropdown, search or export that forgot the filter | M | H | One shared scope service used by every query; out-of-scope IDs return 404; negative-permission tests for every endpoint (peer manager, unrelated employee, forged IDs) | 2–5 | Open |
| R-02 | **Local MariaDB hides a MySQL 8 problem** (or the reverse): a migration or query works locally but fails in production | M | H | Only features supported by both (see [blueprint](../database/schema-blueprint.md)); run all migrations on a clean MySQL 8 database and roll back once before launch; ideally add MySQL 8 to CI later | 2–5 | Open |
| R-03 | **Reporting-tree loop** (A manages B, B manages A) causes endless queries or wrong visibility | L | H | CHECK `manager_employee_id <> id`; descendant check inside the update transaction; recursive CTE with a depth limit as a safety net; tests | 2 | Open |
| R-04 | **Admin lock-out:** the last Admin is deactivated, demoted, or loses `access.configure` | L | H | Server refuses these changes when only one active Admin remains; documented recovery command (`npm run admin:create`) | 2 | Open |
| R-05 | **Account takeover** through password guessing or a leaked reset link | M | H | Argon2id; rate limits on login/forgot/reset/activate; tokens random, hashed, single-use, short-lived; all sessions revoked after reset; generic error messages | 2 | Open |
| R-06 | **CSRF** on cookie-authenticated requests | M | H | `SameSite=Lax` cookies + double-submit CSRF token + `Origin` check on all state-changing requests | 2 | Open |
| R-07 | **Email not available in Stage 2** (SMTP setup belongs to Stage 4) blocks invitations and resets | H | M | Development mail folder + Admin can copy the activation link ([D-12](open-decisions.md#d-12)) | 2 | Open (mitigation approved) |
| R-08 | **Duplicate or missed reminders** when the scheduler runs twice, restarts, or the server clock / daylight-saving time changes | M | H | `job_executions.logical_key` and `notifications.idempotency_key` unique constraints; time-zone-aware calculations in the company zone; tests for duplicate runs and DST boundaries | 4 | Open |
| R-09 | **Wrong "missing report" status** for exempt, excused, inactive or non-working-day employees | M | H | Single eligibility function (spec 5.3) shared by reminders, monitors and reports; acceptance tests AC-09 / AC-10 | 4 | Open |
| R-10 | **Notifications lost** if the server crashes between saving a change and sending the notification | M | M | Transactional outbox: notification event saved in the same transaction; worker retries with backoff | 4 | Open |
| R-11 | **Concurrent edits** overwrite each other (two managers editing one task, double-submitting a report) | M | M | `row_version` optimistic locking on tasks; unique (`employee_id`,`work_date`) on reports; 409 CONFLICT handling in UI | 3–4 | Open |
| R-12 | **Metrics misused** as hidden employee ranking or dashboards showing misleading numbers | M | H | No composite score (RPT-003); every metric has a visible definition; unknown values shown as "Unknown", never 0; dashboards/exports share one query layer | 5 | Open |
| R-13 | **Scope creep** into HRMS features (leave, attendance, payroll) | M | M | Out-of-scope list in [traceability](requirements-traceability.md); changes only through approved change requests | all | Open |
| R-14 | **Secrets leak** through Git, logs or the browser | L | H | `.env` git-ignored; startup validation; log redaction; SMTP password encrypted and never returned by the API; no tokens in `localStorage` | 1–4 | Partly mitigated (Stage 1) |
| R-15 | **Unsafe file uploads** (malware, path traversal, huge files) | M | H | Type/size limits, random storage keys, private storage outside the web root, signed downloads; attachments are P1 | 3 | Open |
| R-16 | **Slow lists and reports** as data grows (500 employees target) | M | M | Indexes from spec 9.3; pagination everywhere; check query plans; load test before launch | 3–5 | Open |
| R-17 | **MariaDB 10.4 is past end of life** (no security updates) | H | L | Local development only, never production; consider upgrading XAMPP later | — | Accepted |
| R-18 | **In-memory rate limits reset on restart** and do not work across several server instances | M | M | Acceptable for one instance in V1; move to a database- or Redis-backed store before scaling out | 2 / 5 | Accepted for V1 |
| R-19 | **Beginner workflow risk:** large stages are hard to test and debug in one go | M | M | Split Stage 2 into checkpoints with a test stop after each ([D-20](open-decisions.md#d-20)) | 2 | Open (mitigation approved) |
| R-20 | **Data loss** from a bad migration or a missing backup | L | H | Reviewed migrations with tested `down` functions; backup before every production migration; restore drill documented in Stage 5 | 2–5 | Open |
