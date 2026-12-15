
const express = require('express');
const { rateLimit } = require('express-rate-limit');
const { z } = require('zod');

const {
  authenticateToken,
} = require('../middleware/authMiddleware');

const visitService = require('../services/visitService');
const { INVITATION_RATE_LIMIT, INVITATION_RATE_WINDOW_MS } = require('../config/visits');

const router = express.Router();

// Davet oluşturma ve yeniden gönderme kullanıcı başına sınırlanır; ikisi aynı sayaçtadır.
// authenticateToken'dan sonra çalışır, anahtar kullanıcı kimliğidir.
const invitationLimiter = rateLimit({
  windowMs: INVITATION_RATE_WINDOW_MS,
  limit: INVITATION_RATE_LIMIT,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => `invitation:${req.user.id}`,
  handler: (req, res) => {
    const resetTime = req.rateLimit?.resetTime;
    const seconds = resetTime ? Math.max(1, Math.ceil((resetTime.getTime() - Date.now()) / 1000)) : 60;
    res.set('Retry-After', String(seconds));
    return res.status(429).json({
      success: false,
      code: 'RATE_LIMITED',
      message: 'Kısa sürede çok fazla davet gönderildi. Lütfen biraz sonra tekrar deneyin.',
    });
  },
});

const VISIT_STATUSES = [
  'PLANNED',
  'CHECKED_IN',
  'CHECKED_OUT',
  'CANCELLED',
  'EXPIRED',
];

const idSchema = z.string().uuid();

const createSchema = z
  .object({
    visitorName: z.string().trim().min(1).max(100),
    visitorEmail: z.string().trim().email().max(255),
    visitorPhone: z.string().trim().max(30).nullable().optional(),
    visitorCompany: z.string().trim().max(150).nullable().optional(),
    hostId: z.string().uuid(),
    purpose: z.string().trim().min(1).max(500),
    scheduledStart: z.string().datetime({ offset: true }),
    scheduledEnd: z.string().datetime({ offset: true }),
  })
  .strict();

const listQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    search: z.string().trim().min(1).max(100).optional(),
    status: z.enum(VISIT_STATUSES).optional(),
    from: z.string().datetime({ offset: true }).optional(),
    to: z.string().datetime({ offset: true }).optional(),
  })
  .strict();

function parseOr400(schema, value, res) {
  const result = schema.safeParse(value);

  if (!result.success) {
    res.status(400).json({
      message: 'Geçersiz istek.',
    });

    return null;
  }

  return result.data;
}

// Geçersiz ID değerlerinde de 404 döndürülür.
function parseIdOr404(req, res) {
  if (!idSchema.safeParse(req.params.id).success) {
    res.status(404).json({
      message: 'Ziyaret bulunamadı.',
    });

    return null;
  }

  return req.params.id;
}

function actorOf(req) {
  return {
    id: req.user.id,
    ipAddress: req.ip,
  };
}

// Tüm ziyaret rotaları giriş yapmış kullanıcılara açıktır.
// Görüntüleme ve işlem yetkileri visitService içerisinde kontrol edilir.

// POST /api/visits
// Yeni ziyaret daveti oluşturur.
router.post('/', authenticateToken, invitationLimiter, async (req, res, next) => {
  try {
    const body = parseOr400(createSchema, req.body, res);

    if (!body) return;

    // SRS VIS-01:
    // Ev sahibi, giriş yapan kullanıcıdır.
    // İstemciden gelen hostId güvenilir kabul edilmez.
    const visitInput = {
      ...body,
      hostId: req.user.id,
    };

    const visit = await visitService.createVisit(
      visitInput,
      actorOf(req)
    );

    return res.status(201).json({
      message: 'Ziyaret daveti başarıyla oluşturuldu.',
      data: visit,
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/visits
// Kullanıcının yetkisine göre ziyaretleri listeler.
router.get('/', authenticateToken, async (req, res, next) => {
  try {
    const query = parseOr400(
      listQuerySchema,
      req.query,
      res
    );

    if (!query) return;

    const result = await visitService.listVisits(
      query,
      req.user
    );

    return res.status(200).json(result);
  } catch (error) {
    next(error);
  }
});

// GET /api/visits/:id
// Ziyaret detayını ve QR tarama geçmişini getirir.
router.get('/:id', authenticateToken, async (req, res, next) => {
  try {
    const id = parseIdOr404(req, res);

    if (!id) return;

    const visit = await visitService.getVisitById(
      id,
      req.user
    );

    return res.status(200).json({
      data: visit,
    });
  } catch (error) {
    next(error);
  }
});

// POST /api/visits/:id/cancel
// Planlanmış ziyareti iptal eder ve QR tokenlarını geçersiz kılar.
router.post('/:id/cancel', authenticateToken, async (req, res, next) => {
  try {
    const id = parseIdOr404(req, res);

    if (!id) return;

    const visit = await visitService.cancelVisit(
      id,
      actorOf(req),
      req.user
    );

    return res.status(200).json({
      message: 'Ziyaret başarıyla iptal edildi.',
      data: visit,
    });
  } catch (error) {
    next(error);
  }
});

// POST /api/visits/:id/resend
// Daveti tekrar gönderir ve eski QR tokenlarını geçersiz kılar.
router.post('/:id/resend', authenticateToken, invitationLimiter, async (req, res, next) => {
  try {
    const id = parseIdOr404(req, res);

    if (!id) return;

    const result = await visitService.resendInvitation(
      id,
      actorOf(req),
      req.user
    );

    return res.status(200).json({
      message: 'Ziyaret daveti yeniden gönderim için kuyruğa alındı.',
      data: result,
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
