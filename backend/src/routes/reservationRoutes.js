// Rezervasyonlar (Hafta 5, RES-02, RES-03, RES-04, RES-05)
const express = require('express');
const { z } = require('zod');
const { authenticateToken, authorizeRoles } = require('../middleware/authMiddleware');
const reservationService = require('../services/reservationService');

const router = express.Router();
router.use(authenticateToken);

const viewer = (req) => ({ id: req.user.id, roles: req.user.roles, ipAddress: req.ip });

function parse(schema, value, res) {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      code: 'VALIDATION_ERROR',
      message: parsed.error.issues[0]?.message ?? 'Geçersiz istek.',
      errors: parsed.error.flatten().fieldErrors,
    });
    return null;
  }
  return parsed.data;
}

const handle = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (error) {
    next(error);
  }
};

const validId = (req, res) => {
  if (z.string().uuid().safeParse(req.params.id).success) return true;
  res.status(404).json({ success: false, code: 'RESERVATION_NOT_FOUND', message: 'Rezervasyon bulunamadı.' });
  return false;
};

const DATETIME = z.string().datetime({ offset: true, message: 'Zaman ISO 8601 biçiminde olmalı.' });
const DATE = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Tarih YYYY-AA-GG biçiminde olmalı.')
  .refine((value) => !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value, 'Geçersiz tarih.');

const createSchema = z.object({
  resourceId: z.string().uuid('Oda ya da masa seçin.'),
  startAt: DATETIME,
  endAt: DATETIME,
  title: z.string().trim().max(150).optional().transform((value) => value || undefined),
});

// POST /api/reservations
router.post(
  '/',
  handle(async (req, res) => {
    const body = parse(createSchema, req.body, res);
    if (!body) return;
    res.status(201).json({ success: true, data: await reservationService.create(req.user, body) });
  })
);

const calendarSchema = z.object({
  date: DATE,
  type: z.enum(['ROOM', 'DESK']).optional(),
});

// GET /api/reservations/calendar?date=YYYY-MM-DD&type=ROOM — gün görünümü
router.get(
  '/calendar',
  handle(async (req, res) => {
    const query = parse(calendarSchema, req.query, res);
    if (!query) return;
    res.json({ success: true, data: await reservationService.calendar(viewer(req), query) });
  })
);

const mineSchema = z.object({ scope: z.enum(['upcoming', 'past']).optional() });

// GET /api/reservations/me?scope=upcoming|past
router.get(
  '/me',
  handle(async (req, res) => {
    const query = parse(mineSchema, req.query, res);
    if (!query) return;
    res.json({ success: true, data: await reservationService.listMine(req.user.id, query) });
  })
);

const listSchema = z.object({
  resourceId: z.string().uuid().optional(),
  userId: z.string().uuid().optional(),
  status: z.enum(['ACTIVE', 'CANCELLED', 'AUTO_CANCELLED']).optional(),
  from: DATETIME.optional(),
  to: DATETIME.optional(),
});

// GET /api/reservations (ADMIN)
router.get(
  '/',
  authorizeRoles('ADMIN'),
  handle(async (req, res) => {
    const query = parse(listSchema, req.query, res);
    if (!query) return;
    res.json({ success: true, data: await reservationService.listAll(query) });
  })
);

const cancelSchema = z.object({
  reason: z.string().trim().max(300).optional().transform((value) => value || undefined),
});

// POST /api/reservations/:id/cancel — sahibi ya da ADMIN
router.post(
  '/:id/cancel',
  handle(async (req, res) => {
    if (!validId(req, res)) return;
    const body = parse(cancelSchema, req.body ?? {}, res);
    if (!body) return;
    res.json({ success: true, data: await reservationService.cancel(viewer(req), req.params.id, body) });
  })
);

// POST /api/reservations/:id/check-in — kullanım onayı (sahibi)
router.post(
  '/:id/check-in',
  handle(async (req, res) => {
    if (!validId(req, res)) return;
    res.json({ success: true, data: await reservationService.checkIn(req.user, req.params.id) });
  })
);

// GET /api/reservations/:id/ics — takvim dosyası (RES-05)
router.get(
  '/:id/ics',
  handle(async (req, res) => {
    if (!validId(req, res)) return;
    const body = await reservationService.ics(viewer(req), req.params.id);
    res
      .type('text/calendar; charset=utf-8')
      .set('Content-Disposition', `attachment; filename="rezervasyon-${req.params.id.slice(0, 8)}.ics"`)
      .send(body);
  })
);

module.exports = router;
