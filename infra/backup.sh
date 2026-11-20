#!/usr/bin/env bash
# Database backup and restore for the local compose stack (spec 8.11: backups and a tested restore).
# The hosted method depends on the host (managed snapshots, pg_dump jobs); this script is the
# tested reference for what a good backup contains and how to bring it back.
#
#   infra/backup.sh backup  <file>            write a custom-format dump of the "calls" database
#   infra/backup.sh restore <file> <dbname>   restore that dump into a NEW database called <dbname>
set -euo pipefail

CONTAINER="${PG_CONTAINER:-infra-postgres-1}"
PGUSER="${PGUSER:-calls}"
SOURCE_DB="${SOURCE_DB:-calls}"

case "${1:-}" in
  backup)
    out="${2:?usage: backup.sh backup <file>}"
    # Dump to a temporary file and move it into place only when the dump succeeded, so a failed
    # run never leaves a truncated file under the backup name.
    tmp="$out.tmp"
    trap 'rm -f "$tmp"' EXIT
    docker exec "$CONTAINER" pg_dump -U "$PGUSER" -Fc "$SOURCE_DB" > "$tmp"
    mv "$tmp" "$out"
    trap - EXIT
    echo "backup written: $out ($(wc -c < "$out") bytes)"
    ;;
  restore)
    file="${2:?usage: backup.sh restore <file> <dbname>}"
    target="${3:?usage: backup.sh restore <file> <dbname>}"
    docker exec "$CONTAINER" psql -U "$PGUSER" -d postgres -v ON_ERROR_STOP=1 -c "create database \"$target\""
    if ! docker exec -i "$CONTAINER" pg_restore -U "$PGUSER" -d "$target" --no-owner < "$file"; then
      echo "restore failed: database \"$target\" is incomplete; drop it before trying again" >&2
      exit 1
    fi
    echo "restored $file into database $target"
    ;;
  *)
    echo "usage: backup.sh backup <file> | restore <file> <dbname>" >&2
    exit 2
    ;;
esac
