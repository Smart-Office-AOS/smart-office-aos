// Ziyaret daveti ayarları.

const { numberFromEnv } = require('./env');

// Davet oluşturma ve yeniden gönderme: kullanıcı başına 15 dakikada en fazla istek (ikisi birlikte
// sayılır). Her istek şirket adına dış bir adrese e-posta gönderdiği için sınırsız olması
// istenmeyen toplu gönderime yol açabilir (güvenlik taraması M5). E2E ve yük testi yükseltir.
const INVITATION_RATE_LIMIT = numberFromEnv('INVITATION_RATE_LIMIT', 30);
const INVITATION_RATE_WINDOW_MS = 15 * 60 * 1000;

// Ziyaret penceresi (güvenlik taraması F5): başlangıç en fazla bu kadar gün ileride, süre en
// fazla bu kadar saat olabilir. Sınırsız pencere yıllarca geçerli bir giriş QR'ı üretilmesine
// izin veriyordu. Rezervasyondaki 30 günlük ileri tarih sınırı örnek alındı.
const VISIT_MAX_DAYS_AHEAD = numberFromEnv('VISIT_MAX_DAYS_AHEAD', 30);
const VISIT_MAX_DURATION_HOURS = numberFromEnv('VISIT_MAX_DURATION_HOURS', 24);

// Davet başına en fazla yeniden gönderme ve kullanıcı başına son 24 saatte en fazla davet
// (güvenlik taraması M5'in kalanı). 15 dakikalık sınır kısa süreli patlamayı, bunlar aynı
// adrese tekrar tekrar ve gün boyunca dağıtılmış gönderimi sınırlar. E2E ve yük testi yükseltir.
const INVITATION_MAX_RESENDS = numberFromEnv('INVITATION_MAX_RESENDS', 5);
const INVITATION_DAILY_LIMIT = numberFromEnv('INVITATION_DAILY_LIMIT', 100);

module.exports = {
  INVITATION_RATE_LIMIT,
  INVITATION_MAX_RESENDS,
  INVITATION_DAILY_LIMIT,
  INVITATION_RATE_WINDOW_MS,
  VISIT_MAX_DAYS_AHEAD,
  VISIT_MAX_DURATION_HOURS,
};
