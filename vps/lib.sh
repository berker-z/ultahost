# Shared settings for the mock VPS scripts. Sourced, not run.
# The VM runs on the host $VPS_HOST (default: wired); its state lives in ~/mockvps there.
VPS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
VPS_HOST="${VPS_HOST:-wired}"
STATE="$VPS_DIR/.state"            # local copy of the guest key
KEY="$STATE/id_ed25519"
SSH_PORT=2222
HTTP_PORT=8080
# Where this machine reaches the forwarded ports: wired directly, or
# VPS_ADDR=localhost when tunnel.sh is running.
VPS_ADDR="${VPS_ADDR:-$VPS_HOST}"

# Run a remote.sh command on the VM host: on_host up|down|status|link-off|link-on|key
on_host() { ssh -o BatchMode=yes "$VPS_HOST" bash -s -- "$@" < "$VPS_DIR/remote.sh"; }
