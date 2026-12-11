// Kargo (Hafta 5, PRC-01…05)
const express = require('express');
const { z } = require('zod');
const { authenticateToken, authorizeRoles } = require('../middleware/authMiddleware');
const parcelService = require('../services/parcelService');

const router = express.Router();
router.use(authenticateToken);

const receptionOnly = authorizeRoles('RECEPTION', 'ADMIN');
const actor = (req) => ({ id: req.user.id, roles: req.user.roles, ipAddress: req.ip });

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
  res.status(404).json({ success: false, code: 'PARCEL_NOT_FOUND', message: 'Kargo bulunamadı.' });
  return false;
};

const optionalText = (max) =>
  z.string().trim().max(max).optional().transform((value) => value || undefined);
const DATETIME = z.string().datetime({ offset: true, message: 'Zaman ISO 8601 biçiminde olmalı.' });

const createSchema = z.object({
  recipientId: z.string().uuid('Alıcıyı seçin.'),
  arrivedAt: DATETIME.optional(),
  carrier: optionalText(100),
  trackingNumber: optionalText(100),
  description: optionalText(500),
});

// POST /api/parcels — resepsiyon gelen kargoyu kaydeder
router.post(
  '/',
  receptionOnly,
  handle(async (req, res) => {
    const body = parse(createSchema, req.body, res);
    if (!body) return;
    res.status(201).json({ success: true, data: await parcelService.register(actor(req), body) });
  })
);

// GET /api/parcels/me — çalışanın kendi kargoları
router.get(
  '/me',
  handle(async (req, res) => {
    res.json({ success: true, data: await parcelService.listMine(req.user.id) });
  })
);

const listSchema = z.object({
  status: z.enum(['WAITING', 'DELIVERED', 'RETURNED', 'CANCELLED']).optional(),
  recipientId: z.string().uuid().optional(),
  from: DATETIME.optional(),
  to: DATETIME.optional(),
  search: optionalText(100),
});

// GET /api/parcels — resepsiyon listesi
router.get(
  '/',
  receptionOnly,
  handle(async (req, res) => {
    const query = parse(listSchema, req.query, res);
    if (!query) return;
    res.json({ success: true, data: await parcelService.list(query) });
  })
);

const deliverSchema = z.object({
  deliveredToName: z.string().trim().min(2, 'Teslim alan kişinin adını yazın.').max(150),
  deliveredAt: DATETIME.optional(),
});

// POST /api/parcels/:id/deliver
router.post(
  '/:id/deliver',
  receptionOnly,
  handle(async (req, res) => {
    if (!validId(req, res)) return;
    const body = parse(deliverSchema, req.body, res);
    if (!body) return;
    res.json({ success: true, data: await parcelService.deliver(actor(req), req.params.id, body) });
  })
);

const noteSchema = z.object({ note: optionalText(500) });

// POST /api/parcels/:id/return — göndericiye iade
router.post(
  '/:id/return',
  receptionOnly,
  handle(async (req, res) => {
    if (!validId(req, res)) return;
    const body = parse(noteSchema, req.body ?? {}, res);
    if (!body) return;
    res.json({ success: true, data: await parcelService.returnParcel(actor(req), req.params.id, body) });
  })
);

// POST /api/parcels/:id/cancel — hatalı kayıt
router.post(
  '/:id/cancel',
  receptionOnly,
  handle(async (req, res) => {
    if (!validId(req, res)) return;
    const body = parse(noteSchema, req.body ?? {}, res);
    if (!body) return;
    res.json({ success: true, data: await parcelService.cancel(actor(req), req.params.id, body) });
  })
);

module.exports = router;
