#!/usr/bin/env bash
# Expose the customer site (wired:8080) through a Cloudflare quick tunnel.
# cloudflared runs on wired as the user unit ultahost-cloudflared (Restart=always).
# There is no ~/.cloudflared/cert.pem, so this is a quick tunnel: the
# *.trycloudflare.com URL changes every time the unit restarts.
# Idempotent: re-running rebuilds nothing that exists and prints the current URL.
#   ./tunnel-cf.sh        set up / start, print URL
#   ./tunnel-cf.sh url    print the current URL only
set -euo pipefail
source "$(dirname "$0")/lib.sh"

ssh -o BatchMode=yes "$VPS_HOST" bash -s -- "${1:-up}" "$HTTP_PORT" <<'EOF'
set -euo pipefail
UNIT=ultahost-cloudflared
D=~/ultahost/cloudflared; BIN=~/ultahost/.tools/cloudflared/bin/cloudflared
url() { journalctl --user -u $UNIT --since "$(systemctl --user show -p ActiveEnterTimestamp --value $UNIT)" -o cat |
        grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' | tail -1; }
if [ "$1" = up ]; then
  mkdir -p "$D" ~/ultahost/.tools
  [ -x "$BIN" ] || nix build nixpkgs#cloudflared -o ~/ultahost/.tools/cloudflared
  cat > "$D/$UNIT.service.new" <<UNITEOF
[Unit]
Description=ultahost: Cloudflare quick tunnel to the customer VPS site (localhost:$2)
After=network-online.target

[Service]
ExecStart=$BIN tunnel --no-autoupdate --url http://localhost:$2
Restart=always
RestartSec=3

[Install]
WantedBy=default.target
UNITEOF
  if ! cmp -s "$D/$UNIT.service.new" "$D/$UNIT.service"; then
    mv "$D/$UNIT.service.new" "$D/$UNIT.service"
    systemctl --user link "$D/$UNIT.service" >/dev/null
    systemctl --user daemon-reload
    systemctl --user enable $UNIT >/dev/null 2>&1
    systemctl --user restart $UNIT
  else
    rm -f "$D/$UNIT.service.new"
    systemctl --user enable --now $UNIT >/dev/null 2>&1
  fi
fi
for _ in $(seq 30); do u=$(url || true); [ -n "$u" ] && { echo "$u"; exit 0; }; sleep 1; done
echo "no trycloudflare URL yet; see: journalctl --user -u $UNIT" >&2; exit 1
EOF
