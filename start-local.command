#!/bin/sh
set -eu
cd "$(dirname "$0")"
ARABIC_NODE=$(command -v node || true)
if [ -z "$ARABIC_NODE" ]; then
  ARABIC_NODE="$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node"
fi
if [ ! -x "$ARABIC_NODE" ]; then
  echo "Node.js 22.12 or newer is required."
  exit 1
fi
exec "$ARABIC_NODE" scripts/start-local.mjs
