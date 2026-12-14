// Ziyaret daveti ayarları.

// Davet oluşturma ve yeniden gönderme: kullanıcı başına 15 dakikada en fazla istek (ikisi birlikte
// sayılır). Her istek şirket adına dış bir adrese e-posta gönderdiği için sınırsız olması
// istenmeyen toplu gönderime yol açabilir (güvenlik taraması M5). E2E ve yük testi yükseltir.
const INVITATION_RATE_LIMIT = Number(process.env.INVITATION_RATE_LIMIT || 30);
const INVITATION_RATE_WINDOW_MS = 15 * 60 * 1000;

// Ziyaret penceresi (güvenlik taraması F5): başlangıç en fazla bu kadar gün ileride, süre en
// fazla bu kadar saat olabilir. Sınırsız pencere yıllarca geçerli bir giriş QR'ı üretilmesine
// izin veriyordu. Rezervasyondaki 30 günlük ileri tarih sınırı örnek alındı.
const VISIT_MAX_DAYS_AHEAD = Number(process.env.VISIT_MAX_DAYS_AHEAD || 30);
const VISIT_MAX_DURATION_HOURS = Number(process.env.VISIT_MAX_DURATION_HOURS || 24);

module.exports = {
  INVITATION_RATE_LIMIT,
  INVITATION_RATE_WINDOW_MS,
  VISIT_MAX_DAYS_AHEAD,
  VISIT_MAX_DURATION_HOURS,
};
