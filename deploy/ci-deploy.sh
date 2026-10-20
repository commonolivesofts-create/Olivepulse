#!/usr/bin/env bash
# The only thing the GitHub Actions deploy key may do (Stage 5E, .github/workflows/deploy.yml).
# In /root/.ssh/authorized_keys that key is locked to this script:
#   command="/opt/olivepulse/scripts/ci-deploy.sh",restrict ssh-ed25519 AAAA… olivepulse-github-actions
# so whatever the connection asks for arrives here in SSH_ORIGINAL_COMMAND, and only
#   deploy <full 40-character commit id> [--with-tests]
# is accepted; it then runs deploy.sh for exactly that commit. Anything else is refused.
set -euo pipefail
read -r -a ARGS <<<"${SSH_ORIGINAL_COMMAND:-}"
refuse() { echo "Refused: $1. Only \"deploy <commit id> [--with-tests]\" is allowed." >&2; exit 2; }

[ "${ARGS[0]:-}" = deploy ] || refuse "unknown command"
[ "${#ARGS[@]}" -le 3 ] || refuse "too many words"
SHA=${ARGS[1]:-}
[[ "$SHA" =~ ^[0-9a-f]{40}$ ]] || refuse "a full commit id is needed"
OPTIONS=()
case "${ARGS[2]:-}" in
  "") ;;
  --with-tests) OPTIONS=(--with-tests) ;;
  *) refuse "unknown option" ;;
esac

echo "Deploy requested by GitHub Actions for $SHA"
exec /opt/olivepulse/scripts/deploy.sh "${OPTIONS[@]}" "$SHA"
