// Dashboard ve raporlar (Hafta 6, RPT-01…07). Rol kapsamı serviste (K16) uygulanır:
// rolü olmayan bölüm 403, kapsam dışı departman 404.
const express = require('express');
const { z } = require('zod');
const { rateLimit } = require('express-rate-limit');
const { authenticateToken, authorizeRoles } = require('../middleware/authMiddleware');
const reportService = require('../services/reportService');
const reportExportService = require('../services/reportExportService');
const { REPORT_EXPORT_RATE_LIMIT_PER_MINUTE } = require('../config/reports');

const router = express.Router();
router.use(authenticateToken);
// Rapor rolü olmayan (yalnızca EMPLOYEE) istek, sorgu doğrulamasından önce 403 alır (#150).
// Hangi rolün hangi bölümü gördüğü serviste kalır.
router.use(authorizeRoles('ADMIN', 'RECEPTION', 'DEPT_MANAGER'));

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

const DATE = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Tarih YYYY-AA-GG biçiminde olmalı.')
  .refine(
    (value) =>
      !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
      new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value,
    'Geçersiz tarih.'
  );

const filterSchema = z.object({
  from: DATE.optional(),
  to: DATE.optional(),
  departmentId: z.string().uuid('Geçersiz departman.').optional(),
});

const rowsSchema = filterSchema.extend({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

const exportSchema = filterSchema.extend({
  format: z.enum(['xlsx', 'pdf'], { message: 'Biçim xlsx ya da pdf olmalı.' }),
});

const typeSchema = z.enum(reportService.REPORT_TYPES);

function validType(req, res) {
  if (typeSchema.safeParse(req.params.type).success) return true;
  res.status(404).json({ success: false, code: 'REPORT_NOT_FOUND', message: 'Rapor bulunamadı.' });
  return false;
}

// GET /api/reports/occupancy — anlık doluluk (RPT-01)
router.get(
  '/occupancy',
  handle(async (req, res) => {
    const query = parse(filterSchema.pick({ departmentId: true }), req.query, res);
    if (!query) return;
    res.set('Cache-Control', 'no-store');
    res.json({ success: true, data: await reportService.occupancy(viewer(req), query) });
  })
);

// GET /api/reports/summary?from&to&departmentId — KPI'lar ve günlük seri (RPT-02, RPT-04)
router.get(
  '/summary',
  handle(async (req, res) => {
    const query = parse(filterSchema, req.query, res);
    if (!query) return;
    res.set('Cache-Control', 'no-store');
    res.json({ success: true, data: await reportService.summary(viewer(req), query) });
  })
);

// Dışa aktarma koruması (güvenlik taraması F7): 5000 satırlık PDF/XLSX tek iş parçacığında
// üretilir; aynı kullanıcı döngüyle ya da paralel çağırırsa diğer isteklerin önü tıkanır.
// Kullanıcı başına dakikalık sınır ve aynı anda tek dışa aktarma uygulanır.
function rateLimited(res, message) {
  return res.status(429).json({ success: false, code: 'RATE_LIMITED', message });
}

const exportLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: REPORT_EXPORT_RATE_LIMIT_PER_MINUTE,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => `report-export:${req.user.id}`,
  handler: (req, res) => {
    res.set('Retry-After', '60');
    return rateLimited(res, 'Çok fazla dışa aktarma isteği yapıldı. Lütfen bir dakika sonra tekrar deneyin.');
  },
});

const exportsInFlight = new Set();

function oneExportAtATime(req, res, next) {
  const key = req.user.id;
  if (exportsInFlight.has(key)) {
    res.set('Retry-After', '5');
    return rateLimited(res, 'Önceki dışa aktarma henüz bitmedi. Dosya indikten sonra tekrar deneyin.');
  }
  exportsInFlight.add(key);
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    exportsInFlight.delete(key);
  };
  res.on('finish', release);
  res.on('close', release);
  return next();
}

// GET /api/reports/:type/export?format=xlsx|pdf — dosya (RPT-05)
router.get(
  '/:type/export',
  exportLimiter,
  oneExportAtATime,
  handle(async (req, res) => {
    if (!validType(req, res)) return;
    const query = parse(exportSchema, req.query, res);
    if (!query) return;
    const { format, ...filters } = query;
    const file = await reportExportService.exportReport(viewer(req), req.params.type, format, filters);
    res.set({
      'Content-Type': file.contentType,
      'Content-Disposition': `attachment; filename="${file.fileName}"`,
      'Cache-Control': 'no-store',
    });
    res.send(file.buffer);
  })
);

// GET /api/reports/:type?from&to&departmentId&page&limit — satırlar
router.get(
  '/:type',
  handle(async (req, res) => {
    if (!validType(req, res)) return;
    const query = parse(rowsSchema, req.query, res);
    if (!query) return;
    res.set('Cache-Control', 'no-store');
    const result = await reportService.rows(viewer(req), req.params.type, query);
    res.json({ success: true, ...result });
  })
);

module.exports = router;
