#!/usr/bin/env bash
# Expose wired through a named Cloudflare tunnel with two fixed hostnames:
#   customer.berkerz.dev      -> wired:8080 (the customer site)
#   ultahost-api.berkerz.dev  -> wired:8787 (the checker API, token-protected)
# The tunnel is created and routed from this machine, which holds
# ~/.cloudflared/cert.pem (run `cloudflared tunnel login` once). Only the
# tunnel's credentials JSON goes to wired. cloudflared runs there as the user
# unit ultahost-cloudflared (Restart=always). Idempotent: re-running reuses the
# tunnel, the DNS routes, the credentials and the unit.
#   ./tunnel-cf.sh         set up / start, print the hostnames
#   ./tunnel-cf.sh url     print the hostnames only
#   ./tunnel-cf.sh quick   fallback: quick tunnel to :8080, prints a trycloudflare URL
set -euo pipefail
source "$(dirname "$0")/lib.sh"

NAME=ultahost
SITE_HOST=customer.berkerz.dev
API_HOST=ultahost-api.berkerz.dev
API_PORT=8787
MODE="${1:-up}"

if [ "$MODE" = url ]; then
  echo "https://$SITE_HOST"; echo "https://$API_HOST"; exit 0
fi

if [ "$MODE" = up ]; then
  CF=$(command -v cloudflared || echo "$(nix build --no-link --print-out-paths nixpkgs#cloudflared)/bin/cloudflared")
  [ -f ~/.cloudflared/cert.pem ] || { echo "no ~/.cloudflared/cert.pem: run 'cloudflared tunnel login'" >&2; exit 1; }
  ID=$("$CF" tunnel list --name "$NAME" --output json 2>/dev/null | grep -oE '"id": ?"[0-9a-f-]{36}"' | head -1 | grep -oE '[0-9a-f-]{36}' || true)
  if [ -z "$ID" ]; then
    "$CF" tunnel create "$NAME" >/dev/null
    ID=$("$CF" tunnel list --name "$NAME" --output json 2>/dev/null | grep -oE '"id": ?"[0-9a-f-]{36}"' | head -1 | grep -oE '[0-9a-f-]{36}')
  fi
  CRED=~/.cloudflared/$ID.json
  if [ ! -f "$CRED" ]; then
    (umask 077; "$CF" tunnel token --cred-file "$CRED" "$ID" >/dev/null)
  fi
  # Refuses (without --overwrite-dns) if a record already points elsewhere.
  for h in "$SITE_HOST" "$API_HOST"; do "$CF" tunnel route dns "$NAME" "$h"; done
  # Credentials travel over ssh stdin; never echoed.
  ssh -o BatchMode=yes "$VPS_HOST" "umask 077; mkdir -p ~/ultahost/cloudflared && chmod 700 ~/ultahost/cloudflared && cat > ~/ultahost/cloudflared/$ID.json.new && chmod 600 ~/ultahost/cloudflared/$ID.json.new && mv ~/ultahost/cloudflared/$ID.json.new ~/ultahost/cloudflared/$ID.json" < "$CRED"
else
  ID=""
fi

ssh -o BatchMode=yes "$VPS_HOST" bash -s -- "$MODE" "$HTTP_PORT" "$API_PORT" "$ID" "$SITE_HOST" "$API_HOST" <<'EOF'
set -euo pipefail
MODE=$1 HTTP=$2 API=$3 ID=$4 SITE=$5 APIH=$6
UNIT=ultahost-cloudflared
D=~/ultahost/cloudflared; BIN=~/ultahost/.tools/cloudflared/bin/cloudflared
mkdir -p "$D" ~/ultahost/.tools; chmod 700 "$D"
[ -x "$BIN" ] || nix build nixpkgs#cloudflared -o ~/ultahost/.tools/cloudflared
if [ "$MODE" = up ]; then
  cat > "$D/config.yml" <<CFG
tunnel: $ID
credentials-file: $D/$ID.json
ingress:
  - hostname: $SITE
    service: http://localhost:$HTTP
  - hostname: $APIH
    service: http://localhost:$API
  - service: http_status:404
CFG
  DESC="named tunnel $SITE, $APIH"
  EXEC="$BIN tunnel --no-autoupdate --config $D/config.yml run"
else
  DESC="Cloudflare quick tunnel to localhost:$HTTP (fallback)"
  EXEC="$BIN tunnel --no-autoupdate --url http://localhost:$HTTP"
fi
cat > "$D/$UNIT.service.new" <<UNITEOF
[Unit]
Description=ultahost: $DESC
After=network-online.target

[Service]
ExecStart=$EXEC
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
if [ "$MODE" = quick ]; then
  url() { journalctl --user -u $UNIT --since "$(systemctl --user show -p ActiveEnterTimestamp --value $UNIT)" -o cat |
          grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' | tail -1; }
  for _ in $(seq 30); do u=$(url || true); [ -n "$u" ] && { echo "$u"; exit 0; }; sleep 1; done
  echo "no trycloudflare URL yet; see: journalctl --user -u $UNIT" >&2; exit 1
fi
for _ in $(seq 30); do
  journalctl --user -u $UNIT --since "$(systemctl --user show -p ActiveEnterTimestamp --value $UNIT)" -o cat |
    grep 'Registered tunnel connection' >/dev/null && { echo "https://$SITE"; echo "https://$APIH"; exit 0; }
  sleep 1
done
echo "tunnel not connected yet; see: journalctl --user -u $UNIT" >&2; exit 1
EOF
