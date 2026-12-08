#!/usr/bin/env bash
# Renders turnserver.conf from the template. The secret is read from the environment (the host's
# secret manager) and never written into the repository.
#
#   TURN_SECRET=... TURN_REALM=turn.example.com infra/coturn/render.sh /etc/coturn/turnserver.conf
#
# With an output path the file is created owner-only (mode 600), because it holds the secret.
# Without one the result goes to stdout; then create the target yourself with umask 077.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
secret="${TURN_SECRET:?TURN_SECRET is not set}"
realm="${TURN_REALM:?TURN_REALM is not set}"

if [ "${#secret}" -lt 32 ]; then
  echo "TURN_SECRET must be at least 32 characters (use: openssl rand -base64 48)" >&2
  exit 1
fi
if [[ ! "$realm" =~ ^[A-Za-z0-9.-]+$ ]]; then
  echo "TURN_REALM must be a plain host name" >&2
  exit 1
fi
if [[ "$secret" == *$'\n'* || "$secret" == *"|"* || "$secret" == *"&"* || "$secret" == *"\\"* ]]; then
  echo "TURN_SECRET must not contain a newline, a pipe, an ampersand or a backslash" >&2
  exit 1
fi

session_bps="${TURN_SESSION_BPS:?Set from measured bytes per second per relay session}"
total_bps="${TURN_TOTAL_BPS:?Set from provisioned relay capacity in bytes per second}"
if ! [[ "$session_bps" =~ ^[1-9][0-9]{0,12}$ && "$total_bps" =~ ^[1-9][0-9]{0,12}$ ]] || (( total_bps < session_bps )); then
  echo "Set positive bandwidth limits with total capacity at least the per-session limit." >&2
  exit 1
fi
render() {
  sed -e "s|__TURN_SECRET__|${secret}|" -e "s|__TURN_REALM__|${realm}|" \
      -e "s|__TURN_SESSION_BPS__|${session_bps}|" -e "s|__TURN_TOTAL_BPS__|${total_bps}|" "$here/turnserver.conf"
}

if [ -n "${1:-}" ]; then
  out="$1"
  tmp="$(umask 077 && mktemp "${out}.XXXXXX")"
  render > "$tmp"
  chmod 600 "$tmp"
  mv "$tmp" "$out"
  echo "wrote $out (mode 600)" >&2
else
  render
fi
