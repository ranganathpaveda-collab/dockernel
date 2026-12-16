#!/usr/bin/env bash
set -e
DIR="$(cd "$(dirname "$0")" && pwd)"
(sleep 1 && (xdg-open "http://127.0.0.1:4321" 2>/dev/null || open "http://127.0.0.1:4321" 2>/dev/null || true)) &
exec node "$DIR/src/cli.mjs" studio "${1:-$PWD}"
