#!/usr/bin/env bash
# H8-7 (#158): tek ölçüm koşusu. Arka uç (start-backend.sh) çalışıyor olmalı.
# Kullanım (depo kökünden): bash loadtest/run.sh <sanal kullanıcı> <etiket> [süre]
#   bash loadtest/run.sh 30 vu30-1 5m
set -euo pipefail
VUS="${1:?sanal kullanıcı sayısı}"
LABEL="${2:?etiket}"
DURATION="${3:-5m}"
K6="${K6:-k6}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
export DATABASE_URL="${LOAD_DATABASE_URL:-postgresql://aos:aos_dev_pass@localhost:5432/smart_office_load}"

PID="$(pgrep -f 'node src/index.js' | head -1)"
[ -n "$PID" ] || { echo "Arka uç çalışmıyor: önce bash loadtest/start-backend.sh" >&2; exit 1; }

# Her koşu yeni, kullanılmamış QR kodlarıyla başlar (tek kullanımlık).
node "$ROOT/loadtest/prepare.js" --qr 1500

case "$DURATION" in
  *m) SECONDS_TOTAL=$(( ${DURATION%m} * 60 + 10 )) ;;
  *s) SECONDS_TOTAL=$(( ${DURATION%s} + 10 )) ;;
  *) echo "Süre 5m ya da 300s biçiminde olmalı" >&2; exit 1 ;;
esac
mkdir -p "$ROOT/loadtest/results/raw"
DB_NAME="${DATABASE_URL##*/}"; DB_NAME="${DB_NAME%%\?*}"
node "$ROOT/loadtest/sample.js" --pid "$PID" --db "$DB_NAME" --out "$ROOT/loadtest/results/raw/$LABEL.csv" --seconds "$SECONDS_TOTAL" &
SAMPLER=$!

cd "$ROOT/loadtest"
"$K6" run --quiet --no-usage-report -e VUS="$VUS" -e DURATION="$DURATION" -e LABEL="$LABEL" scenario.js
wait "$SAMPLER"
echo "Sonuç: loadtest/results/$LABEL.json, kaynak örnekleri: loadtest/results/raw/$LABEL.csv"
