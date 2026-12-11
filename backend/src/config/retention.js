// Saklama süreleri (Hafta 7, K23). Ekip onayı bekleyen öneri değerlerdir; .env ile değiştirilir.
// Geçersiz ya da boş değerde varsayılan kullanılır.

function daysFromEnv(name, fallback) {
  const raw = process.env[name];
  const value = Number(raw);
  return raw !== undefined && raw !== '' && Number.isInteger(value) && value > 0 ? value : fallback;
}

const RETENTION_DAYS = Object.freeze({
  // Ziyaretçinin adı, e-postası ve telefonu son ziyaretinin bitişinden bu kadar gün sonra anonimleşir.
  visitor: daysFromEnv('RETENTION_VISITOR_DAYS', 365),
  // Giriş denemeleri
  loginAttempt: daysFromEnv('RETENTION_LOGIN_ATTEMPT_DAYS', 90),
  // Okunmuş bildirimler (okunma zamanından itibaren)
  notification: daysFromEnv('RETENTION_NOTIFICATION_DAYS', 180),
  // Kapanmış oturumlar ve kullanılmış/süresi dolmuş hesap bağlantıları
  session: daysFromEnv('RETENTION_SESSION_DAYS', 30),
});

module.exports = { RETENTION_DAYS, daysFromEnv };
