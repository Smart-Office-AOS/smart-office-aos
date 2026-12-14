#!/usr/bin/env bash
# H8-7 (#158): yük testi için arka uç. Yalnızca yük veritabanına bağlanır; hız sınırları yükseltilir.
# Kullanım (depo kökünden): bash loadtest/start-backend.sh
set -euo pipefail
cd "$(dirname "$0")/../backend"

export DATABASE_URL="${LOAD_DATABASE_URL:-postgresql://aos:aos_dev_pass@localhost:5432/smart_office_load}"
case "$DATABASE_URL" in *load*) ;; *) echo "Güvenlik: veritabanı adı 'load' içermiyor." >&2; exit 1 ;; esac

export NODE_ENV=production
export PORT="${LOAD_PORT:-3200}"
export JWT_SECRET="${JWT_SECRET:-yuk-testi-icin-yerel-anahtar-en-az-32-karakter}"
export ALLOWED_ORIGINS="http://localhost:5173"
export APP_URL="http://localhost:5173"
# Davet e-postaları yerel Mailpit'e gider (SMTP 1025); gerçek adrese posta gitmez.
export SMTP_HOST=localhost SMTP_PORT=1025 SMTP_SECURE=false SMTP_REQUIRE_TLS=false MAIL_FROM="Smart Office <no-reply@smartoffice.test>"
# Hız sınırı: 48 sanal kullanıcı aynı IP'den (127.0.0.1) gelir. Giriş sınırı yalnızca başarısız
# denemeleri sayar; yine de yük testinde yükseltilir. Diğer sınırlar bu senaryoda kullanılmaz.
export LOGIN_RATE_LIMIT=100000
# Çalışan sanal kullanıcılar davet oluşturur (POST /visits); kullanıcı başına davet sınırı da yükseltilir.
export INVITATION_RATE_LIMIT=100000
export INVITATION_DAILY_LIMIT=100000

exec node src/index.js
