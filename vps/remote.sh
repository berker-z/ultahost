#!/usr/bin/env bash
# Runs ON wired (piped in by lib.sh as `ssh wired bash -s -- <cmd>`).
# Commands: up | down | status | link-off | link-on | key
set -euo pipefail
D=~/mockvps; mkdir -p "$D"; cd "$D"
IMG_URL=https://cloud.debian.org/images/cloud/trixie/latest/debian-13-genericcloud-amd64.qcow2
IMG_FALLBACK=https://cloud.debian.org/images/cloud/bookworm/latest/debian-12-genericcloud-amd64.qcow2

# Tools from nixpkgs, with out-links in ~/mockvps/.tools as GC roots.
tool() { # tool <attr> <binary>
  [ -e ".tools/$1/bin/$2" ] || nix build -o ".tools/$1" "nixpkgs#$1" >&2
  echo "$D/.tools/$1/bin/$2"
}
running() { [ -f qemu.pid ] && kill -0 "$(cat qemu.pid)" 2>/dev/null; }
qmp() { # qmp <json>: send one command after the capabilities handshake
  printf '{"execute":"qmp_capabilities"}\n%s\n' "$1" |
    "$(tool socat socat)" -t2 - UNIX-CONNECT:"$D/qmp.sock" | grep -v '"QMP"' | tail -1
}

case "$1" in
  up)
    [ -f base.qcow2 ] || { curl -fsSL -o base.part "$IMG_URL" || curl -fsSL -o base.part "$IMG_FALLBACK"; mv base.part base.qcow2; }
    [ -f id_ed25519 ] || ssh-keygen -q -t ed25519 -N '' -C mock-vps -f id_ed25519
    if [ ! -f seed.iso ]; then   # cloud-init NoCloud seed
      mkdir -p seed
      printf 'instance-id: customer-vps-1\nlocal-hostname: customer-vps\n' > seed/meta-data
      cat > seed/user-data <<EOF
#cloud-config
hostname: customer-vps
users:
  - name: debian
    sudo: ALL=(ALL) NOPASSWD:ALL
    shell: /bin/bash
    ssh_authorized_keys:
      - $(cat id_ed25519.pub)
package_update: true
packages: [nginx]
runcmd:
  - systemctl enable --now nginx
EOF
      "$(tool cdrkit genisoimage)" -quiet -o seed.iso -V cidata -J -r seed/user-data seed/meta-data
    fi
    QEMU=$(tool qemu_kvm qemu-system-x86_64)
    if [ ! -f disk.qcow2 ]; then   # overlay keeps base.qcow2 pristine
      "$(dirname "$QEMU")/qemu-img" create -q -f qcow2 -F qcow2 -b base.qcow2 disk.qcow2
      "$(dirname "$QEMU")/qemu-img" resize -q disk.qcow2 4G
    fi
    if running; then echo "VM already running (pid $(cat qemu.pid))"; exit 0; fi
    rm -f qmp.sock
    "$QEMU" -name customer-vps -machine q35,accel=kvm -cpu host -smp 2 -m 1024 \
      -drive file=disk.qcow2,if=virtio,format=qcow2 \
      -drive file=seed.iso,if=virtio,format=raw,readonly=on \
      -netdev user,id=net0,hostfwd=tcp:0.0.0.0:2222-:22,hostfwd=tcp:0.0.0.0:8080-:80 \
      -device virtio-net-pci,netdev=net0 \
      -qmp unix:"$D/qmp.sock",server=on,wait=off \
      -serial file:"$D/serial.log" -display none -monitor none \
      -daemonize -pidfile "$D/qemu.pid" </dev/null >/dev/null 2>&1
    echo "VM started (pid $(cat qemu.pid))" ;;
  down)
    running || { echo "VM not running"; rm -f qemu.pid; exit 0; }
    pid=$(cat qemu.pid); qmp '{"execute":"quit"}' >/dev/null 2>&1 || true
    for _ in $(seq 10); do kill -0 "$pid" 2>/dev/null || break; sleep 0.5; done
    kill -0 "$pid" 2>/dev/null && { echo "QMP quit failed, killing $pid"; kill -9 "$pid"; }
    rm -f qemu.pid qmp.sock; echo "VM stopped" ;;
  status)   running && echo "running (pid $(cat qemu.pid))" || echo "stopped" ;;
  link-off) qmp '{"execute":"set_link","arguments":{"name":"net0","up":false}}' ;;
  link-on)  qmp '{"execute":"set_link","arguments":{"name":"net0","up":true}}' ;;
  key)      cat id_ed25519 ;;
  *) echo "unknown command: $1" >&2; exit 1 ;;
esac
