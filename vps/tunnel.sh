#!/usr/bin/env bash
# Fallback when wired:8080/2222 are not reachable: forward localhost:8080 and
# localhost:2222 to the VM host over ssh. Then use VPS_ADDR=localhost.
#   ./tunnel.sh        start (background)
#   ./tunnel.sh stop   stop
source "$(dirname "$0")/lib.sh"
PAT="ssh -f -N -o ExitOnForwardFailure=yes -L $HTTP_PORT:localhost:$HTTP_PORT -L $SSH_PORT:localhost:$SSH_PORT $VPS_HOST"
if [ "${1:-}" = stop ]; then pkill -f "^$PAT\$" && echo "tunnel stopped" || echo "no tunnel"; exit 0; fi
pgrep -f "^$PAT\$" >/dev/null && { echo "tunnel already up"; exit 0; }
$PAT && echo "tunnel up: http://localhost:$HTTP_PORT, ssh port $SSH_PORT"
