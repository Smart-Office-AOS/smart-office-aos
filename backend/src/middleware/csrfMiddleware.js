const { isAllowedOrigin } = require('../config/origins');

// Çerezle çalışan uçlarda (refresh, logout) isteğin izinli frontend'den geldiğini doğrular.
// İzinli adresler ALLOWED_ORIGINS ortam değişkeninden okunur (src/config/origins.js).
const csrfProtection = (req, res, next) => {
  if (!isAllowedOrigin(req.get('origin'))) {
    return res.status(403).json({
      message: 'CSRF koruması: Bu isteğe izin verilmiyor.',
    });
  }

  next();
};

module.exports = csrfProtection;
