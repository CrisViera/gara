#!/usr/bin/env sh
set -eu

ROOT="${1:-$(cd "$(dirname "$0")/.." && pwd)}"
DATA="${GARA_DATA_DIR:-$ROOT/data}"
STAMP="$(date +%Y%m%d-%H%M%S)"
OUT="${2:-$ROOT/backups/gara-data-$STAMP.tar.gz}"

mkdir -p "$(dirname "$OUT")"
tar -czf "$OUT" -C "$DATA" . 2>/dev/null || tar -czf "$OUT" -C "$ROOT" data
echo "Backup: $OUT"
