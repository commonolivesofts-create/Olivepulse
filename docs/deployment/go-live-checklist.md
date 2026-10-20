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
