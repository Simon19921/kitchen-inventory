#!/usr/bin/env bash
# Restores a weekly backup (made by .github/workflows/backup.yml) into a Supabase database.
#
#   supabase/backup/restore.sh <backup-YYYY-MM-DD.tgz.gpg> <database URL>
#
# The target must have the app's tables and no data yet: a new Supabase project after the
# "Deploy Supabase" workflow has applied the migrations (or, to test, the local stack after
# `npx supabase db reset --no-seed`). The passphrase is asked for (BACKUP_PASSPHRASE, kept in
# the owner's password manager); set BACKUP_PASSPHRASE in the environment to skip the question.
# Needs gpg, tar and psql. Steps in README.md, "Backups".
set -euo pipefail

[ $# -eq 2 ] || { echo "Usage: $0 <backup .tgz.gpg file> <database URL>" >&2; exit 2; }
file=$1
db=$2
[ -f "$file" ] || { echo "No such file: $file" >&2; exit 2; }

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

if [ -z "${BACKUP_PASSPHRASE:-}" ]; then
  read -r -s -p "Backup passphrase: " BACKUP_PASSPHRASE
  echo
fi
gpg --batch --quiet --pinentry-mode loopback --passphrase-fd 3 --decrypt --output "$work/backup.tgz" "$file" 3<<<"$BACKUP_PASSPHRASE" 2>/dev/null \
  || { echo "Could not open the backup: wrong passphrase, or not a backup file." >&2; exit 1; }
tar -xzf "$work/backup.tgz" -C "$work"
[ -s "$work/data.sql" ] || { echo "The backup has no data.sql: wrong file?" >&2; exit 1; }

# Supabase's file storage is not used by the app and can't be written by this role: skipped.
awk '/^COPY "storage"\./{skip=1} skip && /^\\\.$/{skip=0; next} !skip' "$work/data.sql" > "$work/data-app.sql"

count() { psql "$db" -Atc "select count(*) from public.households" ; }
existing=$(count)
[ "$existing" = 0 ] || { echo "The target already has $existing households: restore only into an empty database." >&2; exit 1; }

# One transaction: all or nothing. Triggers are off while loading (the data already holds their results).
psql "$db" --quiet --single-transaction -v ON_ERROR_STOP=1 \
  -c 'SET session_replication_role = replica' \
  -f "$work/data-app.sql" > /dev/null

echo "Restored: $(psql "$db" -Atc "select (select count(*) from auth.users) || ' accounts, ' || (select count(*) from public.households) || ' households, ' || (select count(*) from public.inventory_items) || ' inventory items'")."
echo "Schema at backup time, for reference: schema.sql and roles.sql inside the backup."
