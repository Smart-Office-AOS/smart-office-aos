#!/usr/bin/env bash
# REL-03 (H8-8, #159): yedeği BOŞ bir veritabanına geri yükler. Hedefte tablo varsa durur;
# var olan veritabanının üzerine yazmaz, hiçbir şey silmez.
#
#   TARGET_DATABASE_URL=postgresql://aos:parola@localhost:5432/smart_office_restore \
#     bash scripts/backup/restore-db.sh backups/smart_office-20261212-120000.dump
set -euo pipefail
DUMP="${1:?yedek dosyası}"
: "${TARGET_DATABASE_URL:?TARGET_DATABASE_URL tanımlı değil}"
PSQL="${PSQL:-psql}"
PG_RESTORE="${PG_RESTORE:-pg_restore}"
# Adresteki parola komut satırına yazılmaz; PGPASSWORD ile verilir (pg-url.sh).
# shellcheck source=pg-url.sh
. "$(cd "$(dirname "$0")" && pwd)/pg-url.sh"
pg_url_without_password "$TARGET_DATABASE_URL"

TABLES="$($PSQL "$PG_URL" -Atc "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public'")"
if [ "$TABLES" != "0" ]; then
  echo "Hedef veritabanı boş değil ($TABLES tablo). Geri yükleme yalnızca boş veritabanına yapılır." >&2
  exit 1
fi

$PG_RESTORE --no-owner --exit-on-error --dbname="$PG_URL" "$DUMP"
echo "Geri yüklendi: $DUMP"
