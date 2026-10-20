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
