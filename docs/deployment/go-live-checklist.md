# OlivePulse — go-live checklist

Tick each line before OlivePulse is used for real work. Stage 8 started this list with the backup items; Stage 10
completes it.

## Backups

- [x] Nightly database backup at 02:45 IST, kept 14 days (`olivepulse-backup.timer`) — Stage 8, 2026-10-20
- [x] A backup before every update (`deploy.sh`)
- [x] A real restore test passed (`restore-test.sh`: 37 tables, same row counts) — Stage 8, 2026-10-20
- [ ] Turn on automatic VPS backups or snapshots in the provider's control panel, and note how often they run:
      ______________________
- [ ] The weekly download of the newest backup to your computer is in your calendar
      ([runbook → Backups](runbook.md#download-the-newest-backup-to-your-computer--do-this-every-week))
- [ ] A copy of `/opt/olivepulse/shared/server.env` is kept privately on your computer (see the runbook)
- [ ] A monthly restore test is in your calendar

## Monitoring and server security

- [ ] Server check every 5 minutes, alerts emailed to the Admins (`olivepulse-monitor.timer`) — installed with the Stage 5E-9 update
- [ ] The trial alert and "working again" emails of 2026-10-20 arrived in the Admin mailbox
- [ ] Recommended: a free outside uptime check on `https://72-61-171-56.sslip.io/api/v1/ready` (after a domain change:
      the new address) that emails you when the site does not answer — the only alert if the whole server is down
- [x] SSH: keys only, root with a key, fail2ban, firewall (22, 80, 443 only), automatic security updates — 2026-10-20
- [ ] The other operator has signed in once since the keys-only change (or uses only the web console)

## HRMS — data protection and migrations (Stage 15B, row 192)

Before the HRMS is used for real work on the server:

**Migrations**
- [ ] Test the HRMS migrations on a **copy** of the production database first: restore last night's backup into a
      scratch database (runbook → Restore, with a new database name), point a copy of the server at it, run
      `npm run db:migrate` and `npm run db:seed`, and check that the server starts. Only then let `deploy.sh` run them on
      the real database. The HRMS adds the blueprint tables 38–110 (73 tables); migrations only ever add,
      never delete people, history or payroll.
- [ ] After the update: `npm run db:migrate:status` shows every migration as `up`.

**Secrets**
- [ ] `PAYROLL_SECRET_KEY` (in `/opt/olivepulse/shared/server.env`) is set to a long random value and **a copy is kept
      privately off the server**, together with the `server.env` copy above. Bank account numbers and other private
      payroll fields are encrypted with it: **without this key they can never be read again**, even from a backup. Never
      change it once payroll data exists.
- [ ] `server.env` stays readable only by the server account (`chmod 600`) and is never committed or emailed.

**Files**
- [x] HR documents, request attachments and payslip-related files live in the uploads folder, which the nightly
      backup already snapshots (`olivepulse_uploads-…`) — Stage 8.
- [ ] Watch "Room for backups" in the runbook: employee documents make the uploads folder grow.

**Retention** (keep legally required HR history)
- Nothing in the HRMS deletes history: separated employees become inactive; attendance revisions, leave ledger,
  employment records, payroll months, payslip versions, requests and the audit log are kept. Removed documents and
  files are hidden, not deleted.
- [ ] Decide how long backups are kept beyond the 14 nightly ones (for example one monthly backup for a year) and note it
      here: ______________________
- [ ] Raw biometric logs are never deleted automatically (row 189); if the database grows too large, ask before removing
      anything older than the legally required period.

**Acceptance**
- [ ] The automated HRMS acceptance suite passes (`docs/testing/hrms-acceptance.md`).
- [ ] The four manual checks with the real device in that document were done on: ______________________
