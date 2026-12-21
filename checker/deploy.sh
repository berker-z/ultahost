#!/usr/bin/env bash
# Deploy the checker to wired as a systemd user unit. Run from this folder's machine.
set -euo pipefail
cd "$(dirname "$0")"
HOST="${HOST:-wired}"
REMOTE='~/ultahost'

# 1. Node 22 from nixpkgs, kept as an out-link (also a GC root). wired's login shell is fish.
ssh "$HOST" bash -s <<'EOF'
set -euo pipefail
mkdir -p ~/ultahost/checker ~/ultahost/.tools ~/.config/systemd/user
[ -x ~/ultahost/.tools/node/bin/node ] || nix build nixpkgs#nodejs_22 -o ~/ultahost/.tools/node
EOF

# 2. Code, lockfile and unit.
rsync -a --delete src/ "$HOST:$REMOTE/checker/src/"
rsync -a package.json package-lock.json ultahost-checker.service "$HOST:$REMOTE/checker/"

# 3. Dependencies with that node, then (re)start the unit.
ssh "$HOST" bash -s <<'EOF'
set -euo pipefail
cd ~/ultahost/checker
PATH=~/ultahost/.tools/node/bin:$PATH npm ci --omit=dev --no-audit --no-fund
ln -sf ~/ultahost/checker/ultahost-checker.service ~/.config/systemd/user/ultahost-checker.service
systemctl --user daemon-reload
systemctl --user enable --now ultahost-checker
systemctl --user restart ultahost-checker
sleep 2
systemctl --user --no-pager status ultahost-checker | head -12
EOF
