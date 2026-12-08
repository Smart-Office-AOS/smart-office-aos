// Kiosk API'si (Hafta 4). Tüm uç noktalar cihaz anahtarı ister (X-Kiosk-Key) ve
// cihaz başına hız sınırlıdır. Ziyaretçi oturum açmaz; kiosk giriş kaydı OLUŞTURMAZ (K4).
const express = require('express');
const { requireKioskDevice, createKioskRateLimiter } = require('../middleware/kioskMiddleware');

const router = express.Router();

router.use(requireKioskDevice, createKioskRateLimiter());

// Kiosk kurulum ekranı anahtarın doğru girildiğini buradan anlar.
router.get('/ping', (req, res) => {
  res.json({ success: true, data: { device: { name: req.kiosk.name } } });
});

module.exports = router;
