// Kiosk API'si (Hafta 4). Tüm uç noktalar cihaz anahtarı ister (X-Kiosk-Key) ve
// cihaz başına hız sınırlıdır. Ziyaretçi oturum açmaz; kiosk giriş kaydı OLUŞTURMAZ (K4).
const express = require('express');
const { z } = require('zod');
const { requireKioskDevice, createKioskRateLimiter } = require('../middleware/kioskMiddleware');
const kioskService = require('../services/kioskService');

const router = express.Router();

router.use(requireKioskDevice, createKioskRateLimiter());

function validationError(res, parsed, message = 'Lütfen bilgileri kontrol edin.') {
  return res.status(400).json({
    success: false,
    code: 'VALIDATION_ERROR',
    message,
    errors: parsed.error.flatten().fieldErrors,
  });
}

// Kiosk kurulum ekranı anahtarın doğru girildiğini buradan anlar.
router.get('/ping', (req, res) => {
  res.json({ success: true, data: { device: { name: req.kiosk.name } } });
});

// GET /api/kiosk/notices — güncel KVKK ve İSG metinleri
router.get('/notices', async (req, res, next) => {
  try {
    const notices = await kioskService.currentNotices();
    return res.json({ success: true, data: notices });
  } catch (error) {
    return next(error);
  }
});

// GET /api/kiosk/hosts?search= — yalnızca ad ve departman (KSK-04)
router.get('/hosts', async (req, res, next) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.slice(0, 60) : '';
    const hosts = await kioskService.searchHosts(search);
    return res.json({ success: true, data: hosts });
  } catch (error) {
    return next(error);
  }
});

const optionalText = (max) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => value || undefined);

const walkInSchema = z.object({
  visitorName: z.string().trim().min(3, 'Ad soyad en az 3 karakter olmalı.').max(100),
  visitorCompany: optionalText(100),
  visitorPhone: z
    .string()
    .trim()
    .regex(/^[0-9 +()-]{7,20}$/, 'Telefon numarası geçersiz.')
    .optional()
    .or(z.literal('').transform(() => undefined)),
  hostId: z.string().uuid('Ev sahibi seçin.'),
  purpose: z.string().trim().min(2, 'Ziyaret amacını yazın.').max(200),
  consents: z.object({
    kvkkVersionId: z.string().uuid(),
    isgVersionId: z.string().uuid(),
  }),
});

// POST /api/kiosk/walk-ins — davetsiz kayıt + onaylar
router.post('/walk-ins', async (req, res, next) => {
  try {
    const parsed = walkInSchema.safeParse(req.body);
    if (!parsed.success) {
      const missingConsent = parsed.error.issues.some((issue) => issue.path[0] === 'consents');
      if (missingConsent) {
        return res.status(400).json({
          success: false,
          code: 'CONSENT_REQUIRED',
          message: 'Devam etmek için KVKK ve İSG bilgilendirmelerini onaylayın.',
        });
      }
      return validationError(res, parsed);
    }

    const result = await kioskService.createWalkIn(parsed.data, req.kiosk);
    return res.status(201).json({ success: true, data: result });
  } catch (error) {
    return next(error);
  }
});

const lookupSchema = z.object({ qr: z.string().trim().min(1).max(300) });

// POST /api/kiosk/invitations/lookup — QR tüketilmez (KSK-03)
router.post('/invitations/lookup', async (req, res, next) => {
  try {
    const parsed = lookupSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(404).json({
        success: false,
        code: 'INVITATION_NOT_FOUND',
        message: 'Davet bulunamadı. Lütfen resepsiyona başvurun.',
      });
    }
    const invitation = await kioskService.lookupInvitation(parsed.data.qr);
    return res.json({ success: true, data: invitation });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
