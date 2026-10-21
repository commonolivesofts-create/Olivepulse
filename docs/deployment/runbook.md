# OlivePulse — server runbook

How to look after OlivePulse on the production server (`72.61.171.56`, Ubuntu 24.04). Everything here is run as
`root` over SSH (`ssh root@72.61.171.56`) unless it says *PowerShell on your computer*.

> **Status:** Stage 8 wrote **Backups**, Stage 9 **Monitoring**, **Server sign-in (SSH)** and **Update from GitHub**. Starting, stopping,
> updating, rolling back, changing the domain and emergency sign-in help are added in Stage 10.

Only OlivePulse is touched by these commands: its folder `/opt/olivepulse`, its database `olivepulse_prod`, and its
services `olivepulse-api`, `olivepulse-worker`, `olivepulse-backup` and `olivepulse-monitor`. The Helpdesk system on
the same server is independent — never stop, restart or change it from here.

## Backups

### What happens by itself

| When | What | Where |
|---|---|---|
| Every night at **02:45** (server time, IST) | A full database backup **and the attached files**, label `daily` (`olivepulse-backup.timer`) | `/opt/olivepulse/backups/` |
| Before every update (`deploy.sh`) | The same, label `before-<version>` | same folder |
| Always | Backups older than **14 days** are deleted; the newest is never deleted | — |

Each backup is `olivepulse_prod-<date>-<time>-<label>.sql.gz` (the database) and, once files have been attached, the
folder `olivepulse_uploads-<same date and time>-<label>/` (a **snapshot** of the files, D-111), readable by the
`olivepulse` user only. A backup is kept only if it is complete; an incomplete one is deleted and the run fails.

Files never change once attached, so a snapshot shares the files that were already in the previous snapshot (hard
links) and stores only new ones: every snapshot is a complete folder, but each file takes disk space about twice in
total (the live copy and the backups), not once per night. `du -sh /opt/olivepulse/backups` shows the real space.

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
$dir = "C:\Users\Olive_School_006\Documents\olivepulse-backups"; New-Item -ItemType Directory -Force $dir | Out-Null; $f = ssh root@72.61.171.56 "ls -1t /opt/olivepulse/backups/olivepulse_prod-*.sql.gz | head -1; find /opt/olivepulse/backups -maxdepth 1 -type d -name 'olivepulse_uploads-*' -printf '%T@ %p\n' | sort -nr | head -1 | cut -d' ' -f2"; foreach ($x in $f) { scp -r "root@72.61.171.56:$x" $dir }
```

It creates the folder if needed and copies the newest database backup — and the newest file snapshot (a folder with
all attached files), once there is one — into it. Run it once a week (for example every Monday
morning), and delete copies in that folder that are older than a few months.

> **Keep this folder private.** A backup contains all company data, including people's names, email addresses,
> password hashes and every attached file. Don't put it in Git, a shared drive or a shared cloud folder.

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
every table there and in the live database, prints both side by side, checks that every attached file the database
lists is in the file snapshot of the same backup with the same SHA-256 checksum (`FILES: … needed, 0 missing, 0 with a different checksum`), and
deletes the scratch database and the unpacked files again. The live database is only read and OlivePulse keeps
running. The last line must say
`RESTORE TEST PASSED: every table restored with the same number of rows, and every file is in the backup.`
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

   And the files of the same backup (the `olivepulse_uploads-…` snapshot folder with the same date and time), keeping
   today's folder aside:

   ```bash
   mv /opt/olivepulse/shared/uploads /opt/olivepulse/shared/uploads.before-restore
   cp -a /opt/olivepulse/backups/<snapshot folder> /opt/olivepulse/shared/uploads
   chown -R olivepulse:olivepulse /opt/olivepulse/shared/uploads && chmod 700 /opt/olivepulse/shared/uploads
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

## Monitoring

### What is checked, and when you get an email

`olivepulse-monitor.timer` runs `npm run monitor` every 5 minutes (at :02, :07, :12 …). Each run checks:

| Check | A problem when | What to do |
|---|---|---|
| **API** | `http://127.0.0.1:4000/api/v1/ready` does not answer "ready" — **2 runs in a row** (10 minutes), so a restart during an update is not reported | `systemctl status olivepulse-api`, `journalctl -u olivepulse-api -n 50`; often the database (next line) |
| **Website** | `https://<domain>/api/v1/ready` (through Nginx and HTTPS) fails — 2 runs in a row | `nginx -t`, `systemctl status nginx` (shared with Helpdesk: only **reload**, never stop it) |
| **Background worker** | No reminder round for 15 minutes, or a job failed in the last hour | `systemctl status olivepulse-worker`, `journalctl -u olivepulse-worker -n 50`; Admin → **System status** |
| **Email** | The last 3 emails all failed, or real emails are off | Administration → **Email** → send a test email (often an expired app password) |
| **Room for backups** | Free space is less than **twice** the attached files plus the database, so the next nightly backups may not fit (D-111) | `du -sh /opt/olivepulse/shared/uploads /opt/olivepulse/backups`; remove old backups you have downloaded, or add disk space |
| **Disk space** | The disk is 80% full or more, **or less than 10 GB is free** | `df -h`, `du -sh /opt/olivepulse/* /var/log/* \| sort -h` |
| **HTTPS certificate** | Under 14 days left (renewal normally happens at 30) | `certbot renew --cert-name olivepulse --dry-run`, see why it fails |
| **Database backup** | No backup newer than 26 hours | `journalctl -u olivepulse-backup -n 20`; [Backups](#backups) |

The email goes to **every active Admin**, one email each, through the app's own email settings (Administration →
Email). You get one when a problem starts, a reminder every 6 hours while it lasts, and one "working again" email when
it is fixed. The subject is `OlivePulse server alert` or `OlivePulse server: working again`.

> **What it cannot tell you** (risk R-25): if the whole server is down, nothing runs; if the database is down or email
> is broken, the email cannot be sent — the problem is then only in the log below. That is why the go-live checklist
> recommends a free outside uptime check.

### Look at it yourself

```bash
systemctl list-timers olivepulse-monitor.timer               # when it runs next
journalctl -u olivepulse-monitor -n 30 --no-pager            # the last results (OK / PROBLEM lines)
cd /opt/olivepulse/current/server && sudo -u olivepulse /opt/olivepulse/node/bin/node src/scripts/monitor.js --backups /opt/olivepulse/backups --state /tmp/monitor-check.json
```

The last command runs every check now and prints the results (with its own state file, so the timer's memory of
what was reported is not changed). Add `--test-email` to also send a test alert to every Admin.

### Logs and log rotation

Nothing to set up — and nothing that would change Helpdesk:

- The API, worker, backup and monitor write to the system log (`journalctl -u olivepulse-…`). The server's log is
  already capped at **1 GB and 7 days** (`/etc/systemd/journald.conf`, shared by everything on the server —
  leave it as it is).
- Nginx writes OlivePulse's visits to `/var/log/nginx/olivepulse.access.log` and errors to `olivepulse.error.log`. The
  standard Nginx rotation (`/etc/logrotate.d/nginx`) already rotates every `*.log` there daily and keeps 14 days.

### Install or reinstall the timer

```bash
install -m 644 /opt/olivepulse/current/deploy/systemd/olivepulse-monitor.{service,timer} /etc/systemd/system/
systemctl daemon-reload && systemctl enable --now olivepulse-monitor.timer
```

To pause it (for example during long maintenance): `systemctl stop olivepulse-monitor.timer`; start it again with
`systemctl start olivepulse-monitor.timer`.

## Server sign-in (SSH)

Since 2026-10-20 the server accepts **keys only** — no SSH passwords (set in
`/etc/ssh/sshd_config.d/10-olivepulse-hardening.conf`). `root` may still sign in, with a key.

- **If SSH does not let you in:** use the provider's **web console** in its control panel; it signs in with root's
  password and does not use SSH.
- **Add a key for another person** (for example the other operator): they create a key on their computer
  (`ssh-keygen -t ed25519` in PowerShell) and send you the **`.pub`** file only — never the other file. Add its one
  line to the end of `/root/.ssh/authorized_keys` (or `/home/<user>/.ssh/authorized_keys`), then they test with
  `ssh root@72.61.171.56 "whoami"`.
- **Remove a key:** delete its line from that file.
- **Undo keys-only** (allow passwords again): `rm /etc/ssh/sshd_config.d/10-olivepulse-hardening.conf && systemctl reload ssh`.
- **After any change** to the SSH settings: `sshd -t` first (it must print nothing), then `systemctl reload ssh`, and
  test in a **new** window while the old one stays open.

## Update from GitHub (the "Deploy to VPS" button)

Push your changes to GitHub as usual, wait until **CI** is green for that push, then:

1. GitHub → the **Olivepulse** repository → **Actions** → **Deploy to VPS** (left) → **Run workflow**.
2. Leave **ref** as `main` (or type a tag or commit id), tick **with_tests** if you want the server tests run on the
   server first, and click the green **Run workflow** button.
3. Open the run and watch the log. It ends with `done: <version> is live.` — or with an error, in which case the old
   version keeps running.

What it does:

- **Checks that CI passed** for that exact commit and stops if not (`skip_ci_check` is for emergencies only).
- Signs in to the server with the `VPS_DEPLOY_KEY` secret and runs **`deploy.sh` for that commit**: a backup first,
  migrations, the switch, a restart (about 2 seconds without OlivePulse), the health check, and an automatic switch
  back if the new version does not answer. It also installs the OlivePulse timers in `deploy/systemd/`.
- Only one deploy runs at a time. Helpdesk is not touched.
- Safeguards since the [incident of 2026-10-20](incident-2026-10-20.md): a version that brings a newer `deploy.sh` lets
  that script do its update; the new version's **settings are checked before anything stops** (a missing setting stops
  the update with a message, the running version keeps running); every restart, including the switch-back, first
  clears systemd's restart block. Proved by `deploy/tests/deploy-sim.sh` in CI.

**Why the key is safe:** in `/root/.ssh/authorized_keys` its line starts with
`command="/opt/olivepulse/scripts/ci-deploy.sh",restrict`. Whatever a connection with that key asks for, the server
only runs `ci-deploy.sh`, which accepts nothing but `deploy <full commit id> [--with-tests]` — no shell, no files, no
forwarding. The workflow also checks the server's host key, so it never talks to a server pretending to be yours.

> **Anyone who can push to `main` and run workflows can now change what runs on the server** (risk R-26). Keep
> two-step sign-in on for every GitHub account with write access to the repository.

### Set up once (or replace the key)

1. On your computer (PowerShell) make a key **without a passphrase** (GitHub must use it unattended):
   `ssh-keygen -t ed25519 -N '""' -C olivepulse-github-actions -f $HOME\.ssh\olivepulse_github_deploy`
2. On the server, add its **public** half, locked to the deploy script, to the end of `/root/.ssh/authorized_keys`:
   `command="/opt/olivepulse/scripts/ci-deploy.sh",restrict ` followed by the content of
   `olivepulse_github_deploy.pub`.
3. GitHub → repository → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**: name
   `VPS_DEPLOY_KEY`, value = the whole **private** file (in PowerShell:
   `Get-Content $HOME\.ssh\olivepulse_github_deploy -Raw | Set-Clipboard`, then paste). Then delete the private file
   from your computer: `Remove-Item $HOME\.ssh\olivepulse_github_deploy` — only GitHub needs it.

**Stop GitHub deploys at once:** delete that line from `/root/.ssh/authorized_keys` on the server (and the secret on
GitHub). **If the server's address or host key changes:** update `VPS_HOST` and `VPS_HOST_KEY` at the top of
`.github/workflows/deploy.yml` (`ssh-keyscan -t ed25519 <address>`).

You can still update by hand on the server: `/opt/olivepulse/scripts/deploy.sh` (see the top of that script).

## Attachments (uploads)

Files attached to tasks and daily updates (D-103 … D-112, [stage-6-plan.md](../architecture/stage-6-plan.md)):

- **Where:** `/opt/olivepulse/shared/uploads/` — outside the website folder and the version folders, so updates and
  rollbacks keep them. Owner `olivepulse`, mode 700. Each file has a random 32-character name in a two-character
  sub-folder; the real name is only in the database. `UPLOAD_DIR` in `server.env` points there (added by
  `deploy.sh` when missing — the API refuses to start in production without it).
- **Limits:** 10 MB per file; 10 files per task, 5 per daily update; 60 uploads per person per 15 minutes.
- **Removed files** disappear from the screens at once; the worker deletes them from disk 30 days later.
- **Backups:** in the nightly backup (snapshot folder `olivepulse_uploads-…/`, see [Backups](#backups)); the restore
  test checks them by checksum; the weekly download includes the newest snapshot.
- **Disk:** the monitor warns at 80% full. `du -sh /opt/olivepulse/shared/uploads /opt/olivepulse/backups` shows the space
  the files and their backups take.

### Once, on the day attachments are first deployed: the Nginx upload limit

The website allows 1 MB per request. Uploads need 11 MB on the two upload addresses only. Add these two blocks to
`/etc/nginx/sites-available/olivepulse` (OlivePulse's own file — never another site's), just **above**
`location /api/ {`:

```nginx
    # Attachments (D-105): 10 MB files, on the two upload addresses only.
    location ~ ^/api/v1/tasks/[0-9]+/attachments$ {
        client_max_body_size 11m;
        proxy_pass http://127.0.0.1:4000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 120s;
    }
    location ~ ^/api/v1/daily-reports/days/[^/]+/attachments$ {
        client_max_body_size 11m;
        proxy_pass http://127.0.0.1:4000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 120s;
    }
```

Then `nginx -t` (it must say *syntax is ok* and *test is successful*) and `systemctl reload nginx` — a reload keeps
Helpdesk running; never `restart` or `stop` Nginx. Undo: delete the two blocks, `nginx -t`, reload.
