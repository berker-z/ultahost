#!/usr/bin/env bash
# Deploy site/ (index.html, health) into the guest's /var/www/html, served by nginx.
set -euo pipefail
source "$(dirname "$0")/lib.sh"
S="$VPS_DIR/ssh.sh"

tar -C "$VPS_DIR/site" -cf - . | $S 'sudo tar -C /var/www/html --no-same-owner -xf - &&
  sudo rm -f /var/www/html/index.nginx-debian.html &&
  sudo chmod -R a+rX /var/www/html && ls -l /var/www/html'
