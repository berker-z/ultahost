#!/usr/bin/env bash
# Syncthing in the mock VPS guest: a second real service next to nginx.
#   install  apt install, GUI login, no phoning out, one sample folder (idempotent)
#   status   service state and the REST health check, run inside the guest
#   gui      ssh tunnel so http://localhost:8384 here reaches the guest's GUI
# The GUI/REST stays on 127.0.0.1:8384 in the guest; it is never forwarded.
set -euo pipefail
source "$(dirname "$0")/lib.sh"
S="$VPS_DIR/ssh.sh"
PWFILE="$STATE/syncthing-gui"
GUI_USER=admin

case "${1:-}" in
  install)
    if [ ! -s "$PWFILE" ]; then
      (umask 077; head -c 18 /dev/urandom | base64 | tr -d '/+=' > "$PWFILE")
    fi
    chmod 600 "$PWFILE"
    # The password travels inside the script on stdin: never on a command line or in output.
    { printf 'PW=%q\nGUI_USER=%q\n' "$(cat "$PWFILE")" "$GUI_USER"; cat <<'EOF'
set -euo pipefail
command -v syncthing >/dev/null || sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -q --no-install-recommends syncthing >/dev/null
sudo install -d /etc/systemd/system/syncthing@debian.service.d
sudo tee /etc/systemd/system/syncthing@debian.service.d/light.conf >/dev/null <<'UNIT'
[Service]
# Keep it light on a 1 GB guest, and never self-upgrade.
Environment=GOMEMLIMIT=64MiB GOMAXPROCS=1 STNOUPGRADE=1
Nice=10
MemoryHigh=150M
MemoryMax=250M
UNIT
sudo systemctl daemon-reload
# generate creates key+config on first run, later it only resets the GUI login.
# It must not race a running instance, so stop it first.
sudo systemctl stop syncthing@debian
syncthing generate --no-default-folder --gui-user="$GUI_USER" --gui-password=- <<<"$PW" 2>&1 | grep -v INFO || true
sudo systemctl enable --now syncthing@debian 2>/dev/null
for i in $(seq 30); do curl -sf http://127.0.0.1:8384/rest/noauth/health >/dev/null && break; sleep 1; done
c() { syncthing cli config "$@"; }
c gui raw-address set 127.0.0.1:8384
c options global-ann-enabled set false
c options relays-enabled set false
c options natenabled set false
c options stun-keepalive-starts set 0
c options uraccepted set -- -1
c options crash-reporting-enabled set false 2>/dev/null || true
c options auto-upgrade-intervalh set 0
mkdir -p ~/Sync
[ -e ~/Sync/README.txt ] || printf 'Customer files for customer-vps, kept in sync by Syncthing.\n' > ~/Sync/README.txt
[ -e ~/Sync/invoice-2026-12.csv ] || printf 'date,item,amount\n2026-12-01,hosting,9.00\n2026-12-01,backup,2.00\n' > ~/Sync/invoice-2026-12.csv
c folders list | grep -qx customer-files ||
  c folders add --id customer-files --label customer-files --path /home/debian/Sync
systemctl is-active syncthing@debian
EOF
    } | $S bash -s ;;
  status)
    $S 'printf "syncthing@debian: %s\n" "$(systemctl is-active syncthing@debian)";
        ps -o rss=,cmd= -C syncthing | awk "{printf \"rss: %d MiB  %s\n\", \$1/1024, \$2}";
        curl -s -m 3 http://127.0.0.1:8384/rest/noauth/health; echo' ;;
  gui)
    echo "GUI at http://localhost:8384 (user $GUI_USER, password in $PWFILE). Ctrl-C to close."
    exec ssh -i "$KEY" -p "$SSH_PORT" -N -L 8384:127.0.0.1:8384 \
      -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o LogLevel=ERROR \
      -o ConnectTimeout=5 -o IdentitiesOnly=yes -o BatchMode=yes -o ExitOnForwardFailure=yes \
      debian@"$VPS_ADDR" ;;
  *) echo "usage: $0 install|status|gui" >&2; exit 1 ;;
esac
