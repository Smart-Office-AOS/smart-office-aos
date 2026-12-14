
const express = require('express');
const { z } = require('zod');

const {
  authenticateToken,
  authorizeRoles,
} = require('../middleware/authMiddleware');

const visitService = require('../services/visitService');

const router = express.Router();

const receptionAccess = [
  authenticateToken,
  authorizeRoles('RECEPTION', 'ADMIN'),
];

// QR scan validation
const scanSchema = z.object({
  qr: z.string().trim().min(1, 'QR code is required'),
  scanType: z.enum(['CHECK_IN', 'CHECK_OUT']),
});

// Manual override validation
const manualSchema = z.object({
  visitId: z.string().trim().uuid('Visit ID must be a valid UUID'),
  action: z.enum(['CHECK_IN', 'CHECK_OUT']),
  reason: z
    .string()
    .trim()
    .min(10, 'Reason must be at least 10 characters')
    .max(500, 'Reason must be at most 500 characters'),
});

// Walk-in visit validation
const walkInSchema = z.object({
  visitorName: z.string().trim().min(1, 'Visitor name is required').max(100),
  visitorEmail: z.string().trim().email().max(255).optional(),
  visitorPhone: z.string().trim().max(30).optional(),
  visitorCompany: z.string().trim().max(150).optional(),
  hostId: z.string().trim().uuid('Host ID must be a valid UUID'),
  purpose: z.string().trim().min(1, 'Purpose is required').max(500),
  immediateCheckIn: z.boolean().optional().default(false),
});

// POST /api/reception/scan
router.post('/scan', receptionAccess, async (req, res, next) => {
  try {
    const parsed = scanSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        message: 'Invalid scan request',
        errors: parsed.error.flatten(),
      });
    }

    const { qr, scanType } = parsed.data;

    const serviceArgs = {
      qr,
      scannedById: req.user.id,
      ipAddress: req.ip,
    };

    const visit =
      scanType === 'CHECK_IN'
        ? await visitService.checkIn(serviceArgs)
        : await visitService.checkOut(serviceArgs);

    return res.status(200).json({
      success: true,
      data: {
        visit,
      },
    });
  } catch (error) {
    return next(error);
  }
});

// POST /api/reception/manual
router.post('/manual', receptionAccess, async (req, res, next) => {
  try {
    const parsed = manualSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        message: 'Invalid manual override request',
        errors: parsed.error.flatten(),
      });
    }

    const { visitId, action, reason } = parsed.data;

    const visit = await visitService.manualOverride({
      visitId,
      scanType: action,
      reason,
      actor: {
        id: req.user.id,
        ipAddress: req.ip,
      },
    });

    return res.status(200).json({
      success: true,
      data: {
        visit,
      },
    });
  } catch (error) {
    return next(error);
  }
});

// POST /api/reception/walk-ins
router.post('/walk-ins', receptionAccess, async (req, res, next) => {
  try {
    const parsed = walkInSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        message: 'Invalid walk-in request',
        errors: parsed.error.flatten(),
      });
    }

    const visit = await visitService.createWalkIn(parsed.data, {
      id: req.user.id,
      ipAddress: req.ip,
    });

    return res.status(201).json({
      success: true,
      data: {
        visit,
      },
    });
  } catch (error) {
    return next(error);
  }
});

const prisma = require('../config/prisma');

// GET /api/reception/today
router.get('/today', receptionAccess, async (req, res, next) => {
  try {
    const { search, status } = req.query;

    const allowedStatuses = [
      'PLANNED',
      'CHECKED_IN',
      'CHECKED_OUT',
      'CANCELLED',
      'EXPIRED',
    ];

    if (status && !allowedStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_STATUS',
        message: 'Invalid visit status',
      });
    }

    // Türkiye yerel tarihini al
    const now = new Date();

    const turkeyDate = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Istanbul',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);

    // YYYY-MM-DD formatındaki Türkiye tarihini parçala
    const [year, month, day] = turkeyDate.split('-').map(Number);

    // Türkiye UTC+3 olduğu için yerel gün başlangıcı UTC 21:00'dır.
    const startOfDay = new Date(
      Date.UTC(year, month - 1, day) - 3 * 60 * 60 * 1000
    );

    const endOfDay = new Date(
      startOfDay.getTime() + 24 * 60 * 60 * 1000
    );

    const where = {
      scheduledStart: {
        gte: startOfDay,
        lt: endOfDay,
      },
    };

    if (status) {
      where.status = status;
    }

    if (search && search.trim()) {
      const term = search.trim();

      where.OR = [
        {
          visitor: {
            fullName: {
              contains: term,
              mode: 'insensitive',
            },
          },
        },
        {
          visitor: {
            email: {
              contains: term,
              mode: 'insensitive',
            },
          },
        },
        {
          visitor: {
            company: {
              contains: term,
              mode: 'insensitive',
            },
          },
        },
        {
          host: {
            firstName: {
              contains: term,
              mode: 'insensitive',
            },
          },
        },
        {
          host: {
            lastName: {
              contains: term,
              mode: 'insensitive',
            },
          },
        },
      ];
    }

    const visits = await prisma.visit.findMany({
      where,
      include: {
        visitor: true,
        host: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
      },
      orderBy: {
        scheduledStart: 'asc',
      },
    });

    return res.status(200).json({
      success: true,
      data: {
        visits,
      },
    });
  } catch (error) {
    return next(error);
  }
});

// GET /api/reception/hosts?search=
// Davetsiz kayıtta ev sahibi seçimi için aktif çalışanları arar.
// GET /users yalnızca ADMIN'e açık olduğundan resepsiyon için dar kapsamlı liste:
// yalnızca id, ad, soyad ve departman adı döner (e-posta/telefon yok), en fazla 20 kayıt.
const hostSearchSchema = z.object({
  search: z.string().trim().max(100).optional(),
});

router.get('/hosts', receptionAccess, async (req, res, next) => {
  try {
    const parsed = hostSearchSchema.safeParse(req.query);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        message: 'Invalid host search request',
      });
    }

    const term = parsed.data.search;
    const where = { status: 'ACTIVE' };

    if (term) {
      where.OR = ['firstName', 'lastName'].map((field) => ({
        [field]: { contains: term, mode: 'insensitive' },
      }));
    }

    const hosts = await prisma.user.findMany({
      where,
      select: {
        id: true,
        firstName: true,
        lastName: true,
        department: { select: { name: true } },
      },
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
      take: 20,
    });

    return res.status(200).json({
      success: true,
      data: {
        hosts: hosts.map((host) => ({
          id: host.id,
          firstName: host.firstName,
          lastName: host.lastName,
          departmentName: host.department?.name ?? null,
        })),
      },
    });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
