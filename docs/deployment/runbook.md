# OlivePulse — server runbook

How to look after OlivePulse on the production server (`72.61.171.56`, Ubuntu 24.04). Everything here is run as
`root` over SSH (`ssh root@72.61.171.56`) unless it says *PowerShell on your computer*.

> **Status:** Stage 8 wrote the **Backups** section. Starting, stopping, updating, rolling back, changing the domain,
> emergency sign-in help and monitoring are added in Stage 10.

Only OlivePulse is touched by these commands: its folder `/opt/olivepulse`, its database `olivepulse_prod`, and its
services `olivepulse-api`, `olivepulse-worker` and `olivepulse-backup`. The Helpdesk system on the same server is
independent — never stop, restart or change it from here.

## Backups

### What happens by itself

| When | What | Where |
|---|---|---|
| Every night at **02:45** (server time, IST) | A full database backup, label `daily` (`olivepulse-backup.timer`) | `/opt/olivepulse/backups/` |
| Before every update (`deploy.sh`) | A backup, label `before-<version>` | same folder |
| Always | Backups older than **14 days** are deleted; the newest is never deleted | — |

Each file is `olivepulse_prod-<date>-<time>-<label>.sql.gz`, readable by the `olivepulse` user only. A backup is kept
only if it is complete; an incomplete one is deleted and the run fails.

> **All these backups are on the same server.** If the server itself is lost, they are lost with it. Your protection
> against that is the weekly download below plus the provider's VPS backups or snapshots (see the
> [go-live checklist](go-live-checklist.md)). See risk R-24 in the [risk log](../architecture/risk-log.md).

### Check the backups

```bash
ls -lh /opt/olivepulse/backups                    # the files, newest last
systemctl list-timers olivepulse-backup.timer     # when the next nightly backup runs
journalctl -u olivepulse-backup -n 20 --no-pager  # what the last runs said
```

### Make a backup now

```bash
/opt/olivepulse/scripts/backup.sh manual
```

### Download the newest backup to your computer — **do this every week**

*PowerShell on your computer* (it uses your SSH key, like `ssh root@72.61.171.56`):

```powershell
$dir = "C:\Users\Olive_School_006\Documents\olivepulse-backups"; New-Item -ItemType Directory -Force $dir | Out-Null; $f = ssh root@72.61.171.56 "ls -1t /opt/olivepulse/backups/olivepulse_prod-*.sql.gz | head -1"; scp "root@72.61.171.56:$f" $dir
```

It creates the folder if needed and copies the newest backup into it. Run it once a week (for example every Monday
morning), and delete copies in that folder that are older than a few months.

> **Keep this folder private.** A backup contains all company data, including people's names, email addresses and
> password hashes. Don't put it in Git, a shared drive or a shared cloud folder.

Also keep a copy of the server settings file — without it, two-step sign-in codes and the email password stored in
the app cannot be read, even from a good backup. Download it again whenever it changes (the file contains secrets;
keep it in the same private folder):

```powershell
scp root@72.61.171.56:/opt/olivepulse/shared/server.env "C:\Users\Olive_School_006\Documents\olivepulse-backups\server.env"
```

### Test that a backup can be restored — once a month, and after big changes

```bash
/opt/olivepulse/scripts/restore-test.sh
```

It makes a fresh backup, restores it into a separate scratch database (`olivepulse_restore_check`), counts the rows of
every table there and in the live database, prints both side by side and deletes the scratch database again. The
live database is only read and OlivePulse keeps running. The last line must say
`RESTORE TEST PASSED: every table restored with the same number of rows.`
(If someone used the app during the few seconds of the test, a table such as `audit_logs` may differ — run it again.)

To test an older backup: `/opt/olivepulse/scripts/restore-test.sh /opt/olivepulse/backups/<file>` — tables the app has
written to since then will differ; that is expected.

### Restore a backup for real

This **replaces everything in the live database** with the backup: anything entered after the backup was made is
lost. Only do it when the data is really damaged, and tell the users first.

1. Choose the file (`ls -lh /opt/olivepulse/backups`) and check it can be restored:
   `/opt/olivepulse/scripts/restore-test.sh /opt/olivepulse/backups/<file>`
   (For a copy from your computer, first upload it:
   `scp "C:\Users\Olive_School_006\Documents\olivepulse-backups\<file>" root@72.61.171.56:/opt/olivepulse/backups/`
   in PowerShell.)
2. Keep today's state too, in case you need it later: `/opt/olivepulse/scripts/backup.sh before-restore`
3. Stop OlivePulse (only OlivePulse): `systemctl stop olivepulse-api olivepulse-worker`
4. Empty the database and restore the backup into it (the database users and their rights are kept):

   ```bash
   mysql -e "DROP DATABASE olivepulse_prod; CREATE DATABASE olivepulse_prod CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
   gzip -dc /opt/olivepulse/backups/<file> | mysql olivepulse_prod
   ```

5. Start OlivePulse again:
   - If the backup was made **before an update that changed the database** (a `before-<version>` backup, or any backup
     older than the current version), also go back to the code of that time: `/opt/olivepulse/scripts/rollback.sh --list`,
     then `/opt/olivepulse/scripts/rollback.sh <folder>` — it starts the services itself.
   - Otherwise: `systemctl start olivepulse-api olivepulse-worker`
6. Check: `curl -s http://127.0.0.1:4000/api/v1/ready` answers `ready`, and you can sign in at
   https://72-61-171-56.sslip.io.

### Change the nightly time or how long backups are kept

- The time: edit `OnCalendar=` in `/etc/systemd/system/olivepulse-backup.timer` (the copy in Git is
  `deploy/systemd/olivepulse-backup.timer`), then `systemctl daemon-reload`.
- How long: `KEEP_DAYS` in `deploy/backup.sh` (default 14). Disk space is not a concern at today's size (about 16 KB
  per backup).

### Install or reinstall the timer

The files are in Git under `deploy/systemd/`. `deploy.sh` installs the scripts (`/opt/olivepulse/scripts`) by itself;
the timer files are copied once by hand:

```bash
install -m 644 /opt/olivepulse/current/deploy/systemd/olivepulse-backup.{service,timer} /etc/systemd/system/
systemctl daemon-reload && systemctl enable --now olivepulse-backup.timer
```
