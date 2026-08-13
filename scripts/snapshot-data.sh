#!/usr/bin/env bash

set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
data_dir="${MARGIN_DATA_DIR:-$repo_root/data}"
database_path="$data_dir/knowledge.sqlite"
snapshot_path="$repo_root/data/knowledge.sql"

if ! command -v sqlite3 >/dev/null 2>&1; then
  echo "sqlite3 is required to snapshot Margin data." >&2
  exit 1
fi

if [[ ! -f "$database_path" ]]; then
  echo "Margin database not found at $database_path" >&2
  exit 1
fi

mkdir -p "$(dirname "$snapshot_path")"

snapshot_db="$(mktemp "${TMPDIR:-/tmp}/margin-knowledge.XXXXXX.sqlite")"
snapshot_sql="$(mktemp "${TMPDIR:-/tmp}/margin-knowledge.XXXXXX.sql")"
trap 'rm -f "$snapshot_db" "$snapshot_sql"' EXIT

# SQLite's online backup produces a consistent copy even while Margin is open.
sqlite3 "$database_path" ".timeout 5000" ".backup '$snapshot_db'"

integrity_result="$(sqlite3 "$snapshot_db" "PRAGMA integrity_check;")"
if [[ "$integrity_result" != "ok" ]]; then
  echo "Snapshot integrity check failed: $integrity_result" >&2
  exit 1
fi

sqlite3 "$snapshot_db" .dump > "$snapshot_sql"
mv "$snapshot_sql" "$snapshot_path"

echo "Updated $snapshot_path"
