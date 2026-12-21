#!/usr/bin/env bash
# Inject faults into the mock VPS for the health dashboard demo.
set -euo pipefail
source "$(dirname "$0")/lib.sh"
S="$VPS_DIR/ssh.sh"

case "${1:-}" in
  disk-fill)   # grow /var/tmp/ballast until the root fs is ~95% used (as df's Use% counts it)
    $S 'sudo bash -c "f=/var/tmp/ballast; rm -f \$f; read used avail <<<\$(df -B1 --output=used,avail / | tail -1);
        fallocate -l \$(( (used+avail)*95/100 - used )) \$f"; df -h /' ;;
  disk-clear)  $S 'sudo rm -f /var/tmp/ballast; df -h /' ;;
  nginx-stop)  $S 'sudo systemctl stop nginx; systemctl is-active nginx || true' ;;
  nginx-start) $S 'sudo systemctl start nginx; systemctl is-active nginx' ;;
  syncthing-stop)  $S 'sudo systemctl stop syncthing@debian; systemctl is-active syncthing@debian || true' ;;
  syncthing-start) $S 'sudo systemctl start syncthing@debian; systemctl is-active syncthing@debian' ;;
  net-off)     on_host link-off ;;   # QMP set_link net0 down, on the VM host
  net-on)      on_host link-on ;;
  cpu-burn)    # one busy loop per core, pids kept in /run/cpu-burn.pids
    $S 'sudo bash -c "for i in \$(seq \$(nproc)); do setsid nohup sh -c \"while :; do :; done\" </dev/null >/dev/null 2>&1 & echo \$!; done > /run/cpu-burn.pids"; cat /run/cpu-burn.pids' ;;
  cpu-stop)    $S 'sudo bash -c "[ -f /run/cpu-burn.pids ] && xargs -r kill < /run/cpu-burn.pids; rm -f /run/cpu-burn.pids"; uptime' ;;
  *) echo "usage: $0 disk-fill|disk-clear|nginx-stop|nginx-start|syncthing-stop|syncthing-start|net-off|net-on|cpu-burn|cpu-stop" >&2; exit 1 ;;
esac
