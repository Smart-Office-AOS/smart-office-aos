// İzin talepleri (Hafta 4, LEA-01…03)
const express = require('express');
const { z } = require('zod');
const { authenticateToken, authorizeRoles } = require('../middleware/authMiddleware');
const leaveService = require('../services/leaveService');

const router = express.Router();
router.use(authenticateToken);

const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Tarih YYYY-AA-GG biçiminde olmalı.');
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
  res.status(404).json({ success: false, code: 'LEAVE_NOT_FOUND', message: 'İzin talebi bulunamadı.' });
  return false;
};

const createSchema = z.object({
  type: z.enum(['ANNUAL', 'SICK', 'EXCUSE', 'UNPAID', 'OTHER'], { message: 'İzin türünü seçin.' }),
  startDate: DATE,
  endDate: DATE,
  description: z.string().trim().max(500).optional().transform((value) => value || undefined),
});

// POST /api/leave-requests
router.post(
  '/',
  handle(async (req, res) => {
    const body = parse(createSchema, req.body, res);
    if (!body) return;
    res.status(201).json({ success: true, data: await leaveService.create(req.user, body) });
  })
);

// GET /api/leave-requests/me
router.get(
  '/me',
  handle(async (req, res) => {
    res.json({ success: true, data: await leaveService.listMine(req.user.id) });
  })
);

const listSchema = z.object({
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED']).optional(),
  from: DATE.optional(),
  to: DATE.optional(),
});

// GET /api/leave-requests — yönetici kendi departmanı, ADMIN tümü
router.get(
  '/',
  authorizeRoles('DEPT_MANAGER', 'ADMIN'),
  handle(async (req, res) => {
    const query = parse(listSchema, req.query, res);
    if (!query) return;
    res.json({ success: true, data: await leaveService.listForViewer(viewer(req), query) });
  })
);

const decisionSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED']),
  note: z.string().trim().max(500).optional().transform((value) => value || undefined),
});

// POST /api/leave-requests/:id/decision
router.post(
  '/:id/decision',
  authorizeRoles('DEPT_MANAGER', 'ADMIN'),
  handle(async (req, res) => {
    if (!validId(req, res)) return;
    const body = parse(decisionSchema, req.body, res);
    if (!body) return;
    res.json({ success: true, data: await leaveService.decide(viewer(req), req.params.id, body) });
  })
);

// POST /api/leave-requests/:id/cancel
router.post(
  '/:id/cancel',
  handle(async (req, res) => {
    if (!validId(req, res)) return;
    res.json({ success: true, data: await leaveService.cancel(req.user, req.params.id) });
  })
);

module.exports = router;
