// Acil durum ve tahliye takibi (Hafta 7, EMG-01…05, K20).
// Başlatma, sonlandırma, geçmiş ve rapor yalnızca ADMIN; liste ve işaretleme ADMIN ve RECEPTION.
const express = require('express');
const { z } = require('zod');
const { authenticateToken, authorizeRoles } = require('../middleware/authMiddleware');
const emergencyService = require('../services/emergencyService');

const router = express.Router();
router.use(authenticateToken);

const adminOnly = authorizeRoles('ADMIN');
const responders = authorizeRoles('ADMIN', 'RECEPTION');
const actor = (req) => ({ id: req.user.id, roles: req.user.roles, ipAddress: req.ip });

function parse(schema, value, res) {
  const parsed = schema.safeParse(value ?? {});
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

const uuid = z.string().uuid();
function validIds(req, res, ...names) {
  if (names.every((name) => uuid.safeParse(req.params[name]).success)) return true;
  res.status(404).json({ success: false, code: 'EMERGENCY_NOT_FOUND', message: 'Acil durum kaydı bulunamadı.' });
  return false;
}

const noteSchema = z.object({
  note: z.string().trim().max(500, 'Not en fazla 500 karakter olabilir.').optional().transform((value) => value || undefined),
});
const markSchema = z.object({
  status: z.enum(emergencyService.STATUSES, { message: 'Durum UNVERIFIED, CHECKED ya da EVACUATED olmalı.' }),
});
const listSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

// POST /api/emergencies — acil durumu başlatır, içerideki kişileri listeler
router.post(
  '/',
  adminOnly,
  handle(async (req, res) => {
    const body = parse(noteSchema, req.body, res);
    if (!body) return;
    res.status(201).json({ success: true, data: await emergencyService.start(actor(req), body) });
  })
);

// GET /api/emergencies/active — açık olay (yoksa data: null)
router.get(
  '/active',
  responders,
  handle(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({ success: true, data: await emergencyService.getActive() });
  })
);

// GET /api/emergencies — geçmiş olaylar
router.get(
  '/',
  adminOnly,
  handle(async (req, res) => {
    const query = parse(listSchema, req.query, res);
    if (!query) return;
    res.json({ success: true, ...(await emergencyService.list(query)) });
  })
);

// GET /api/emergencies/:id/report — olay raporu (PDF)
router.get(
  '/:id/report',
  adminOnly,
  handle(async (req, res) => {
    if (!validIds(req, res, 'id')) return;
    const file = await emergencyService.report(actor(req), req.params.id);
    res.set({
      'Content-Type': file.contentType,
      'Content-Disposition': `attachment; filename="${file.fileName}"`,
      'Cache-Control': 'no-store',
    });
    res.send(file.buffer);
  })
);

// GET /api/emergencies/:id — olay ve kişi listesi
router.get(
  '/:id',
  responders,
  handle(async (req, res) => {
    if (!validIds(req, res, 'id')) return;
    res.set('Cache-Control', 'no-store');
    res.json({ success: true, data: await emergencyService.getById(req.params.id) });
  })
);

// PATCH /api/emergencies/:id/people/:personId — tahliye durumu
router.patch(
  '/:id/people/:personId',
  responders,
  handle(async (req, res) => {
    if (!validIds(req, res, 'id', 'personId')) return;
    const body = parse(markSchema, req.body, res);
    if (!body) return;
    res.json({ success: true, data: await emergencyService.markPerson(actor(req), req.params.id, req.params.personId, body) });
  })
);

// POST /api/emergencies/:id/end — olayı sonlandırır
router.post(
  '/:id/end',
  adminOnly,
  handle(async (req, res) => {
    if (!validIds(req, res, 'id')) return;
    const body = parse(noteSchema, req.body, res);
    if (!body) return;
    res.json({ success: true, data: await emergencyService.end(actor(req), req.params.id, body) });
  })
);

module.exports = router;
