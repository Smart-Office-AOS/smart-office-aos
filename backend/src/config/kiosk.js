// Kiosk cihazı ayarları (Hafta 4, K8 / KSK-05)

// Cihaz başına dakikada en fazla istek. Kiosk ekranı yavaş ve tek kişilik olduğu için
// normal kullanım bunun çok altında kalır; aşılması kötüye kullanım işaretidir.
const KIOSK_RATE_LIMIT_PER_MINUTE = Number(process.env.KIOSK_RATE_LIMIT_PER_MINUTE) || 30;

// Anahtar başlığı. Tarayıcı CORS ön kontrolünde bu başlığa izin verilir (cors varsayılanı).
const KIOSK_KEY_HEADER = 'x-kiosk-key';

// lastSeenAt her istekte değil, en fazla bu aralıkla güncellenir (gereksiz yazma olmasın).
const LAST_SEEN_UPDATE_MS = 60 * 1000;

module.exports = { KIOSK_RATE_LIMIT_PER_MINUTE, KIOSK_KEY_HEADER, LAST_SEEN_UPDATE_MS };
