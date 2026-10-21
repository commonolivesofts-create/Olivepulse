#!/usr/bin/env bash
# OlivePulse update (Stage 5E). Run as root on the server:
#   /opt/olivepulse/scripts/deploy.sh                 the latest main from GitHub
#   /opt/olivepulse/scripts/deploy.sh <commit|tag>    a specific version
#   /opt/olivepulse/scripts/deploy.sh --with-tests    also run the server tests on olivepulse_test first
#
# Steps: fetch → a new version folder → if that version brings a newer deploy.sh, install its scripts and let it do
# the rest → install and build → server tests (optional) → prepare and CHECK THE SETTINGS this version needs (the old
# version keeps running if anything is missing) → BACKUP (database and files) → migrations (with the migration user)
# → services and timers → switch "current" → restart → health check. If the new version does not answer, it switches
# back to the previous one by itself, after clearing systemd's restart block (incident 2026-10-20,
# docs/deployment/incident-2026-10-20.md). Old version folders: the last 5 are kept.
# Only OlivePulse is touched (its folders, its database, its two services).
#
# For the test in deploy/tests/deploy-sim.sh only: OLIVEPULSE_HOME, OLIVEPULSE_UNIT_DIR, OLIVEPULSE_LOCK,
# OLIVEPULSE_HEALTH_WAIT and OLIVEPULSE_TEST move it into a temporary folder. Never set them on the server.
set -euo pipefail
H=${OLIVEPULSE_HOME:-/opt/olivepulse}
UNIT_DIR=${OLIVEPULSE_UNIT_DIR:-/etc/systemd/system}
LOCK=${OLIVEPULSE_LOCK:-/run/olivepulse-deploy.lock}
HEALTH_WAIT=${OLIVEPULSE_HEALTH_WAIT:-30}
SERVICES=(olivepulse-api olivepulse-worker)
REF=origin/main
WITH_TESTS=0
for arg in "$@"; do
  case "$arg" in
    --with-tests) WITH_TESTS=1 ;;
    -*) echo "Unknown option $arg"; exit 1 ;;
    *) REF=$arg ;;
  esac
done
[ -n "${OLIVEPULSE_TEST:-}" ] || [ "$(id -u)" = 0 ] || { echo "Run as root (sudo)."; exit 1; }
# One update at a time. A newer deploy.sh started by an older one (step 2) keeps the lock it inherits.
if [ -z "${OLIVEPULSE_DEPLOY_REEXEC:-}" ]; then
  exec 9>"$LOCK"
  flock -n 9 || { echo "Another update is running."; exit 1; }
fi

log() { echo "[$(date +%H:%M:%S)] $*"; }
run() { sudo -u olivepulse -H env HOME=$H PATH=$H/node/bin:/usr/bin:/bin "$@"; }
ready() { curl -fsS --max-time 5 http://127.0.0.1:4000/api/v1/ready >/dev/null 2>&1; }
wait_ready() {
  for _ in $(seq 1 "$HEALTH_WAIT"); do ready && return 0; sleep 1; done
  ready
}
# Clears systemd's "start request repeated too quickly" block first, so a restart can never be refused because the
# services failed a moment ago (that is what stopped the switch-back on 2026-10-20).
restart_services() {
  systemctl reset-failed "${SERVICES[@]}" >/dev/null 2>&1 || true
  systemctl restart "${SERVICES[@]}"
}

PREV=$(readlink -f $H/current || true)
log "current version: $(basename "${PREV:-none}")"

# 1. The code (read-only deploy key)
run git -C $H/repo fetch -q --tags origin
SHA=$(run git -C $H/repo rev-parse --short "$REF^{commit}")
MSG=$(run git -C $H/repo log -1 --format=%s "$SHA")
REL=$H/releases/$(date +%Y%m%d-%H%M)-$SHA
log "new version: $SHA — $MSG"
run mkdir -p "$REL"
run sh -c "git -C $H/repo archive $SHA | tar -x -C $REL"

# 2. A newer deploy.sh in this version knows this version's steps: install its scripts and let it do the update.
if [ -z "${OLIVEPULSE_DEPLOY_REEXEC:-}" ] && ! cmp -s "$REL/deploy/deploy.sh" "$H/scripts/deploy.sh"; then
  log "this version brings a newer deploy.sh — installing its scripts and continuing with it"
  install -m 755 "$REL"/deploy/*.sh $H/scripts/
  rm -rf "$REL"
  OLIVEPULSE_DEPLOY_REEXEC=1 exec $H/scripts/deploy.sh "$@"
fi

# 3. Packages and the web app
log "installing packages and building the web app…"
(cd "$REL/server" && run npm ci --no-audit --no-fund --loglevel=error >/dev/null)
(cd "$REL/client" && run npm ci --no-audit --no-fund --loglevel=error >/dev/null)
(cd "$REL/client" && run env NODE_ENV=production npm run build >/dev/null)

# 4. Optional: the server tests, on olivepulse_test only and WITHOUT the production settings file (like CI)
if [ "$WITH_TESTS" = 1 ]; then
  log "running the server tests on olivepulse_test…"
  T=$(grep -E '^DB_(HOST|PORT|USER|PASSWORD)=' $H/shared/db-test.env | tr '\n' ' ')
  # shellcheck disable=SC2086
  (cd "$REL/server" && run env $T TEST_DB_NAME=olivepulse_test nice -n 10 npx vitest run >/tmp/olivepulse-tests.log 2>&1) ||
    { log "TESTS FAILED (see /tmp/olivepulse-tests.log) — nothing was changed"; exit 1; }
  log "tests passed"
fi
ln -sfn $H/shared/server.env "$REL/server/.env"
chown -h olivepulse:olivepulse "$REL/server/.env"

# 5. The settings this version needs — BEFORE anything stops. What deploy.sh can prepare without disturbing the
#    running version: the attachments folder and its setting (D-106). Then the new version reads its settings with the
#    production file, exactly as the service will; if anything is missing, the update stops here and nothing changes.
install -d -o olivepulse -g olivepulse -m 700 $H/shared/uploads
if ! grep -q '^UPLOAD_DIR=' $H/shared/server.env; then
  printf '\n# Attachments (D-106), added by deploy.sh\nUPLOAD_DIR=%s\n' "$H/shared/uploads" >> $H/shared/server.env
  log "added UPLOAD_DIR to server.env"
fi
log "checking this version's settings…"
SETTINGS_LOG=$(mktemp)
if ! (cd "$REL/server" && run env NODE_ENV=production node --input-type=module \
  -e "await import('./src/config/env.js'); process.exit(0);") >"$SETTINGS_LOG" 2>&1; then
  log "SETTINGS CHECK FAILED — nothing was changed, $(basename "${PREV:-none}") keeps running:"
  sed 's/^/    /' "$SETTINGS_LOG"
  rm -f "$SETTINGS_LOG"
  exit 1
fi
rm -f "$SETTINGS_LOG"

# 6. A backup BEFORE any database change
log "backing up the database…"
$H/scripts/backup.sh "before-$SHA"

# 7. Migrations and reference data, with the migration user (its password overrides the app user's)
MIG=$(grep -E '^DB_(USER|PASSWORD)=' $H/shared/db-migrate.env | tr '\n' ' ')
log "migrations…"
# shellcheck disable=SC2086
(cd "$REL/server" && run env NODE_ENV=production $MIG npx sequelize-cli db:migrate 2>&1 | grep -E "migrated|No migrations|ERROR" || true)
# shellcheck disable=SC2086
(cd "$REL/server" && run env NODE_ENV=production $MIG npx sequelize-cli db:seed:all >/dev/null 2>&1)

# 8. The services and timers of this version (only OlivePulse's own olivepulse-* units), before the restart
UNITS_CHANGED=0
for unit in "$REL"/deploy/systemd/olivepulse-*.service "$REL"/deploy/systemd/olivepulse-*.timer; do
  [ -f "$unit" ] || continue
  cmp -s "$unit" "$UNIT_DIR/$(basename "$unit")" && continue
  install -m 644 "$unit" "$UNIT_DIR/"
  UNITS_CHANGED=1
  log "installed $(basename "$unit")"
done
[ "$UNITS_CHANGED" = 0 ] || systemctl daemon-reload

# 9. Switch and restart (the web app changes with the switch: Nginx serves current/client/dist)
ln -sfn "$REL" $H/current.new && mv -T $H/current.new $H/current
restart_services || true
log "restarted, waiting for the health check…"
if ! wait_ready; then
  log "THE NEW VERSION DOES NOT ANSWER — switching back to $(basename "$PREV")"
  ln -sfn "$PREV" $H/current.new && mv -T $H/current.new $H/current
  restart_services || true
  if wait_ready; then
    log "Switched back: $(basename "$PREV") is running again."
  else
    log "THE PREVIOUS VERSION DOES NOT ANSWER EITHER — check: systemctl status ${SERVICES[*]}"
  fi
  log "If a migration ran, see the runbook (restore the backup made in step 6)."
  exit 1
fi
log "OK: $(curl -fsS http://127.0.0.1:4000/api/v1/ready)"

# 10. The scripts of this version, its timers switched on, and tidying up
install -m 755 "$REL"/deploy/*.sh $H/scripts/
for timer in "$REL"/deploy/systemd/olivepulse-*.timer; do
  if [ -f "$timer" ]; then systemctl enable --quiet --now "$(basename "$timer")"; fi
done
ls -1dt $H/releases/*/ | tail -n +6 | while read -r old; do
  [ "$(readlink -f "$old")" = "$(readlink -f $H/current)" ] || { rm -rf "$old"; log "removed old version $(basename "$old")"; }
done
log "done: $(basename "$REL") is live."
