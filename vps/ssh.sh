#!/usr/bin/env bash
# SSH into the mock VPS guest (via wired:2222, or localhost:2222 with VPS_ADDR=localhost).
# Extra args run as a remote command: ./ssh.sh df -h /
source "$(dirname "$0")/lib.sh"
exec ssh -i "$KEY" -p "$SSH_PORT" \
  -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o LogLevel=ERROR \
  -o ConnectTimeout=5 -o IdentitiesOnly=yes -o BatchMode=yes \
  debian@"$VPS_ADDR" "$@"
