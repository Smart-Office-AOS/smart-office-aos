// Uygulama içi bildirimler (Hafta 4, NTF-01). Her kullanıcı yalnızca kendi bildirimlerini görür.
const express = require('express');
const { z } = require('zod');
const { authenticateToken } = require('../middleware/authMiddleware');
const notificationService = require('../services/notificationService');

const router = express.Router();
router.use(authenticateToken);

const listSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  unread: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => value === 'true'),
});

const idSchema = z.string().uuid();

function validationError(res, message) {
  return res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message });
}

// GET /api/notifications?page&limit&unread=true
router.get('/', async (req, res, next) => {
  try {
    const parsed = listSchema.safeParse(req.query);
    if (!parsed.success) return validationError(res, 'Geçersiz sorgu parametreleri.');
    const result = await notificationService.listForUser(req.user.id, parsed.data);
    return res.json({ success: true, ...result });
  } catch (error) {
    return next(error);
  }
});

// GET /api/notifications/unread-count — üst çubuktaki rozet için hafif sorgu
router.get('/unread-count', async (req, res, next) => {
  try {
    const count = await notificationService.unreadCount(req.user.id);
    return res.json({ success: true, data: { count } });
  } catch (error) {
    return next(error);
  }
});

// POST /api/notifications/read-all
router.post('/read-all', async (req, res, next) => {
  try {
    const updated = await notificationService.markAllRead(req.user.id);
    return res.json({ success: true, data: { updated } });
  } catch (error) {
    return next(error);
  }
});

// POST /api/notifications/:id/read
router.post('/:id/read', async (req, res, next) => {
  try {
    if (!idSchema.safeParse(req.params.id).success) {
      return res.status(404).json({ success: false, code: 'NOTIFICATION_NOT_FOUND', message: 'Bildirim bulunamadı.' });
    }
    const notification = await notificationService.markRead(req.user.id, req.params.id);
    return res.json({ success: true, data: notification });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
