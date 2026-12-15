# Yedekleme betiklerinin ortak yardımcısı (source edilir, tek başına çalıştırılmaz).
#
# Bağlantı adresindeki parola komut satırına yazılırsa aynı makinedeki her kullanıcı onu `ps`
# ya da /proc/<pid>/cmdline ile okuyabilir. pg_url_without_password parolayı adresten çıkarır,
# PGPASSWORD ortam değişkenine koyar ve parolasız adresi PG_URL değişkenine yazar. Ortam
# değişkenini yalnızca sürecin sahibi ve root okuyabilir. Adreste parola yoksa PGPASSWORD'e
# dokunulmaz (~/.pgpass ya da önceden verilmiş PGPASSWORD kullanılmaya devam eder).
#
# Adres biçimi: postgresql://kullanici:parola@sunucu:port/veritabani?secenekler
# Paroladaki yüzde kodlaması (%40 gibi) çözülür.
pg_url_without_password() {
  local url="$1" scheme rest userinfo hostpart user password
  PG_URL="$url"
  case "$url" in
    postgres://*|postgresql://*) ;;
    *) return 0 ;;
  esac
  scheme="${url%%://*}://"
  rest="${url#*://}"
  # Kullanıcı bilgisi, sunucu kısmından önceki son '@' işaretine kadardır.
  hostpart="${rest%%/*}"
  case "$hostpart" in
    *@*) ;;
    *) return 0 ;;
  esac
  userinfo="${hostpart%@*}"
  case "$userinfo" in
    *:*) ;;
    *) return 0 ;;
  esac
  user="${userinfo%%:*}"
  password="${userinfo#*:}"
  # Yüzde kodlamasını çöz: önce ters bölüler korunur, sonra %XX baytları açılır.
  password="${password//\\/\\\\}"
  password="${password//%/\\x}"
  printf -v password '%b' "$password"
  export PGPASSWORD="$password"
  PG_URL="${scheme}${user}@${rest#*"$userinfo"@}"
}
