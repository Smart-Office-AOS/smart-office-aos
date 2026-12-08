// Çalışan devamı ayarları (Hafta 4, ATT-01 / ATT-02 / ATT-03, K9 / K10)
const crypto = require('crypto');
const { JWT_SECRET } = require('./jwt');

function numberFromEnv(name, fallback) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && process.env[name] !== '' && process.env[name] !== undefined ? value : fallback;
}

// Ofis konumu. Tanımlı değilse konum doğrulaması yapılamaz ve her tarama resepsiyon
// incelemesine düşer (konum tek başına kanıt sayılmaz, yokluğu da kaydı engellemez).
const OFFICE_LOCATION =
  process.env.OFFICE_LAT && process.env.OFFICE_LNG
    ? { lat: Number(process.env.OFFICE_LAT), lng: Number(process.env.OFFICE_LNG) }
    : null;

const OFFICE_RADIUS_M = numberFromEnv('OFFICE_RADIUS_M', 150);
// Tarayıcının bildirdiği doğruluk bundan kötüyse konum "belirsiz" sayılır.
const LOCATION_MAX_ACCURACY_M = numberFromEnv('LOCATION_MAX_ACCURACY_M', 100);

// Giriş ekranındaki QR bu sürede yenilenir; tarama için birkaç saniye tolerans tanınır.
const ATTENDANCE_QR_TTL_S = numberFromEnv('ATTENDANCE_QR_TTL_S', 30);
const ATTENDANCE_QR_GRACE_S = 10;

// Aynı kişinin art arda iki taraması (çift tıklama, iki sekme) giriş + çıkış sayılmasın.
const MIN_SCAN_INTERVAL_S = 60;

// Geç kalma eşiği (İstanbul saati, SS:DD)
const LATE_AFTER = /^\d{2}:\d{2}$/.test(process.env.ATTENDANCE_LATE_AFTER || '')
  ? process.env.ATTENDANCE_LATE_AFTER
  : '09:15';

// QR imza anahtarı JWT_SECRET'tan türetilir: ayrı bir sır yönetmeye gerek kalmaz,
// JWT ile aynı anahtar doğrudan kullanılmaz.
const ATTENDANCE_QR_KEY = crypto.hkdfSync('sha256', JWT_SECRET, 'aos', 'attendance-qr-v1', 32);

module.exports = {
  OFFICE_LOCATION,
  OFFICE_RADIUS_M,
  LOCATION_MAX_ACCURACY_M,
  ATTENDANCE_QR_TTL_S,
  ATTENDANCE_QR_GRACE_S,
  MIN_SCAN_INTERVAL_S,
  LATE_AFTER,
  ATTENDANCE_QR_KEY: Buffer.from(ATTENDANCE_QR_KEY),
};
