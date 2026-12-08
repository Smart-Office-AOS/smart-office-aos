// Çalışan devamı (Hafta 4, ATT-01…06)
const express = require('express');
const QRCode = require('qrcode');
const { z } = require('zod');
const { authenticateToken, authorizeRoles } = require('../middleware/authMiddleware');
const { requireKioskDevice, createKioskRateLimiter } = require('../middleware/kioskMiddleware');
const attendanceService = require('../services/attendanceService');
const attendanceQrService = require('../services/attendanceQrService');

const router = express.Router();

const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Tarih YYYY-AA-GG biçiminde olmalı.');
const decisionSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED']),
  note: z.string().trim().max(500).optional().transform((value) => value || undefined),
});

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

const viewer = (req) => ({ id: req.user.id, roles: req.user.roles, ipAddress: req.ip });

// GET /api/attendance/display-qr — giriş ekranındaki kiosk, yenilenen QR'ı buradan alır (K9)
router.get(
  '/display-qr',
  requireKioskDevice,
  createKioskRateLimiter(),
  handle(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const issued = attendanceQrService.issue(req.kiosk.id);
    // Ekran QR'ı çizmek için ayrı kütüphane gerektirmesin diye SVG de gönderilir
    const svg = await QRCode.toString(issued.qr, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });
    res.json({ success: true, data: { ...issued, svg } });
  })
);

router.use(authenticateToken);

const scanSchema = z.object({
  qr: z.string().trim().min(1).max(300),
  location: z
    .object({
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
      accuracy: z.number().min(0).max(100000),
    })
    .nullish()
    .transform((value) => value ?? null),
});

// POST /api/attendance/scan — giriş ya da çıkış (açık kayıt varsa çıkış)
router.post(
  '/scan',
  handle(async (req, res) => {
    const body = parse(scanSchema, req.body, res);
    if (!body) return;
    const result = await attendanceService.scan({ user: req.user, ...body });
    res.status(result.action === 'CHECK_IN' ? 201 : 200).json({ success: true, data: result });
  })
);

const rangeSchema = z.object({ from: DATE.optional(), to: DATE.optional() });

// GET /api/attendance/me?from&to — kendi kayıtları (ATT-04)
router.get(
  '/me',
  handle(async (req, res) => {
    const query = parse(rangeSchema, req.query, res);
    if (!query) return;
    res.json({ success: true, ...(await attendanceService.listMine(req.user.id, query)) });
  })
);

const listSchema = rangeSchema.extend({
  userId: z.string().uuid().optional(),
  lateOnly: z.enum(['true', 'false']).optional().transform((value) => value === 'true'),
});

// GET /api/attendance — yönetici kendi departmanı, ADMIN tümü; lateOnly=true geç kalma raporu (ATT-03)
router.get(
  '/',
  authorizeRoles('DEPT_MANAGER', 'ADMIN'),
  handle(async (req, res) => {
    const query = parse(listSchema, req.query, res);
    if (!query) return;
    res.json({ success: true, ...(await attendanceService.listForViewer(viewer(req), query)) });
  })
);

// GET /api/attendance/reviews — konumu doğrulanamayan kayıtlar (ATT-06)
router.get(
  '/reviews',
  authorizeRoles('RECEPTION', 'ADMIN'),
  handle(async (req, res) => {
    res.json({ success: true, data: await attendanceService.listPendingReviews() });
  })
);

const correctionSchema = z.object({
  checkInAt: z.coerce.date(),
  checkOutAt: z.coerce.date().nullish().transform((value) => value ?? null),
  reason: z.string().trim().min(10, 'Gerekçe en az 10 karakter olmalı.').max(500),
});

// GET /api/attendance/corrections/me
router.get(
  '/corrections/me',
  handle(async (req, res) => {
    res.json({ success: true, data: await attendanceService.listMyCorrections(req.user.id) });
  })
);

const correctionListSchema = z.object({ status: z.enum(['PENDING', 'APPROVED', 'REJECTED']).optional() });

// GET /api/attendance/corrections?status=PENDING — yönetici / ADMIN
router.get(
  '/corrections',
  authorizeRoles('DEPT_MANAGER', 'ADMIN'),
  handle(async (req, res) => {
    const query = parse(correctionListSchema, req.query, res);
    if (!query) return;
    res.json({ success: true, data: await attendanceService.listCorrections(viewer(req), query) });
  })
);

const uuidParam = (res, id, code, message) => {
  if (z.string().uuid().safeParse(id).success) return true;
  res.status(404).json({ success: false, code, message });
  return false;
};

// POST /api/attendance/corrections/:id/decision
router.post(
  '/corrections/:id/decision',
  authorizeRoles('DEPT_MANAGER', 'ADMIN'),
  handle(async (req, res) => {
    if (!uuidParam(res, req.params.id, 'CORRECTION_NOT_FOUND', 'Düzeltme talebi bulunamadı.')) return;
    const body = parse(decisionSchema, req.body, res);
    if (!body) return;
    const correction = await attendanceService.decideCorrection(viewer(req), req.params.id, body);
    res.json({ success: true, data: correction });
  })
);

// POST /api/attendance/:id/review — resepsiyon onayı / reddi
router.post(
  '/:id/review',
  authorizeRoles('RECEPTION', 'ADMIN'),
  handle(async (req, res) => {
    if (!uuidParam(res, req.params.id, 'REVIEW_NOT_FOUND', 'İnceleme bekleyen kayıt bulunamadı.')) return;
    const body = parse(decisionSchema, req.body, res);
    if (!body) return;
    res.json({ success: true, data: await attendanceService.review(viewer(req), req.params.id, body) });
  })
);

// POST /api/attendance/:id/corrections — kendi kaydı için düzeltme talebi (ATT-05)
router.post(
  '/:id/corrections',
  handle(async (req, res) => {
    if (!uuidParam(res, req.params.id, 'ATTENDANCE_NOT_FOUND', 'Devam kaydı bulunamadı.')) return;
    const body = parse(correctionSchema, req.body, res);
    if (!body) return;
    const correction = await attendanceService.requestCorrection(req.user, req.params.id, body);
    res.status(201).json({ success: true, data: correction });
  })
);

module.exports = router;
