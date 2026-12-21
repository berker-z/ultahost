#!/usr/bin/env bash
# Start the mock customer VPS on $VPS_HOST (default wired). Idempotent:
# downloads the image, builds key/seed/overlay on first run, boots qemu/KVM,
# then waits until guest ssh and http://$VPS_ADDR:8080 answer.
set -euo pipefail
source "$(dirname "$0")/lib.sh"

on_host up

# Keep a local copy of the guest key so ssh.sh and the dashboard can log in.
mkdir -p "$STATE"
if [ ! -s "$KEY" ]; then
  (umask 077; on_host key > "$KEY")
  ssh-keygen -y -f "$KEY" > "$KEY.pub"
fi

echo -n "waiting for ssh + http on $VPS_ADDR"
for _ in $(seq 90); do
  if "$VPS_DIR/ssh.sh" true 2>/dev/null && curl -fs -o /dev/null --max-time 3 "http://$VPS_ADDR:$HTTP_PORT"; then
    echo; echo "UP  ssh: $VPS_DIR/ssh.sh   http://$VPS_ADDR:$HTTP_PORT"
    "$VPS_DIR/ssh.sh" 'hostname; uptime; df -h / | tail -1'
    exit 0
  fi
  echo -n .; sleep 2
done
echo; echo "TIMEOUT: not ready after ~180s (serial log: $VPS_HOST:~/mockvps/serial.log)" >&2; exit 1
