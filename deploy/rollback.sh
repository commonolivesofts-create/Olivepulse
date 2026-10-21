#!/usr/bin/env bash
# OlivePulse rollback (Stage 5E). Run as root on the server:
#   /opt/olivepulse/scripts/rollback.sh               back to the version before the current one
#   /opt/olivepulse/scripts/rollback.sh <folder>      back to a specific folder in /opt/olivepulse/releases
#   /opt/olivepulse/scripts/rollback.sh --list        show the versions on the server
# It only switches the code. If the version being undone changed the database (a migration), restore the backup
# made just before it — see the runbook ("Restore a backup").
set -euo pipefail
H=/opt/olivepulse
[ "$(id -u)" = 0 ] || { echo "Run as root (sudo)."; exit 1; }
CUR=$(readlink -f $H/current)
mapfile -t RELEASES < <(ls -1dt $H/releases/*/ | sed 's:/$::')

if [ "${1:-}" = "--list" ]; then
  for r in "${RELEASES[@]}"; do [ "$r" = "$CUR" ] && echo "* $(basename "$r")  (current)" || echo "  $(basename "$r")"; done
  exit 0
fi

if [ -n "${1:-}" ]; then
  TARGET=$H/releases/$(basename "$1")
else
  TARGET=""
  for i in "${!RELEASES[@]}"; do [ "${RELEASES[$i]}" = "$CUR" ] && TARGET=${RELEASES[$((i + 1))]:-}; done
fi
[ -n "$TARGET" ] && [ -d "$TARGET" ] || { echo "No version to go back to. Use --list."; exit 1; }

echo "switching from $(basename "$CUR") to $(basename "$TARGET")"
ln -sfn "$TARGET" $H/current.new && mv -T $H/current.new $H/current
# Clear systemd's restart block first, so the restart is never refused after recent failures (incident 2026-10-20).
systemctl reset-failed olivepulse-api olivepulse-worker >/dev/null 2>&1 || true
systemctl restart olivepulse-api olivepulse-worker
for _ in $(seq 1 30); do curl -fsS --max-time 5 http://127.0.0.1:4000/api/v1/ready >/dev/null 2>&1 && break; sleep 1; done
curl -fsS http://127.0.0.1:4000/api/v1/ready && echo && echo "rolled back to $(basename "$TARGET")"
