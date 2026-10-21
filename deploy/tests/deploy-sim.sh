#!/usr/bin/env bash
# A dry run of deploy.sh in a temporary folder (incident 2026-10-20, docs/deployment/incident-2026-10-20.md):
#   bash deploy/tests/deploy-sim.sh        (from the repository folder; also run by CI)
# It runs the REAL deploy/deploy.sh against a made-up server: a small git repository with four versions, and
# stand-ins for systemctl, sudo, npm, npx and the health check. The systemctl stand-in behaves like systemd did in the
# incident: once the services have failed, "restart" is refused ("start request repeated too quickly") until
# "reset-failed" clears that. Nothing on this computer or any server is changed; no root rights are needed.
#
# It proves:
#   1. a version whose settings are missing stops the update BEFORE anything is stopped: no backup, no restart, the
#      current version stays;
#   2. a version that does not answer is switched back, the restart block is cleared first, and the previous version
#      answers again;
#   3. a version that brings a newer deploy.sh installs it and lets it do the update;
#   4. a normal update works.
set -euo pipefail
REPO=$(cd "$(dirname "$0")/../.." && pwd)
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
H=$WORK/opt
SHIMS=$WORK/shims
LOG=$WORK/calls.log
STATE=$WORK/state
mkdir -p "$H"/{releases,shared,scripts,node/bin,backups} "$SHIMS" "$WORK/units" "$STATE"
FAILED=0
pass() { echo "  PASS  $*"; }
fail() { echo "  FAIL  $*"; FAILED=1; }

# ---------- Stand-ins ----------
cat > "$SHIMS/sudo" <<'EOF'
#!/usr/bin/env bash
# sudo -u olivepulse -H <command…> → just run the command
while [ "$#" -gt 0 ]; do case "$1" in -u) shift 2 ;; -H) shift ;; *) break ;; esac; done
exec "$@"
EOF
cat > "$SHIMS/flock" <<'EOF'
#!/usr/bin/env bash
exit 0
EOF
cat > "$SHIMS/chown" <<'EOF'
#!/usr/bin/env bash
exit 0
EOF
cat > "$SHIMS/install" <<'EOF'
#!/usr/bin/env bash
# install -o olivepulse -g olivepulse … needs root; the test drops the owner options.
args=()
while [ "$#" -gt 0 ]; do case "$1" in -o|-g) shift 2 ;; *) args+=("$1"); shift ;; esac; done
exec "$REAL_INSTALL" "${args[@]}"
EOF
cat > "$SHIMS/systemctl" <<'EOF'
#!/usr/bin/env bash
# Records every call. The services "run" the version that current points to: it answers when that version has a
# HEALTHY file. A version that does not answer makes the services fail; after that, restart is refused until
# reset-failed — like systemd's start limit in the incident.
echo "systemctl $*" >> "$LOG"
case "$1" in
  reset-failed) rm -f "$STATE/failed" ;;
  restart)
    if [ -f "$STATE/failed" ]; then
      echo "Job for olivepulse-api.service failed: start request repeated too quickly" >&2
      exit 1
    fi
    if [ -f "$OLIVEPULSE_HOME/current/HEALTHY" ]; then echo up > "$STATE/api"; else echo down > "$STATE/api"; touch "$STATE/failed"; fi
    ;;
  *) ;;
esac
exit 0
EOF
cat > "$SHIMS/curl" <<'EOF'
#!/usr/bin/env bash
# The health check answers only while the services run a healthy version.
if [ "$(cat "$STATE/api" 2>/dev/null)" = up ]; then echo '{"success":true,"data":{"status":"ready"}}'; exit 0; fi
exit 7
EOF
# deploy.sh runs packages with PATH=$H/node/bin:/usr/bin:/bin, so these stand-ins (and node and git) live there.
cat > "$H/node/bin/npm" <<'EOF'
#!/usr/bin/env bash
exit 0
EOF
cat > "$H/node/bin/npx" <<'EOF'
#!/usr/bin/env bash
echo "No migrations were executed, database schema was already up to date."
EOF
printf '#!/usr/bin/env bash\nexec "%s" "$@"\n' "$(command -v node)" > "$H/node/bin/node"
# git also needs its helper programs (git-upload-pack) on the PATH that deploy.sh sets.
printf '#!/usr/bin/env bash\nexport PATH="%s:%s:$PATH"\nexec "%s" "$@"\n' \
  "$(git --exec-path)" "$(dirname "$(command -v git)")" "$(command -v git)" > "$H/node/bin/git"
chmod +x "$SHIMS"/* "$H"/node/bin/*

# ---------- The made-up server ----------
cat > "$H/shared/server.env" <<'EOF'
NODE_ENV=production
DB_HOST=127.0.0.1
EOF
printf 'DB_USER=migrate\nDB_PASSWORD=not-a-real-password\n' > "$H/shared/db-migrate.env"

# A small repository: deploy scripts, a stand-in backup.sh, and a server whose settings check needs what we ask.
SRC=$WORK/src
mkdir -p "$SRC"/{deploy/systemd,server/src/config,client}
git -C "$SRC" init -q
git -C "$SRC" config user.email test@example.com
git -C "$SRC" config user.name Test
cp "$REPO/deploy/deploy.sh" "$SRC/deploy/deploy.sh"
printf '#!/usr/bin/env bash\necho "backup: before ($1)"\n' > "$SRC/deploy/backup.sh"
printf '[Unit]\nDescription=test\n' > "$SRC/deploy/systemd/olivepulse-api.service"
echo '{}' > "$SRC/server/package.json"
echo '{}' > "$SRC/client/package.json"
settings() { # the settings a version needs, like server/src/config/env.js (it stops the process when one is missing)
  {
    echo "try { process.loadEnvFile(); } catch {}"
    for name in "$@"; do
      echo "if (!process.env.$name) { console.error('$name must be set in production.'); process.exit(1); }"
    done
  } > "$SRC/server/src/config/env.js"
}
commit() { git -C "$SRC" add -A && git -C "$SRC" commit -q -m "$1" && git -C "$SRC" rev-parse HEAD; }

settings UPLOAD_DIR
touch "$SRC/HEALTHY"
GOOD=$(commit "good version")
settings UPLOAD_DIR A_NEW_SECRET
NEEDS_SETTING=$(commit "needs a setting nobody added")
settings UPLOAD_DIR
rm "$SRC/HEALTHY"
BROKEN=$(commit "starts but never answers")
touch "$SRC/HEALTHY"
echo "# a newer deploy.sh" >> "$SRC/deploy/deploy.sh"
NEWER=$(commit "brings a newer deploy.sh")

git clone -q "$SRC" "$H/repo"
cp "$REPO/deploy/deploy.sh" "$H/scripts/deploy.sh"
cp "$SRC/deploy/backup.sh" "$H/scripts/backup.sh"
chmod +x "$H/scripts/"*.sh

export OLIVEPULSE_HOME=$H OLIVEPULSE_UNIT_DIR=$WORK/units OLIVEPULSE_LOCK=$WORK/lock OLIVEPULSE_HEALTH_WAIT=2
export OLIVEPULSE_TEST=1 LOG STATE REAL_INSTALL
REAL_INSTALL=$(command -v install)
export PATH="$SHIMS:$PATH"
deploy() { "$H/scripts/deploy.sh" "$1" > "$WORK/out.log" 2>&1; }
current() { basename "$(readlink -f "$H/current")"; }
answers() { [ "$(cat "$STATE/api" 2>/dev/null)" = up ]; }

echo "deploy.sh dry run (temporary folder $WORK)"

# ---------- 0. A first, good version ----------
if deploy "$GOOD" && answers; then pass "a good version is deployed and answers"; else fail "first deploy"; cat "$WORK/out.log"; fi
FIRST=$(current)
grep -q '^UPLOAD_DIR=' "$H/shared/server.env" && pass "UPLOAD_DIR was added to server.env" || fail "UPLOAD_DIR not added"

# ---------- 1. Missing setting: stops before anything is stopped ----------
: > "$LOG"
if deploy "$NEEDS_SETTING"; then fail "a version with a missing setting was deployed"; else pass "a version with a missing setting is refused"; fi
grep -q "SETTINGS CHECK FAILED" "$WORK/out.log" && grep -q "A_NEW_SECRET must be set" "$WORK/out.log" &&
  pass "the message names the missing setting" || { fail "no clear message"; cat "$WORK/out.log"; }
[ "$(current)" = "$FIRST" ] && pass "the current version stayed $FIRST" || fail "current changed to $(current)"
grep -q "restart" "$LOG" && fail "the services were restarted" || pass "the services were not restarted (no downtime)"
grep -q "backing up" "$WORK/out.log" && fail "a backup or migration started" || pass "no backup or migration was started"
answers && pass "the old version still answers" || fail "the old version does not answer"

# ---------- 2. A version that does not answer: switched back, restart block cleared ----------
: > "$LOG"
if deploy "$BROKEN"; then fail "a version that does not answer was kept"; else pass "a version that does not answer is refused"; fi
[ "$(current)" = "$FIRST" ] && pass "current was switched back to $FIRST" || fail "current is $(current)"
# The second restart (the switch-back) must come right after a reset-failed, or systemd would refuse it.
if awk '/systemctl reset-failed/{r=1; next} /systemctl restart/{n++; if (n==2 && !r) bad=1; r=0} END{exit (n==2 && !bad) ? 0 : 1}' "$LOG"; then
  pass "the restart block was cleared before switching back"
else
  fail "switch-back without reset-failed"; cat "$LOG"
fi
answers && grep -q "Switched back: $FIRST is running again" "$WORK/out.log" &&
  pass "the previous version answers again" || { fail "the previous version is down"; cat "$WORK/out.log"; }

# ---------- 3. A newer deploy.sh in the new version takes over ----------
: > "$LOG"
if deploy "$NEWER"; then pass "a version with a newer deploy.sh is deployed"; else fail "deploy with a newer deploy.sh"; cat "$WORK/out.log"; fi
grep -q "brings a newer deploy.sh" "$WORK/out.log" && pass "it installed the newer deploy.sh and continued with it" ||
  fail "no self-update"
grep -q "# a newer deploy.sh" "$H/scripts/deploy.sh" && pass "the installed deploy.sh is the new one" || fail "old deploy.sh still installed"
[ "$(grep -c 'new version:' "$WORK/out.log")" = 2 ] && pass "the update ran once more with the new script (no loop)" ||
  fail "unexpected number of runs"
answers && [ "$(current)" != "$FIRST" ] && pass "the new version answers" || fail "the new version is not running"

# ---------- 4. Units ----------
[ -f "$WORK/units/olivepulse-api.service" ] && pass "service files are installed before the restart" || fail "service file missing"

if [ "$FAILED" = 0 ]; then echo "deploy.sh dry run: ALL PASSED"; else echo "deploy.sh dry run: FAILED"; exit 1; fi
