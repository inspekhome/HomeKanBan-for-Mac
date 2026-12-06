#!/bin/sh
set -eu
PACKAGE_ROOT=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
if [ "$(/usr/sbin/sysctl -n hw.optional.arm64 2>/dev/null || true)" != "1" ]; then
  printf '%s\n' 'This HomeKanban package requires an Apple Silicon Mac (M1 or later).'
  exit 1
fi
if [ ! -x "$PACKAGE_ROOT/runtime/node" ] || [ ! -f "$PACKAGE_ROOT/app/server.js" ]; then
  printf '%s\n' 'Extract the complete ZIP. Keep app and runtime beside this launch file.'
  exit 1
fi
printf '%s\n' 'HomeKanban v0.18.99 for Apple Silicon Mac' \
  'Keep this Terminal window open while using HomeKanban.' \
  'Use Exit in HomeKanban when finished. Your saved data remains on this Mac.'
cd "$PACKAGE_ROOT"
exec "$PACKAGE_ROOT/runtime/node" "$PACKAGE_ROOT/app/server.js"
