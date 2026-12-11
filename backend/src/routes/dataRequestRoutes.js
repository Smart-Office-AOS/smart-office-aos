// KVKK veri talepleri (Hafta 7, PRV-04, K24).
// Her giriş yapmış kullanıcı kendisi için talep açar; ziyaretçi adına RECEPTION ve ADMIN açar.
// Liste ve karar yalnızca ADMIN.
const express = require('express');
const { z } = require('zod');
const { authenticateToken, authorizeRoles } = require('../middleware/authMiddleware');
const dataRequestService = require('../services/dataRequestService');

const router = express.Router();
router.use(authenticateToken);

const adminOnly = authorizeRoles('ADMIN');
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

function validId(req, res) {
  if (z.string().uuid().safeParse(req.params.id).success) return true;
  res.status(404).json({ success: false, code: 'DATA_REQUEST_NOT_FOUND', message: 'Talep bulunamadı.' });
  return false;
}

const typeSchema = z.enum(dataRequestService.TYPES, { message: 'Talep türü ACCESS, RECTIFICATION ya da ERASURE olmalı.' });

const createSchema = z
  .object({
    type: typeSchema,
    description: z
      .string()
      .trim()
      .min(10, 'Açıklama en az 10 karakter olmalı.')
      .max(1000, 'Açıklama en fazla 1000 karakter olabilir.'),
    subjectType: z.enum(['EMPLOYEE', 'VISITOR']).default('EMPLOYEE'),
    visitorId: z.string().uuid('Ziyaretçi kimliği geçersiz.').optional(),
  })
  .refine((value) => value.subjectType !== 'VISITOR' || value.visitorId, {
    message: 'Ziyaretçi talebinde ziyaretçi seçilmeli.',
    path: ['visitorId'],
  });

const listSchema = z.object({
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED']).optional(),
  type: typeSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const decideSchema = z.object({
  decision: z.enum(dataRequestService.DECISIONS, { message: 'Karar APPROVED ya da REJECTED olmalı.' }),
  note: z
    .string()
    .trim()
    .max(1000, 'Not en fazla 1000 karakter olabilir.')
    .optional()
    .transform((value) => value || undefined),
});

// POST /api/data-requests — talep aç
router.post(
  '/',
  handle(async (req, res) => {
    const body = parse(createSchema, req.body, res);
    if (!body) return;
    res.status(201).json({ success: true, data: await dataRequestService.create(actor(req), body) });
  })
);

// GET /api/data-requests/me — kendi talepleri (ve açtığı ziyaretçi talepleri)
router.get(
  '/me',
  handle(async (req, res) => {
    res.json({ success: true, data: await dataRequestService.listMine(actor(req)) });
  })
);

// GET /api/data-requests/visitors?search= — ziyaretçi adına talep için kişi arama (RECEPTION, ADMIN)
router.get(
  '/visitors',
  authorizeRoles('ADMIN', 'RECEPTION'),
  handle(async (req, res) => {
    const query = parse(z.object({ search: z.string().trim().min(2, 'En az 2 karakter yazın.').max(100) }), req.query, res);
    if (!query) return;
    res.set('Cache-Control', 'no-store');
    res.json({ success: true, data: await dataRequestService.searchVisitors(query.search) });
  })
);

// GET /api/data-requests — tüm talepler (ADMIN)
router.get(
  '/',
  adminOnly,
  handle(async (req, res) => {
    const query = parse(listSchema, req.query, res);
    if (!query) return;
    const result = await dataRequestService.list(query);
    res.json({ success: true, ...result });
  })
);

// GET /api/data-requests/:id/export — onaylanmış erişim talebinin JSON dökümü
router.get(
  '/:id/export',
  handle(async (req, res) => {
    if (!validId(req, res)) return;
    const exported = await dataRequestService.exportFor(actor(req), req.params.id);
    res.set({
      'Cache-Control': 'no-store',
      'Content-Disposition': `attachment; filename="kvkk-veri-dokumu-${exported.generatedAt.slice(0, 10)}.json"`,
    });
    res.json(exported);
  })
);

// GET /api/data-requests/:id
router.get(
  '/:id',
  handle(async (req, res) => {
    if (!validId(req, res)) return;
    res.json({ success: true, data: await dataRequestService.getById(actor(req), req.params.id) });
  })
);

// POST /api/data-requests/:id/decide — onay ya da ret (ADMIN)
router.post(
  '/:id/decide',
  adminOnly,
  handle(async (req, res) => {
    if (!validId(req, res)) return;
    const body = parse(decideSchema, req.body, res);
    if (!body) return;
    res.set('Cache-Control', 'no-store');
    res.json({ success: true, data: await dataRequestService.decide(actor(req), req.params.id, body) });
  })
);

module.exports = router;
