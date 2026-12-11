// Oda ve masalar (Hafta 5, RES-01)
const express = require('express');
const { z } = require('zod');
const { authenticateToken, authorizeRoles } = require('../middleware/authMiddleware');
const resourceService = require('../services/resourceService');
const reservationService = require('../services/reservationService');

const router = express.Router();
router.use(authenticateToken);

const adminOnly = authorizeRoles('ADMIN');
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
  res.status(404).json({ success: false, code: 'RESOURCE_NOT_FOUND', message: 'Oda ya da masa bulunamadı.' });
  return false;
};

const TYPES = ['ROOM', 'DESK'];
const STATUSES = ['AVAILABLE', 'MAINTENANCE', 'OUT_OF_SERVICE'];

const fields = {
  name: z.string().trim().min(2, 'Ad en az 2 karakter olmalı.').max(100),
  type: z.enum(TYPES, { message: 'Türü seçin.' }),
  capacity: z.coerce.number().int('Kapasite tam sayı olmalı.').min(1, 'Kapasite en az 1 olmalı.').max(500),
  location: z.string().trim().max(150).nullable().optional().transform((value) => value || null),
  equipment: z.array(z.string().trim().max(50)).max(20, 'En fazla 20 ekipman eklenebilir.'),
  status: z.enum(STATUSES),
};

const createSchema = z.object({
  ...fields,
  equipment: fields.equipment.optional(),
  status: fields.status.optional(),
});

const updateSchema = z
  .object(fields)
  .partial()
  .refine((value) => Object.keys(value).length > 0, { message: 'Değiştirilecek bir alan gönderin.' });

const listSchema = z.object({
  type: z.enum(TYPES).optional(),
  status: z.enum(STATUSES).optional(),
  minCapacity: z.coerce.number().int().min(1).optional(),
  equipment: z.string().trim().max(50).optional().transform((value) => value || undefined),
});

// GET /api/resources — tüm roller (rezervasyon için)
router.get(
  '/',
  handle(async (req, res) => {
    const query = parse(listSchema, req.query, res);
    if (!query) return;
    res.json({ success: true, data: await resourceService.list(query) });
  })
);

// GET /api/resources/:id
router.get(
  '/:id',
  handle(async (req, res) => {
    if (!validId(req, res)) return;
    res.json({ success: true, data: await resourceService.getById(req.params.id) });
  })
);

const availabilitySchema = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Tarih YYYY-AA-GG biçiminde olmalı.')
    .refine((value) => !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value, 'Geçersiz tarih.'),
});

// GET /api/resources/:id/availability?date=YYYY-MM-DD — tek kaynağın o günkü dolu aralıkları
router.get(
  '/:id/availability',
  handle(async (req, res) => {
    if (!validId(req, res)) return;
    const query = parse(availabilitySchema, req.query, res);
    if (!query) return;
    const viewer = { id: req.user.id, roles: req.user.roles };
    const day = await reservationService.calendar(viewer, { date: query.date, resourceId: req.params.id });
    const [resource] = day.resources;
    res.json({ success: true, data: { date: day.date, resource, slots: resource.slots } });
  })
);

// POST /api/resources (ADMIN)
router.post(
  '/',
  adminOnly,
  handle(async (req, res) => {
    const body = parse(createSchema, req.body, res);
    if (!body) return;
    const { resource } = await resourceService.create(actor(req), body);
    res.status(201).json({ success: true, data: resource });
  })
);

// PATCH /api/resources/:id (ADMIN). Bakıma alınırken ileri tarihli aktif rezervasyon sayısı döner.
router.patch(
  '/:id',
  adminOnly,
  handle(async (req, res) => {
    if (!validId(req, res)) return;
    const body = parse(updateSchema, req.body, res);
    if (!body) return;
    const { resource, upcomingReservations } = await resourceService.update(actor(req), req.params.id, body);
    res.json({ success: true, data: resource, meta: { upcomingReservations } });
  })
);

module.exports = router;
