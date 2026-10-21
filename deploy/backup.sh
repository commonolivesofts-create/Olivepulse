#!/usr/bin/env bash
# OlivePulse backup: the database and the attached files (Stage 5E, D-111). Run as root on the server:
#   /opt/olivepulse/scripts/backup.sh [label]        e.g. backup.sh before-update
# It also runs every night at 02:45 (server time, IST) from olivepulse-backup.timer (deploy/systemd/), label "daily".
# Writes /opt/olivepulse/backups/olivepulse_prod-<date>-<label>.sql.gz and, once files have been attached, a snapshot
# folder olivepulse_uploads-<same date>-<label>/ (both readable by olivepulse only), and removes backups older than
# KEEP_DAYS (14).
#
# File snapshots (D-111, option A of 2026-10-21): attached files never change once saved, so each snapshot hard-links the
# files that were already in the previous snapshot (rsync --link-dest) and copies only new ones. Every snapshot is a
# complete folder you can restore from, but each file is stored about twice in total (the live copy and the backups),
# not once per night. The files are copied after the database, so every file the database lists is in the snapshot
# (removed files stay on disk for 30 days). Only OlivePulse's database and folders are touched.
#
# For deploy/tests/backup-sim.sh only: OLIVEPULSE_HOME and OLIVEPULSE_TEST. Never set them on the server.
set -euo pipefail
H=${OLIVEPULSE_HOME:-/opt/olivepulse}
DB=olivepulse_prod
KEEP_DAYS=${KEEP_DAYS:-14}
# printf, not echo: echo adds a newline, which tr would turn into a trailing "-"
LABEL=$(printf '%s' "${1:-manual}" | tr -c 'A-Za-z0-9_-' '-' | cut -c1-40)
[ -n "${OLIVEPULSE_TEST:-}" ] || [ "$(id -u)" = 0 ] || { echo "Run as root (sudo)."; exit 1; }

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

# The attached files (D-111): a snapshot folder; files already in the newest snapshot are hard links to it.
UPLOADS=$H/shared/uploads
if [ -d "$UPLOADS" ] && [ -n "$(ls -A "$UPLOADS" 2>/dev/null)" ]; then
  SNAP=$H/backups/olivepulse_uploads-$STAMP-$LABEL
  PREVIOUS=$(ls -1dt "$H"/backups/olivepulse_uploads-*/ 2>/dev/null | head -1 | sed 's:/$::' || true)
  LINK=()
  if [ -n "$PREVIOUS" ]; then LINK=(--link-dest="$PREVIOUS"); fi
  rm -rf "$SNAP.partial"
  rsync -a "${LINK[@]}" "$UPLOADS/" "$SNAP.partial/"
  mv "$SNAP.partial" "$SNAP"
  touch "$SNAP" # its age is the backup's age (rsync copied the uploads folder's own date)
  chown -R olivepulse:olivepulse "$SNAP"
  chmod 700 "$SNAP"
  TOTAL=$(find "$SNAP" -type f | wc -l)
  NEW=$(find "$SNAP" -type f -links 1 | wc -l)
  echo "files:  $SNAP ($TOTAL files; $NEW stored new, the others shared with earlier snapshots)"
fi

# Old backups (by age), never the newest one. (olivepulse_uploads-*.tar.gz: archives from before the snapshots.)
find "$H/backups" -maxdepth 1 \( -name "$DB-*.sql.gz" -o -name "olivepulse_uploads-*.tar.gz" \) \
  -mtime "+$KEEP_DAYS" ! -newer "$FILE" -print -delete |
  sed 's/^/removed old backup: /'
find "$H/backups" -mindepth 1 -maxdepth 1 -type d -name "olivepulse_uploads-*" -mtime "+$KEEP_DAYS" ! -newer "$FILE" \
  -print -exec rm -rf {} + |
  sed 's/^/removed old file snapshot: /'
