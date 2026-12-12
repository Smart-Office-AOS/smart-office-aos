// E2E ortamının tek ayar noktası. Varsayılanlar yerel geliştirmeye göredir;
// CI aynı değişkenleri workflow'da verir.
const BACKEND_PORT = Number(process.env.E2E_BACKEND_PORT || 3100);
const FRONTEND_PORT = Number(process.env.E2E_FRONTEND_PORT || 5174);

module.exports = {
  BACKEND_PORT,
  FRONTEND_PORT,
  BASE_URL: `http://localhost:${FRONTEND_PORT}`,
  BACKEND_URL: `http://localhost:${BACKEND_PORT}`,
  // Testler bu veritabanına sentetik kayıt yazar. Adında "e2e" geçmeyen
  // bir veritabanı verilirse start-backend.js çalışmayı durdurur.
  DATABASE_URL:
    process.env.E2E_DATABASE_URL || 'postgresql://aos:aos_dev_pass@localhost:5432/smart_office_e2e',
  MAILPIT_URL: process.env.MAILPIT_URL || 'http://localhost:8025',
  SMTP_PORT: process.env.E2E_SMTP_PORT || '1025',
  KIOSK_KEY: 'gelistirme-kiosk-anahtari-yalnizca-yerel-0001',
};
