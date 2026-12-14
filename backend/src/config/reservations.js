// Rezervasyon kuralları (Hafta 5, RES-02 / RES-04, K12 / K14). Ekip onayı bekleyen öneri
// değerlerdir; farklı karar verilirse .env ile ya da buradan tek yerde değiştirilir.

function numberFromEnv(name, fallback) {
  const raw = process.env[name];
  const value = Number(raw);
  return raw !== undefined && raw !== '' && Number.isFinite(value) && value > 0 ? value : fallback;
}

// Tek rezervasyonun en uzun süresi (dakika)
const RESERVATION_MAX_MINUTES = numberFromEnv('RESERVATION_MAX_MINUTES', 8 * 60);
// En kısa süre (dakika)
const RESERVATION_MIN_MINUTES = 15;
// En fazla kaç gün ileriye rezervasyon yapılabilir
const RESERVATION_MAX_ADVANCE_DAYS = numberFromEnv('RESERVATION_MAX_ADVANCE_DAYS', 30);
// Kullanım onayı (check-in) başlangıçtan bu kadar dakika önce açılır
const RESERVATION_CHECK_IN_EARLY_MINUTES = 15;
// K14 / RES-04: başlangıçtan bu kadar dakika sonra kullanım onayı yoksa otomatik iptal
const RESERVATION_NO_SHOW_MINUTES = numberFromEnv('RESERVATION_NO_SHOW_MINUTES', 15);
// Bir kullanıcının aynı anda sahip olabileceği en fazla etkin, bitmemiş rezervasyon (güvenlik
// taraması M6). Sınır yokken tek bir kullanıcı bütün odaları 30 gün boyunca kapatabiliyordu.
const RESERVATION_MAX_ACTIVE_PER_USER = numberFromEnv('RESERVATION_MAX_ACTIVE_PER_USER', 10);

module.exports = {
  RESERVATION_MAX_MINUTES,
  RESERVATION_MAX_ACTIVE_PER_USER,
  RESERVATION_MIN_MINUTES,
  RESERVATION_MAX_ADVANCE_DAYS,
  RESERVATION_CHECK_IN_EARLY_MINUTES,
  RESERVATION_NO_SHOW_MINUTES,
};
