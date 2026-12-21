#!/usr/bin/env bash
# Stop the mock VPS on $VPS_HOST: QMP quit, then kill via pidfile if it lingers.
source "$(dirname "$0")/lib.sh"
on_host down
