#!/usr/bin/env bash
# OlivePulse restore test (Stage 8). Proves a backup can really be restored. Run as root on the server:
#   /opt/olivepulse/scripts/restore-test.sh                 makes a fresh backup now and tests it (exact comparison)
#   /opt/olivepulse/scripts/restore-test.sh <backup file>   tests an older backup (tables the app has written to
#                                                           since then will differ — that is expected)
# Steps: restore the backup into a separate scratch database (olivepulse_restore_check) → count the rows of every
# table there and in the live database → print both side by side → check that every attached file is in the file
# snapshot of the same backup, by SHA-256 checksum (D-111) → delete the scratch database again.
# The live database is only read. Nothing else on the server is touched.
set -euo pipefail
# For deploy/tests/backup-sim.sh only: OLIVEPULSE_HOME and OLIVEPULSE_TEST. Never set them on the server.
H=${OLIVEPULSE_HOME:-/opt/olivepulse}
LIVE=olivepulse_prod
SCRATCH=olivepulse_restore_check
[ -n "${OLIVEPULSE_TEST:-}" ] || [ "$(id -u)" = 0 ] || { echo "Run as root (sudo)."; exit 1; }

if [ -n "${1:-}" ]; then
  FILE=$1
  FRESH=0
else
  $H/scripts/backup.sh restore-test
  FILE=$(ls -1t $H/backups/$LIVE-*-restore-test.sql.gz | head -1)
  FRESH=1
fi
[ -f "$FILE" ] || { echo "No such backup: $FILE"; exit 1; }

drop_scratch() { mysql -e "DROP DATABASE IF EXISTS \`$SCRATCH\`"; }
trap drop_scratch EXIT
drop_scratch
mysql -e "CREATE DATABASE \`$SCRATCH\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"

echo "restoring $(basename "$FILE") into $SCRATCH…"
START=$(date +%s)
gzip -dc "$FILE" | mysql "$SCRATCH"
echo "restored in $(($(date +%s) - START)) s"

tables() {
  mysql -N -e "SELECT table_name FROM information_schema.tables
               WHERE table_schema='$1' AND table_type='BASE TABLE' ORDER BY table_name"
}
rows() { mysql -N -e "SELECT COUNT(*) FROM \`$1\`.\`$2\`" </dev/null; }

DIFF=0
TOTAL_LIVE=0
TOTAL_RESTORED=0
printf '%-34s %10s %10s  %s\n' TABLE LIVE RESTORED RESULT
while read -r t; do
  live=$(rows "$LIVE" "$t")
  if [ -n "$(mysql -N -e "SHOW TABLES FROM \`$SCRATCH\` LIKE '$t'" </dev/null)" ]; then
    restored=$(rows "$SCRATCH" "$t")
  else
    restored=missing
  fi
  if [ "$live" = "$restored" ]; then result=OK; else result=DIFFERENT; DIFF=$((DIFF + 1)); fi
  printf '%-34s %10s %10s  %s\n' "$t" "$live" "$restored" "$result"
  TOTAL_LIVE=$((TOTAL_LIVE + live))
  [ "$restored" = missing ] || TOTAL_RESTORED=$((TOTAL_RESTORED + restored))
done < <(tables "$LIVE")
EXTRA=$(comm -13 <(tables "$LIVE" | sort) <(tables "$SCRATCH" | sort) | tr '\n' ' ')
[ -z "$EXTRA" ] || { echo "only in the backup: $EXTRA"; DIFF=$((DIFF + 1)); }
printf '%-34s %10s %10s\n' "ALL TABLES ($(tables "$LIVE" | wc -l))" "$TOTAL_LIVE" "$TOTAL_RESTORED"

# The attached files (D-111): every file the restored database still needs must be in the file snapshot made with
# the same backup (or, for backups from before the snapshots, its .tar.gz archive), with the same SHA-256 checksum.
# (Removed files are needed for 30 days, until the worker deletes them.)
BASE=$(dirname "$FILE")/$(basename "$FILE" .sql.gz | sed 's/^olivepulse_prod-/olivepulse_uploads-/')
NEEDED=$(mysql -N -e "SELECT storage_key, checksum FROM \`$SCRATCH\`.task_attachments
                        WHERE deleted_at IS NULL OR deleted_at > NOW() - INTERVAL 30 DAY
                      UNION ALL SELECT storage_key, checksum FROM \`$SCRATCH\`.daily_report_attachments
                        WHERE deleted_at IS NULL OR deleted_at > NOW() - INTERVAL 30 DAY" </dev/null 2>/dev/null || true)
FILES_BAD=0
if [ -z "$NEEDED" ]; then
  echo "FILES: none attached in this backup"
else
  if [ -d "$BASE" ]; then
    FILES_DIR=$BASE
  elif [ -f "$BASE.tar.gz" ]; then
    UNPACKED=$(mktemp -d)
    trap 'drop_scratch; rm -rf "$UNPACKED"' EXIT
    tar -xzf "$BASE.tar.gz" -C "$UNPACKED"
    FILES_DIR=$UNPACKED/uploads
  else
    FILES_DIR=
  fi
  if [ -z "$FILES_DIR" ]; then
    echo "FILES: the database lists $(echo "$NEEDED" | wc -l) file(s), but $(basename "$BASE") is missing"
    FILES_BAD=1
  else
    missing=0
    wrong=0
    while read -r key checksum; do
      path="$FILES_DIR/${key:0:2}/$key"
      if [ ! -f "$path" ]; then missing=$((missing + 1));
      elif [ "$(sha256sum "$path" | cut -d' ' -f1)" != "$checksum" ]; then wrong=$((wrong + 1)); fi
    done <<< "$NEEDED"
    echo "FILES: $(echo "$NEEDED" | wc -l) needed, $missing missing, $wrong with a different checksum ($(basename "$BASE"))"
    [ "$missing" = 0 ] && [ "$wrong" = 0 ] || FILES_BAD=1
  fi
fi
[ "$FILES_BAD" = 0 ] || DIFF=$((DIFF + 1))

if [ "$DIFF" = 0 ]; then
  echo "RESTORE TEST PASSED: every table restored with the same number of rows, and every file is in the backup."
elif [ "$FRESH" = 1 ]; then
  echo "RESTORE TEST: $DIFF problem(s). If the app was in use during the test (e.g. sign-ins), run it again."
  exit 1
else
  echo "$DIFF problem(s) — tables that differ are expected for an older backup if the app has been used since."
fi
# The scratch database (and any unpacked archive) are deleted by the trap above.
