// CORS ve CSRF'nin izin verdiği frontend adresleri (issue #86).
// ALLOWED_ORIGINS: virgülle ayrılmış liste, ör. "http://localhost:5173,https://ofis.example.com".
// Boşsa yerel geliştirme adresi kullanılır.

const DEFAULT_ALLOWED_ORIGINS = ['http://localhost:5173'];

// Tarayıcının gönderdiği Origin sonda "/" içermez; listedeki fazladan "/" eşleşmeyi bozmasın.
function parseAllowedOrigins(value) {
  const origins = String(value ?? '')
    .split(',')
    .map((item) => item.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  return origins.length > 0 ? origins : DEFAULT_ALLOWED_ORIGINS;
}

const ALLOWED_ORIGINS = parseAllowedOrigins(process.env.ALLOWED_ORIGINS);

function isAllowedOrigin(origin, allowed = ALLOWED_ORIGINS) {
  return Boolean(origin) && allowed.includes(origin);
}

module.exports = {
  DEFAULT_ALLOWED_ORIGINS,
  ALLOWED_ORIGINS,
  parseAllowedOrigins,
  isAllowedOrigin,
};

// E-postalardaki bağlantıların (parola sıfırlama, e-posta doğrulama) açılacağı frontend adresi.
// APP_URL boşsa ALLOWED_ORIGINS listesindeki ilk adres kullanılır.
const APP_URL = String(process.env.APP_URL || ALLOWED_ORIGINS[0]).trim().replace(/\/+$/, '');

module.exports.APP_URL = APP_URL;
