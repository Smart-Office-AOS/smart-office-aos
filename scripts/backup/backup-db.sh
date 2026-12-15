#!/usr/bin/env bash
# REL-02 (H8-8, #159): PostgreSQL veritabanının sıkıştırılmış yedeği.
# - pg_dump özel biçim (-Fc, sıkıştırılmış); dosya adında UTC tarih-saat.
# - Son KEEP yedek saklanır, eskisi yalnızca yeni yedek başarılıysa silinir.
# - Her çalıştırma yedekleme kaydına bir satır yazar: başlangıç, bitiş, dosya, boyut, sonuç, mesaj.
# - Yedek ve kayıt kişisel veri içerir: dosyalar yalnızca sahibine okunur (umask 077).
# - Adresteki parola pg_dump'ın komut satırına yazılmaz; PGPASSWORD ile verilir (pg-url.sh).
#
# Ortam değişkenleri:
#   DATABASE_URL  Yedeklenecek veritabanı (zorunlu), ör. postgresql://aos:parola@localhost:5432/smart_office
#   BACKUP_DIR    Yedek klasörü (varsayılan: depo kökünde backups/)
#   KEEP          Saklanacak yedek sayısı (varsayılan: 7)
#   PG_DUMP       pg_dump komutu (varsayılan: pg_dump). Docker Compose için bkz. docs/yedekleme.md
#
# Kullanım: DATABASE_URL=... bash scripts/backup/backup-db.sh
set -uo pipefail
umask 077

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
BACKUP_DIR="${BACKUP_DIR:-$ROOT/backups}"
KEEP="${KEEP:-7}"
PG_DUMP="${PG_DUMP:-pg_dump}"
LOG="$BACKUP_DIR/yedekleme-kaydi.csv"
# shellcheck source=pg-url.sh
. "$ROOT/scripts/backup/pg-url.sh"

: "${DATABASE_URL:?DATABASE_URL tanımlı değil}"
DB_NAME="$(basename "${DATABASE_URL%%\?*}")"
pg_url_without_password "$DATABASE_URL"
mkdir -p "$BACKUP_DIR"
[ -f "$LOG" ] || echo "baslangic,bitis,veritabani,dosya,boyut_bayt,sonuc,mesaj" > "$LOG"

STARTED="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
FILE="$BACKUP_DIR/${DB_NAME}-$(date -u +%Y%m%d-%H%M%S).dump"
TMP="$FILE.partial"

log() { # sonuc mesaj boyut
  local ended size
  ended="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  size="${3:-0}"
  # Mesajdaki virgül ve satır sonları CSV'yi bozmasın; parola içerebilecek bağlantı adresi yazılmaz.
  echo "$STARTED,$ended,$DB_NAME,$(basename "$FILE"),$size,$1,$(printf '%s' "$2" | tr ',\n' '; ' | cut -c1-300)" >> "$LOG"
}

# Çıktı stdout'tan alınır: PG_DUMP="docker compose exec -T db pg_dump" ile de aynı komut çalışır.
ERRFILE="$(mktemp)"
if $PG_DUMP --format=custom --compress=6 --no-owner "$PG_URL" > "$TMP" 2> "$ERRFILE" && [ -s "$TMP" ]; then
  rm -f -- "$ERRFILE"
  mv "$TMP" "$FILE"
  SIZE="$(stat -c %s "$FILE")"
  # Saklama: en yeni KEEP yedek kalır (yalnızca bu veritabanının yedekleri).
  ls -1t "$BACKUP_DIR/${DB_NAME}-"*.dump 2>/dev/null | tail -n +"$((KEEP + 1))" | while read -r old; do rm -f -- "$old"; done
  log BASARILI "tamamlandı" "$SIZE"
  echo "Yedek alındı: $FILE ($SIZE bayt)"
else
  ERR="$(cat "$ERRFILE")"
  rm -f -- "$TMP" "$ERRFILE"
  log HATA "${ERR:-boş çıktı}"
  echo "Yedek alınamadı: $ERR" >&2
  exit 1
fi
