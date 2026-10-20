#!/usr/bin/env bash
# OlivePulse database backup (Stage 5E). Run as root on the server:
#   /opt/olivepulse/scripts/backup.sh [label]        e.g. backup.sh before-update
# It also runs every night at 02:45 (server time, IST) from olivepulse-backup.timer (deploy/systemd/), label "daily".
# Writes /opt/olivepulse/backups/olivepulse_prod-<date>-<label>.sql.gz (readable by olivepulse only) and removes
# backups older than KEEP_DAYS (14). Only the OlivePulse database is touched; other databases are never read.
set -euo pipefail
H=/opt/olivepulse
DB=olivepulse_prod
KEEP_DAYS=${KEEP_DAYS:-14}
# printf, not echo: echo adds a newline, which tr would turn into a trailing "-"
LABEL=$(printf '%s' "${1:-manual}" | tr -c 'A-Za-z0-9_-' '-' | cut -c1-40)
[ "$(id -u)" = 0 ] || { echo "Run as root (sudo)."; exit 1; }

FILE=$H/backups/$DB-$(date +%Y%m%d-%H%M%S)-$LABEL.sql.gz
TMP=$FILE.partial
umask 077
# --single-transaction: a consistent copy without stopping the app. Root signs in through the local socket.
mysqldump --single-transaction --routines --triggers --no-tablespaces --set-gtid-purged=OFF \
  --default-character-set=utf8mb4 "$DB" | gzip -9 > "$TMP"
# A backup is only kept if it is complete (the dump ends with "Dump completed").
if ! gzip -dc "$TMP" | tail -1 | grep -q "Dump completed"; then
  rm -f "$TMP"
  echo "BACKUP FAILED: the dump is incomplete." >&2
  exit 1
fi
mv "$TMP" "$FILE"
chown olivepulse:olivepulse "$FILE"
chmod 600 "$FILE"
echo "backup: $FILE ($(du -h "$FILE" | cut -f1))"

# Old backups (by age), never the newest one.
find "$H/backups" -maxdepth 1 -name "$DB-*.sql.gz" -mtime "+$KEEP_DAYS" ! -newer "$FILE" -print -delete |
  sed 's/^/removed old backup: /'
