// Kiosk uç noktalarının koruması (KSK-05): cihaz anahtarı + cihaz başına hız sınırı.
// Kullanıcı oturumu (JWT) burada geçerli değildir; kiosk yalnızca kendi anahtarıyla konuşur.
const { rateLimit } = require('express-rate-limit');
const kioskDeviceService = require('../services/kioskDeviceService');
const { KIOSK_KEY_HEADER, KIOSK_RATE_LIMIT_PER_MINUTE } = require('../config/kiosk');

async function requireKioskDevice(req, res, next) {
  try {
    const device = await kioskDeviceService.authenticate(req.get(KIOSK_KEY_HEADER));

    if (!device) {
      return res.status(401).json({
        success: false,
        code: 'KIOSK_UNAUTHORIZED',
        message: 'Kiosk cihazı tanınmadı.',
      });
    }

    req.kiosk = device;
    return next();
  } catch (error) {
    return next(error);
  }
}

// Cihaz kimliği doğrulandıktan sonra çalışır: sayaç anahtar değil cihaz kimliğine göre tutulur.
function createKioskRateLimiter({ limit = KIOSK_RATE_LIMIT_PER_MINUTE, windowMs = 60 * 1000 } = {}) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (req) => `kiosk:${req.kiosk.id}`,
    handler: (req, res, next, options) =>
      res.status(options.statusCode).json({
        success: false,
        code: 'RATE_LIMITED',
        message: 'Çok fazla istek yapıldı. Lütfen biraz bekleyip tekrar deneyin.',
      }),
  });
}

module.exports = { requireKioskDevice, createKioskRateLimiter };
