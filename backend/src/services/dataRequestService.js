// KVKK veri talepleri (Hafta 7, PRV-04, K24).
// Çalışan kendisi için talep açar; ziyaretçi adına RECEPTION ya da ADMIN açar.
// ADMIN talepten itibaren 30 gün içinde karar verir. Erişim talebinde kişinin verisi JSON olarak
// verilir; silme talebi anonimleştirme olarak uygulanır ve denetim izi kalır.
const { Prisma } = require('@prisma/client');
const prisma = require('../config/prisma');
const auditService = require('./auditService');
const notificationService = require('./notificationService');
const retentionService = require('./retentionService');
const { limitedList } = require('../utils/limitedList');

const { AUDIT_ACTIONS, ENTITY_TYPES } = auditService;

const TYPES = ['ACCESS', 'RECTIFICATION', 'ERASURE'];
const DECISIONS = ['APPROVED', 'REJECTED'];
const DUE_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

const TYPE_LABELS = { ACCESS: 'Erişim', RECTIFICATION: 'Düzeltme', ERASURE: 'Silme' };
const DECISION_LABELS = { APPROVED: 'onaylandı', REJECTED: 'reddedildi' };

const fullName = (user) => (user ? `${user.firstName} ${user.lastName}`.trim() : null);
const hasAny = (roles = [], wanted) => wanted.some((role) => roles.includes(role));

function httpError(statusCode, code, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

const notFound = () => httpError(404, 'DATA_REQUEST_NOT_FOUND', 'Talep bulunamadı.');

const requestInclude = {
  user: { select: { id: true, firstName: true, lastName: true, email: true } },
  visitor: { select: { id: true, fullName: true, company: true, anonymizedAt: true } },
  createdBy: { select: { firstName: true, lastName: true } },
  decidedBy: { select: { firstName: true, lastName: true } },
};

function toDto(row, now = new Date()) {
  const subjectName = row.subjectType === 'EMPLOYEE' ? fullName(row.user) : row.visitor?.fullName ?? null;
  return {
    id: row.id,
    type: row.type,
    subjectType: row.subjectType,
    userId: row.userId,
    visitorId: row.visitorId,
    subjectName,
    subjectCompany: row.visitor?.company ?? null,
    description: row.description,
    status: row.status,
    dueAt: row.dueAt,
    overdue: row.status === 'PENDING' && row.dueAt < now,
    createdBy: fullName(row.createdBy),
    createdAt: row.createdAt,
    decidedBy: fullName(row.decidedBy),
    decidedAt: row.decidedAt,
    decisionNote: row.decisionNote,
  };
}

async function activeAdminIds(db = prisma) {
  const admins = await db.user.findMany({
    where: { status: 'ACTIVE', roles: { some: { role: { name: 'ADMIN' } } } },
    select: { id: true },
  });
  return admins.map((user) => user.id);
}

// POST /api/data-requests
async function create(actor, { type, description, subjectType = 'EMPLOYEE', visitorId }, now = new Date()) {
  let subject;

  if (subjectType === 'VISITOR') {
    if (!hasAny(actor.roles, ['ADMIN', 'RECEPTION'])) {
      throw httpError(403, 'FORBIDDEN', 'Ziyaretçi adına talebi yalnızca resepsiyon ya da yönetici açabilir.');
    }
    const visitor = visitorId ? await prisma.visitor.findUnique({ where: { id: visitorId } }) : null;
    if (!visitor) {
      throw httpError(404, 'VISITOR_NOT_FOUND', 'Ziyaretçi bulunamadı.');
    }
    if (visitor.anonymizedAt) {
      throw httpError(409, 'VISITOR_ANONYMIZED', 'Bu ziyaretçinin verisi zaten anonimleştirilmiş.');
    }
    subject = { subjectType, visitorId: visitor.id, userId: null };
  } else {
    subject = { subjectType: 'EMPLOYEE', userId: actor.id, visitorId: null };
  }

  const duplicateError = () => httpError(409, 'DATA_REQUEST_DUPLICATE', 'Aynı türde bekleyen bir talep zaten var.');

  // "Kişi ve tür başına tek bekleyen talep" denetimi kayıtla aynı serializable işlemdedir:
  // aynı anda gelen iki istek ikisi de denetimi geçip iki talep açamaz (güvenlik taraması M7).
  // Çakışan işlem yeniden denenir ve bu kez ilk talebi görüp 409 alır.
  let created;
  for (let attempt = 1; ; attempt += 1) {
    try {
      created = await prisma.$transaction(
        (tx) => insertRequest(tx, actor, subject, { type, description }, now, duplicateError),
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
      );
      break;
    } catch (error) {
      if (error.code !== 'P2034') throw error;
      if (attempt >= 3) throw duplicateError();
    }
  }

  notificationService.notifyLater(await activeAdminIds(), {
    type: 'DATA_REQUEST_CREATED',
    title: 'Yeni KVKK talebi',
    body: `${TYPE_LABELS[type]} talebi açıldı. Son karar tarihi 30 gün sonra.`,
    link: '/admin/data-requests',
  });

  return toDto(created, now);
}

async function insertRequest(tx, actor, subject, { type, description }, now, duplicateError) {
  const duplicate = await tx.dataRequest.findFirst({
    where: { ...subject, type, status: 'PENDING' },
    select: { id: true },
  });
  if (duplicate) throw duplicateError();

  const row = await tx.dataRequest.create({
    data: {
      ...subject,
      type,
      description,
      createdById: actor.id,
      dueAt: new Date(now.getTime() + DUE_DAYS * DAY_MS),
      createdAt: now,
    },
    include: requestInclude,
  });

  await auditService.recordFor(tx, actor, {
    action: AUDIT_ACTIONS.DATA_REQUEST_CREATED,
    entityType: ENTITY_TYPES.DATA_REQUEST,
    entityId: row.id,
    metadata: { type, subjectType: subject.subjectType },
  });

  return row;
}

const MY_LIST_LIMIT = 100;

// GET /api/data-requests/me — kişinin kendi talepleri ve kendisinin açtığı ziyaretçi talepleri
async function listMine(actor, now = new Date()) {
  const rows = await prisma.dataRequest.findMany({
    where: { OR: [{ userId: actor.id }, { createdById: actor.id }] },
    include: requestInclude,
    orderBy: { createdAt: 'desc' },
    take: MY_LIST_LIMIT + 1,
  });
  return limitedList(rows, MY_LIST_LIMIT, (row) => toDto(row, now));
}

// GET /api/data-requests (ADMIN). Bekleyenler son tarihi en yakın olan önce, diğerleri en yeni önce.
async function list({ status, type, page = 1, limit = 20 } = {}, now = new Date()) {
  const where = {};
  if (status) where.status = status;
  if (type) where.type = type;

  const [rows, total, overdue] = await Promise.all([
    prisma.dataRequest.findMany({
      where,
      include: requestInclude,
      orderBy: status === 'PENDING'
        ? [{ dueAt: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }]
        : [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.dataRequest.count({ where }),
    prisma.dataRequest.count({ where: { status: 'PENDING', dueAt: { lt: now } } }),
  ]);

  return {
    data: rows.map((row) => toDto(row, now)),
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    overdue,
  };
}

function canView(actor, row) {
  return hasAny(actor.roles, ['ADMIN']) || row.userId === actor.id || row.createdById === actor.id;
}

// GET /api/data-requests/:id — ADMIN, talebin kişisi ya da talebi açan
async function getById(actor, id, now = new Date()) {
  const row = await prisma.dataRequest.findUnique({ where: { id }, include: requestInclude });
  if (!row || !canView(actor, row)) throw notFound();
  return toDto(row, now);
}

const mapDate = (value) => (value instanceof Date ? value.toISOString() : value ?? null);

// Erişim talebi için kişinin verisi. Başka kişilere ait veri (ör. ziyaretçinin adı ev sahibinin
// dökümünde) eklenmez; parola özeti ve token özetleri hiçbir zaman eklenmez.
async function buildEmployeeExport(db, userId) {
  const user = await db.user.findUnique({
    where: { id: userId },
    include: { roles: { include: { role: true } }, department: { select: { name: true } } },
  });
  if (!user) return null;

  const [attendance, corrections, leaves, reservations, parcels, hostedVisits, notifications, loginAttempts, sessions, requests] =
    await Promise.all([
      db.attendanceRecord.findMany({
        where: { userId },
        orderBy: { checkInAt: 'desc' },
        select: { workDate: true, checkInAt: true, checkOutAt: true, checkInMethod: true, checkOutMethod: true, reviewStatus: true, reviewNote: true },
      }),
      db.attendanceCorrection.findMany({
        where: { requesterId: userId },
        orderBy: { createdAt: 'desc' },
        select: { requestedCheckInAt: true, requestedCheckOutAt: true, reason: true, status: true, decisionNote: true, createdAt: true },
      }),
      db.leaveRequest.findMany({
        where: { userId },
        orderBy: { startDate: 'desc' },
        select: { type: true, startDate: true, endDate: true, description: true, status: true, decisionNote: true, createdAt: true },
      }),
      db.reservation.findMany({
        where: { userId },
        orderBy: { startAt: 'desc' },
        select: { title: true, startAt: true, endAt: true, status: true, checkedInAt: true, cancelReason: true, resource: { select: { name: true } } },
      }),
      db.parcel.findMany({
        where: { recipientId: userId },
        orderBy: { arrivedAt: 'desc' },
        select: { carrier: true, trackingNumber: true, description: true, arrivedAt: true, status: true, deliveredAt: true, deliveredToName: true },
      }),
      db.visit.findMany({
        where: { hostId: userId },
        orderBy: { scheduledStart: 'desc' },
        select: { purpose: true, scheduledStart: true, scheduledEnd: true, status: true },
      }),
      db.notification.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        select: { type: true, title: true, body: true, readAt: true, createdAt: true },
      }),
      db.loginAttempt.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        select: { ipAddress: true, success: true, createdAt: true },
      }),
      db.session.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        select: { userAgent: true, ipAddress: true, createdAt: true, expiresAt: true, revokedAt: true },
      }),
      db.dataRequest.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        select: { type: true, description: true, status: true, createdAt: true, decidedAt: true, decisionNote: true },
      }),
    ]);

  return {
    profile: {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      phone: user.phone,
      status: user.status,
      roles: user.roles.map((item) => item.role.name),
      department: user.department?.name ?? null,
      emailVerifiedAt: mapDate(user.emailVerifiedAt),
      createdAt: mapDate(user.createdAt),
    },
    attendance,
    attendanceCorrections: corrections,
    leaveRequests: leaves,
    reservations: reservations.map(({ resource, ...rest }) => ({ ...rest, resource: resource?.name ?? null })),
    parcels,
    hostedVisits,
    notifications,
    loginAttempts,
    sessions,
    dataRequests: requests,
  };
}

async function buildVisitorExport(db, visitorId) {
  const visitor = await db.visitor.findUnique({
    where: { id: visitorId },
    include: {
      visits: {
        orderBy: { scheduledStart: 'desc' },
        select: {
          purpose: true,
          source: true,
          scheduledStart: true,
          scheduledEnd: true,
          status: true,
          checkedInAt: true,
          checkedOutAt: true,
          host: { select: { firstName: true, lastName: true } },
        },
      },
      consents: {
        orderBy: { acceptedAt: 'desc' },
        select: { source: true, acceptedAt: true, noticeVersion: { select: { type: true, version: true, title: true } } },
      },
      dataRequests: {
        orderBy: { createdAt: 'desc' },
        select: { type: true, description: true, status: true, createdAt: true, decidedAt: true, decisionNote: true },
      },
    },
  });
  if (!visitor) return null;

  return {
    profile: {
      id: visitor.id,
      fullName: visitor.fullName,
      email: visitor.email,
      phone: visitor.phone,
      company: visitor.company,
      createdAt: mapDate(visitor.createdAt),
      anonymizedAt: mapDate(visitor.anonymizedAt),
    },
    visits: visitor.visits.map(({ host, ...rest }) => ({ ...rest, hostName: fullName(host) })),
    consents: visitor.consents.map(({ noticeVersion, ...rest }) => ({ ...rest, notice: noticeVersion })),
    dataRequests: visitor.dataRequests,
  };
}

async function buildExport(db, row, now) {
  const data =
    row.subjectType === 'EMPLOYEE'
      ? await buildEmployeeExport(db, row.userId)
      : await buildVisitorExport(db, row.visitorId);
  return {
    generatedAt: now.toISOString(),
    requestId: row.id,
    subjectType: row.subjectType,
    data,
  };
}

// POST /api/data-requests/:id/decide (ADMIN)
async function decide(actor, id, { decision, note }, now = new Date()) {
  const result = await prisma.$transaction(async (tx) => {
    const row = await tx.dataRequest.findUnique({ where: { id } });
    if (!row) throw notFound();

    if (row.status !== 'PENDING') {
      throw httpError(409, 'DATA_REQUEST_ALREADY_DECIDED', 'Bu talep için zaten karar verilmiş.');
    }
    if (decision === 'REJECTED' && !note) {
      throw httpError(400, 'NOTE_REQUIRED', 'Ret için gerekçe yazın.');
    }
    if (decision === 'APPROVED' && row.type === 'RECTIFICATION' && !note) {
      throw httpError(400, 'NOTE_REQUIRED', 'Düzeltme talebinde yapılan düzeltmeyi not olarak yazın.');
    }

    let anonymized = false;
    let anonymizedVisitorRecords;

    if (decision === 'APPROVED' && row.type === 'ERASURE') {
      if (row.subjectType === 'VISITOR') {
        // Aynı kişinin bütün ziyaretçi kayıtları (aynı e-posta ya da telefon) birlikte anonimleşir
        // (güvenlik taraması M2). Herhangi birinin açık ziyareti varsa hiçbiri anonimleşmez.
        const visitorIds = await retentionService.findMatchingVisitorIds(tx, row.visitorId);
        const openVisits = await tx.visit.count({
          where: { visitorId: { in: visitorIds }, status: { in: retentionService.OPEN_VISIT_STATUSES } },
        });
        if (openVisits > 0) {
          throw httpError(409, 'VISITOR_HAS_OPEN_VISIT', 'Ziyaretçinin planlı ya da süren ziyareti var; önce ziyaret kapanmalı.');
        }
        anonymizedVisitorRecords = 0;
        for (const visitorId of visitorIds) {
          if (await retentionService.anonymizeVisitor(tx, visitorId, now)) anonymizedVisitorRecords += 1;
        }
        anonymized = anonymizedVisitorRecords > 0;
      } else {
        const subject = await tx.user.findUnique({ where: { id: row.userId }, select: { status: true } });
        if (subject?.status === 'ACTIVE') {
          throw httpError(409, 'USER_STILL_ACTIVE', 'Çalışanın hesabı aktif; silme için önce hesabı pasife alın.');
        }
        anonymized = await retentionService.anonymizeUser(tx, row.userId);
      }
    }

    // Eşzamanlı ikinci karar burada elenir.
    const claimed = await tx.dataRequest.updateMany({
      where: { id, status: 'PENDING' },
      data: { status: decision, decidedById: actor.id, decidedAt: now, decisionNote: note ?? null },
    });
    if (claimed.count !== 1) {
      throw httpError(409, 'DATA_REQUEST_ALREADY_DECIDED', 'Bu talep için zaten karar verilmiş.');
    }

    // Erişim onayında döküm karar yanıtıyla verilir; bu da denetimde görünsün.
    const withExport = decision === 'APPROVED' && row.type === 'ACCESS';
    await auditService.recordFor(tx, actor, {
      action: AUDIT_ACTIONS.DATA_REQUEST_DECIDED,
      entityType: ENTITY_TYPES.DATA_REQUEST,
      entityId: id,
      metadata: {
        type: row.type,
        subjectType: row.subjectType,
        decision,
        anonymized,
        exported: withExport,
        ...(anonymizedVisitorRecords !== undefined ? { anonymizedVisitorRecords } : {}),
      },
    });

    const updated = await tx.dataRequest.findUnique({ where: { id }, include: requestInclude });
    const exported = withExport ? await buildExport(tx, updated, now) : null;
    return { updated, exported };
  });

  const { updated } = result;
  // Silme talebinde çalışanın kendisi anonimleşmiştir; bildirim yalnızca talebi açan başka biriyse gider.
  const recipients = new Set([updated.createdById, updated.userId].filter(Boolean));
  if (updated.type === 'ERASURE' && decision === 'APPROVED' && updated.userId) recipients.delete(updated.userId);
  recipients.delete(actor.id);

  notificationService.notifyLater([...recipients], {
    type: 'DATA_REQUEST_DECIDED',
    title: `KVKK talebi ${DECISION_LABELS[decision]}`,
    body: `${TYPE_LABELS[updated.type]} talebiniz ${DECISION_LABELS[decision]}.${note ? ` Not: ${note}` : ''}`,
    link: '/portal/data-requests',
  });

  return { ...toDto(updated, now), export: result.exported };
}

// GET /api/data-requests/:id/export — onaylanmış erişim talebinin dökümü (ADMIN ya da talebin kişisi).
// Döküm her indirmede güncel veriden üretilir ve denetime yazılır.
async function exportFor(actor, id, now = new Date()) {
  const row = await prisma.dataRequest.findUnique({ where: { id } });
  const allowed = row && (hasAny(actor.roles, ['ADMIN']) || (row.subjectType === 'EMPLOYEE' && row.userId === actor.id));
  if (!allowed) throw notFound();

  if (row.type !== 'ACCESS' || row.status !== 'APPROVED') {
    throw httpError(409, 'EXPORT_NOT_AVAILABLE', 'Döküm yalnızca onaylanmış erişim taleplerinde alınabilir.');
  }

  const exported = await buildExport(prisma, row, now);

  await auditService.recordFor(prisma, actor, {
    action: AUDIT_ACTIONS.REPORT_EXPORTED,
    entityType: ENTITY_TYPES.DATA_REQUEST,
    entityId: id,
    metadata: { type: 'data-access', format: 'json', subjectType: row.subjectType },
  });

  return exported;
}

// Ziyaretçi adına talep açarken kişiyi bulmak için (RECEPTION, ADMIN). Anonimleşmiş kayıtlar gelmez;
// e-posta yalnızca maskeli gösterilir.
function maskEmail(email) {
  if (!email) return null;
  const [local, domain] = email.split('@');
  return `${local.slice(0, 1)}***@${domain ?? ''}`;
}

async function searchVisitors(search) {
  const term = search.trim();
  const visitors = await prisma.visitor.findMany({
    where: {
      anonymizedAt: null,
      OR: [
        { fullName: { contains: term, mode: 'insensitive' } },
        { email: { contains: term, mode: 'insensitive' } },
        { company: { contains: term, mode: 'insensitive' } },
      ],
    },
    select: {
      id: true,
      fullName: true,
      company: true,
      email: true,
      visits: { orderBy: { scheduledStart: 'desc' }, take: 1, select: { scheduledStart: true } },
    },
    orderBy: { createdAt: 'desc' },
    take: 20,
  });
  return visitors.map((visitor) => ({
    id: visitor.id,
    fullName: visitor.fullName,
    company: visitor.company,
    email: maskEmail(visitor.email),
    lastVisitAt: visitor.visits[0]?.scheduledStart ?? null,
  }));
}

module.exports = {
  TYPES,
  DECISIONS,
  DUE_DAYS,
  create,
  listMine,
  list,
  getById,
  decide,
  exportFor,
  searchVisitors,
};
