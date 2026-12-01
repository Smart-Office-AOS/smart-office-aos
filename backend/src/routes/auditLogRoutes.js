const express = require('express');
const { z } = require('zod');

const {
  authenticateToken,
  authorizeRoles,
} = require('../middleware/authMiddleware');
const auditService = require('../services/auditService');

const router = express.Router();

const listQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    actorId: z.string().uuid().optional(),
    action: z.enum(Object.values(auditService.AUDIT_ACTIONS)).optional(),
    entityType: z.enum(Object.values(auditService.ENTITY_TYPES)).optional(),
    entityId: z.string().trim().min(1).max(100).optional(),
    from: z.coerce.date().optional(),
    to: z.coerce.date().optional(),
  })
  .strict()
  .refine((query) => !query.from || !query.to || query.from <= query.to);

// Denetim kayıtları yalnızca ADMIN tarafından okunabilir (AUD-02).
router.get('/', authenticateToken, authorizeRoles('ADMIN'), async (req, res, next) => {
  try {
    const result = listQuerySchema.safeParse(req.query);

    if (!result.success) {
      return res.status(400).json({ message: 'Geçersiz istek.' });
    }

    return res.json(await auditService.listAuditLogs(result.data));
  } catch (error) {
    next(error);
  }
});

module.exports = router;
