#!/usr/bin/env bash
# OlivePulse backup: the database and the attached files (Stage 5E, D-111). Run as root on the server:
#   /opt/olivepulse/scripts/backup.sh [label]        e.g. backup.sh before-update
# It also runs every night at 02:45 (server time, IST) from olivepulse-backup.timer (deploy/systemd/), label "daily".
# Writes /opt/olivepulse/backups/olivepulse_prod-<date>-<label>.sql.gz and, when there are attachments,
# olivepulse_uploads-<same date>-<label>.tar.gz (both readable by olivepulse only), and removes backups older than
# KEEP_DAYS (14). The files are packed after the database, so every file the database lists is in the archive (removed
# files stay on disk for 30 days). Only OlivePulse's database and folders are touched; other databases are never read.
set -euo pipefail
H=/opt/olivepulse
DB=olivepulse_prod
KEEP_DAYS=${KEEP_DAYS:-14}
# printf, not echo: echo adds a newline, which tr would turn into a trailing "-"
LABEL=$(printf '%s' "${1:-manual}" | tr -c 'A-Za-z0-9_-' '-' | cut -c1-40)
[ "$(id -u)" = 0 ] || { echo "Run as root (sudo)."; exit 1; }

STAMP=$(date +%Y%m%d-%H%M%S)
FILE=$H/backups/$DB-$STAMP-$LABEL.sql.gz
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

# The attached files (D-111): one archive of the uploads folder, written to a temporary name first.
UPLOADS=$H/shared/uploads
if [ -d "$UPLOADS" ] && [ -n "$(ls -A "$UPLOADS" 2>/dev/null)" ]; then
  ARCHIVE=$H/backups/olivepulse_uploads-$STAMP-$LABEL.tar.gz
  tar -czf "$ARCHIVE.partial" -C "$H/shared" uploads
  gzip -t "$ARCHIVE.partial"
  mv "$ARCHIVE.partial" "$ARCHIVE"
  chown olivepulse:olivepulse "$ARCHIVE"
  chmod 600 "$ARCHIVE"
  echo "files:  $ARCHIVE ($(du -h "$ARCHIVE" | cut -f1), $(tar -tzf "$ARCHIVE" | grep -vc '/$') files)"
fi

# Old backups (by age), never the newest one.
find "$H/backups" -maxdepth 1 \( -name "$DB-*.sql.gz" -o -name "olivepulse_uploads-*.tar.gz" \) \
  -mtime "+$KEEP_DAYS" ! -newer "$FILE" -print -delete |
  sed 's/^/removed old backup: /'
