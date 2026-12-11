const prisma = require('../config/prisma');

// Denetim kaydı eylemleri. Yeni bir eylem önce buraya eklenir; listede olmayan
// eylem adı programlama hatasıdır ve kayıt yazılmadan hata fırlatılır.
const AUDIT_ACTIONS = Object.freeze({
  USER_CREATED: 'USER_CREATED',
  USER_UPDATED: 'USER_UPDATED',
  USER_STATUS_CHANGED: 'USER_STATUS_CHANGED',
  USER_ROLES_CHANGED: 'USER_ROLES_CHANGED',
  DEPARTMENT_CREATED: 'DEPARTMENT_CREATED',
  DEPARTMENT_UPDATED: 'DEPARTMENT_UPDATED',
  DEPARTMENT_MANAGER_CHANGED: 'DEPARTMENT_MANAGER_CHANGED',
  VISIT_CREATED: 'VISIT_CREATED',
  VISIT_CANCELLED: 'VISIT_CANCELLED',
  VISIT_RESENT: 'VISIT_RESENT',
  CHECK_IN: 'CHECK_IN',
  CHECK_OUT: 'CHECK_OUT',
  MANUAL_OVERRIDE: 'MANUAL_OVERRIDE',
  WALK_IN_CREATED: 'WALK_IN_CREATED',
  KIOSK_WALK_IN_CREATED: 'KIOSK_WALK_IN_CREATED',
  ATTENDANCE_REVIEWED: 'ATTENDANCE_REVIEWED',
  ATTENDANCE_CORRECTION_DECIDED: 'ATTENDANCE_CORRECTION_DECIDED',
  LEAVE_DECIDED: 'LEAVE_DECIDED',
  PARCEL_REGISTERED: 'PARCEL_REGISTERED',
  PARCEL_DELIVERED: 'PARCEL_DELIVERED',
  PARCEL_RETURNED: 'PARCEL_RETURNED',
  PARCEL_CANCELLED: 'PARCEL_CANCELLED',
  RESOURCE_CREATED: 'RESOURCE_CREATED',
  RESOURCE_UPDATED: 'RESOURCE_UPDATED',
  RESERVATION_CANCELLED: 'RESERVATION_CANCELLED',
  RESERVATION_AUTO_CANCELLED: 'RESERVATION_AUTO_CANCELLED',
  REPORT_EXPORTED: 'REPORT_EXPORTED',
  // Hafta 7
  EMERGENCY_STARTED: 'EMERGENCY_STARTED',
  EMERGENCY_PERSON_MARKED: 'EMERGENCY_PERSON_MARKED',
  EMERGENCY_ENDED: 'EMERGENCY_ENDED',
  PASSWORD_RESET: 'PASSWORD_RESET',
  EMAIL_VERIFIED: 'EMAIL_VERIFIED',
  VERIFICATION_SENT: 'VERIFICATION_SENT',
  DATA_REQUEST_CREATED: 'DATA_REQUEST_CREATED',
  DATA_REQUEST_DECIDED: 'DATA_REQUEST_DECIDED',
  RETENTION_APPLIED: 'RETENTION_APPLIED',
});

const ENTITY_TYPES = Object.freeze({
  USER: 'USER',
  DEPARTMENT: 'DEPARTMENT',
  VISIT: 'VISIT',
  VISITOR: 'VISITOR',
  QR_TOKEN: 'QR_TOKEN',
  ATTENDANCE: 'ATTENDANCE',
  ATTENDANCE_CORRECTION: 'ATTENDANCE_CORRECTION',
  LEAVE_REQUEST: 'LEAVE_REQUEST',
  PARCEL: 'PARCEL',
  RESOURCE: 'RESOURCE',
  RESERVATION: 'RESERVATION',
  REPORT: 'REPORT',
  EMERGENCY: 'EMERGENCY',
  DATA_REQUEST: 'DATA_REQUEST',
  RETENTION: 'RETENTION',
});

const ACTION_NAMES = new Set(Object.values(AUDIT_ACTIONS));
const ENTITY_TYPE_NAMES = new Set(Object.values(ENTITY_TYPES));

// Parola, gizli anahtar, token ve QR değeri denetim kaydına hiçbir biçimde yazılmaz.
// Anahtar adları büyük/küçük harf, "_" ve "-" farkı gözetmeden karşılaştırılır.
const SENSITIVE_KEYS = new Set([
  'password',
  'passwordhash',
  'secret',
  'token',
  'tokenhash',
  'accesstoken',
  'refreshtoken',
  'qr',
  'qrvalue',
  'qrcode',
]);

// QR içeriği (aos1.<tokenId>.<secret>) hangi alanda gelirse gelsin maskelenir.
const QR_VALUE_PATTERN = /^aos1\.[^.\s]+\.[^.\s]+$/;
const REDACTED = '[GIZLENDI]';

function isSensitiveKey(key) {
  const normalized = key.toLowerCase().replace(/[_-]/g, '');
  return (
    SENSITIVE_KEYS.has(normalized) ||
    normalized.endsWith('password') ||
    normalized.endsWith('secret')
  );
}

function sanitizeMetadata(value) {
  if (Array.isArray(value)) {
    return value.map(sanitizeMetadata);
  }

  if (value instanceof Date) {
    return value;
  }

  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !isSensitiveKey(key))
        .map(([key, item]) => [key, sanitizeMetadata(item)])
    );
  }

  if (typeof value === 'string' && QR_VALUE_PATTERN.test(value)) {
    return REDACTED;
  }

  return value;
}

// tx: işlemin geri kalanıyla aynı transaction (prisma.$transaction içindeki istemci).
// Böylece ana işlem geri alınırsa denetim kaydı da geri alınır.
function record(tx, { actorId, action, entityType, entityId, metadata, ipAddress }) {
  if (!ACTION_NAMES.has(action)) {
    throw new Error(`Bilinmeyen denetim eylemi: ${action}`);
  }

  if (!ENTITY_TYPE_NAMES.has(entityType)) {
    throw new Error(`Bilinmeyen denetim varlık türü: ${entityType}`);
  }

  return tx.auditLog.create({
    data: {
      actorId: actorId ?? null,
      action,
      entityType,
      entityId,
      metadata: metadata === undefined ? undefined : sanitizeMetadata(metadata),
      ipAddress,
    },
  });
}

// Servislerin kullandığı { id, ipAddress } biçimindeki işlemi yapan kişi bilgisiyle kısayol.
function recordFor(tx, actor, entry) {
  return record(tx, { ...entry, actorId: actor.id, ipAddress: actor.ipAddress });
}

async function listAuditLogs({ page, limit, actorId, action, entityType, entityId, from, to }) {
  const where = {};

  if (actorId) where.actorId = actorId;
  if (action) where.action = action;
  if (entityType) where.entityType = entityType;
  if (entityId) where.entityId = entityId;

  if (from || to) {
    where.createdAt = {};
    if (from) where.createdAt.gte = from;
    if (to) where.createdAt.lte = to;
  }

  const [logs, total] = await prisma.$transaction([
    prisma.auditLog.findMany({
      where,
      include: { actor: { select: { id: true, firstName: true, lastName: true, email: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.auditLog.count({ where }),
  ]);

  return {
    data: logs.map((log) => ({
      id: log.id,
      action: log.action,
      entityType: log.entityType,
      entityId: log.entityId,
      metadata: log.metadata,
      ipAddress: log.ipAddress,
      createdAt: log.createdAt,
      actor: log.actor || null,
    })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

module.exports = {
  AUDIT_ACTIONS,
  ENTITY_TYPES,
  record,
  recordFor,
  sanitizeMetadata,
  listAuditLogs,
};
