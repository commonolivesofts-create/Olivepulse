#!/usr/bin/env bash
# A dry run of deploy/backup.sh and deploy/restore-test.sh for the attached files (D-111, snapshots):
#   bash deploy/tests/backup-sim.sh        (from the repository folder; also run by CI)
# It runs the REAL scripts in a temporary folder; only MySQL is a stand-in (an empty database dump, and a list of the
# files the "database" needs). Nothing on this computer or any server is changed; no root rights are needed.
#
# It proves:
#   1. every snapshot is a complete folder of the attached files;
#   2. a file already in the previous snapshot is not stored again (the same file on disk, a hard link), so each file
#      is kept about twice in total, not once per night;
#   3. the restore test checks every file the database lists by SHA-256: a missing file or a different checksum fails;
#   4. old snapshots are removed after KEEP_DAYS, and the newer snapshots keep their files.
set -euo pipefail
REPO=$(cd "$(dirname "$0")/../.." && pwd)
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
H=$WORK/opt
SHIMS=$WORK/shims
mkdir -p "$H"/{shared/uploads,scripts,backups} "$SHIMS"
FAILED=0
pass() { echo "  PASS  $*"; }
fail() { echo "  FAIL  $*"; FAILED=1; }

# ---------- Stand-ins for MySQL and chown ----------
cat > "$SHIMS/mysqldump" <<'EOF'
#!/usr/bin/env bash
echo "-- MySQL dump (stand-in)"
echo "-- Dump completed on $(date)"
EOF
cat > "$SHIMS/mysql" <<'EOF'
#!/usr/bin/env bash
# The restore test asks which files the restored database needs: answer from $NEEDED_FILE. Restoring a dump
# reads it from stdin; every other query (create/drop the scratch database, list tables) returns nothing.
case "$*" in
  *storage_key*) cat "$NEEDED_FILE" ;;
  *-e*) ;;
  *) cat > /dev/null ;;
esac
EOF
printf '#!/usr/bin/env bash\nexit 0\n' > "$SHIMS/chown"
chmod +x "$SHIMS"/*
cp "$REPO/deploy/backup.sh" "$REPO/deploy/restore-test.sh" "$H/scripts/"
chmod +x "$H/scripts/"*.sh
export OLIVEPULSE_HOME=$H OLIVEPULSE_TEST=1 NEEDED_FILE=$WORK/needed
export PATH="$SHIMS:$PATH"

# A file in the uploads folder like the API stores it: <first 2 characters>/<32-character key>.
add_file() { # key size
  mkdir -p "$H/shared/uploads/${1:0:2}"
  head -c "$2" /dev/urandom > "$H/shared/uploads/${1:0:2}/$1"
}
needs() { # the "database" lists these keys with their real checksums
  : > "$NEEDED_FILE"
  for key in "$@"; do
    echo "$key $(sha256sum "$H/shared/uploads/${key:0:2}/$key" | cut -d' ' -f1)" >> "$NEEDED_FILE"
  done
}
backup() { "$H/scripts/backup.sh" "$1" > "$WORK/out.log" 2>&1; sleep 1; }
newest_snapshot() { ls -1dt "$H"/backups/olivepulse_uploads-*/ | head -1 | sed 's:/$::'; }
inode() { stat -c %i "$1"; }
K1=aa000000000000000000000000000001
K2=bb000000000000000000000000000002
K3=cc000000000000000000000000000003

echo "backup.sh / restore-test.sh dry run (temporary folder $WORK)"

# ---------- 1. A first snapshot ----------
add_file $K1 1048576
add_file $K2 1048576
backup first
S1=$(newest_snapshot)
[ -f "$S1/aa/$K1" ] && [ -f "$S1/bb/$K2" ] && pass "the first snapshot holds every file" || { fail "first snapshot"; cat "$WORK/out.log"; }
cmp -s "$S1/aa/$K1" "$H/shared/uploads/aa/$K1" && pass "the files are exact copies" || fail "copy differs"

# ---------- 2. Unchanged files are not stored again ----------
add_file $K3 1048576
backup second
S2=$(newest_snapshot)
[ "$S2" != "$S1" ] && [ -f "$S2/cc/$K3" ] && [ -f "$S2/aa/$K1" ] && pass "the second snapshot is complete (old and new files)" ||
  fail "second snapshot"
[ "$(inode "$S2/aa/$K1")" = "$(inode "$S1/aa/$K1")" ] && pass "an unchanged file is the same file on disk in both snapshots" ||
  fail "an unchanged file was stored again"
grep -q "3 files; 1 stored new" "$WORK/out.log" && pass "only the new file was stored ($(grep '^files:' "$WORK/out.log" | sed 's/.*(//; s/)//'))" ||
  { fail "unexpected count"; cat "$WORK/out.log"; }
backup third
SNAPSHOTS_KB=$(du -skc "$H"/backups/olivepulse_uploads-*/ | tail -1 | cut -f1) # du counts a hard-linked file once
UPLOADS_KB=$(du -sk "$H/shared/uploads" | cut -f1)
[ "$SNAPSHOTS_KB" -lt $((UPLOADS_KB * 3 / 2)) ] &&
  pass "3 snapshots take ${SNAPSHOTS_KB} KB for ${UPLOADS_KB} KB of files (about one extra copy, not three)" ||
  fail "snapshots take ${SNAPSHOTS_KB} KB for ${UPLOADS_KB} KB of files"

# ---------- 3. The restore test checks every file by checksum ----------
DUMP=$(ls -1t "$H"/backups/olivepulse_prod-*-third.sql.gz | head -1)
needs $K1 $K2 $K3
if "$H/scripts/restore-test.sh" "$DUMP" > "$WORK/rt.log" 2>&1 && grep -q "FILES: 3 needed, 0 missing, 0 with a different checksum" "$WORK/rt.log" &&
  grep -q "RESTORE TEST PASSED" "$WORK/rt.log"; then
  pass "the restore test finds all 3 files with the right checksums"
else
  fail "restore test with good files"; cat "$WORK/rt.log"
fi
echo "$K1 0000000000000000000000000000000000000000000000000000000000000000" > "$NEEDED_FILE"
"$H/scripts/restore-test.sh" "$DUMP" > "$WORK/rt.log" 2>&1 || true
grep -q "1 with a different checksum" "$WORK/rt.log" && ! grep -q "RESTORE TEST PASSED" "$WORK/rt.log" &&
  pass "a different checksum fails the restore test" || { fail "checksum not checked"; cat "$WORK/rt.log"; }
needs $K1
echo "dd000000000000000000000000000004 $(printf x | sha256sum | cut -d' ' -f1)" >> "$NEEDED_FILE"
"$H/scripts/restore-test.sh" "$DUMP" > "$WORK/rt.log" 2>&1 || true
grep -q "2 needed, 1 missing" "$WORK/rt.log" && ! grep -q "RESTORE TEST PASSED" "$WORK/rt.log" &&
  pass "a missing file fails the restore test" || { fail "missing file not found"; cat "$WORK/rt.log"; }

# ---------- 4. Old snapshots go; newer ones keep their files ----------
touch -d '20 days ago' "$S1" "$H"/backups/olivepulse_prod-*-first.sql.gz
backup fourth
[ ! -d "$S1" ] && pass "a snapshot older than 14 days was removed" || fail "old snapshot kept"
grep -q "removed old file snapshot" "$WORK/out.log" && pass "the removal is reported" || fail "removal not reported"
cmp -s "$S2/aa/$K1" "$H/shared/uploads/aa/$K1" && pass "the newer snapshots still have the shared files" ||
  fail "removing an old snapshot damaged a newer one"

if [ "$FAILED" = 0 ]; then echo "backup dry run: ALL PASSED"; else echo "backup dry run: FAILED"; exit 1; fi
