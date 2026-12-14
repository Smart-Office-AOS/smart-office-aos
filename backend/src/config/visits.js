// Ziyaret daveti ayarları.

// Davet oluşturma ve yeniden gönderme: kullanıcı başına 15 dakikada en fazla istek (ikisi birlikte
// sayılır). Her istek şirket adına dış bir adrese e-posta gönderdiği için sınırsız olması
// istenmeyen toplu gönderime yol açabilir (güvenlik taraması M5). E2E ve yük testi yükseltir.
const INVITATION_RATE_LIMIT = Number(process.env.INVITATION_RATE_LIMIT || 30);
const INVITATION_RATE_WINDOW_MS = 15 * 60 * 1000;

module.exports = { INVITATION_RATE_LIMIT, INVITATION_RATE_WINDOW_MS };
