// İzin talepleri (Hafta 4, LEA-01…03)
const { Prisma } = require('@prisma/client');
const prisma = require('../config/prisma');
const auditService = require('./auditService');
const notificationService = require('./notificationService');
const approvalPolicy = require('./approvalPolicy');
const { istanbulDateString } = require('../utils/istanbulTime');
const { limitedList } = require('../utils/limitedList');

const { httpError } = approvalPolicy;
const MAX_DAYS = 60;
const SICK_BACKDATE_DAYS = 30; // hastalık izni sonradan girilebilir
const ACTIVE_STATUSES = ['PENDING', 'APPROVED'];

const LEAVE_TYPE_LABELS = {
  ANNUAL: 'Yıllık izin',
  SICK: 'Hastalık izni',
  EXCUSE: 'Mazeret izni',
  UNPAID: 'Ücretsiz izin',
  OTHER: 'Diğer',
};

const USER_SELECT = {
  id: true,
  firstName: true,
  lastName: true,
  departmentId: true,
  department: { select: { name: true } },
  roles: { select: { role: { select: { name: true } } } },
};

const INCLUDE = {
  user: { select: USER_SELECT },
  decidedBy: { select: { id: true, firstName: true, lastName: true } },
};

const dateOnly = (date) => date.toISOString().slice(0, 10);
const dayCount = (start, end) => Math.round((end - start) / 86400000) + 1;

function serialize(leave, viewer) {
  const roles = leave.user?.roles?.map(({ role }) => role.name) ?? [];
  return {
    id: leave.id,
    type: leave.type,
    startDate: dateOnly(leave.startDate),
    endDate: dateOnly(leave.endDate),
    days: dayCount(leave.startDate, leave.endDate),
    description: leave.description,
    status: leave.status,
    decisionNote: leave.decisionNote,
    decidedAt: leave.decidedAt,
    decidedBy: leave.decidedBy ?? null,
    createdAt: leave.createdAt,
    ...(viewer
      ? {
          user: {
            id: leave.user.id,
            firstName: leave.user.firstName,
            lastName: leave.user.lastName,
            department: leave.user.department?.name ?? null,
          },
          canDecide:
            leave.status === 'PENDING' &&
            leave.userId !== viewer.id &&
            (approvalPolicy.isAdmin(viewer) || !roles.some((role) => ['DEPT_MANAGER', 'ADMIN'].includes(role))),
        }
      : {}),
  };
}

async function create(user, { type, startDate, endDate, description }, now = new Date()) {
  const start = new Date(`${startDate}T00:00:00.000Z`);
  const end = new Date(`${endDate}T00:00:00.000Z`);
  const today = new Date(`${istanbulDateString(now)}T00:00:00.000Z`);

  if (end < start) throw httpError(400, 'INVALID_RANGE', 'Bitiş tarihi başlangıçtan önce olamaz.');
  if (dayCount(start, end) > MAX_DAYS) {
    throw httpError(400, 'RANGE_TOO_LONG', `Tek talepte en fazla ${MAX_DAYS} gün seçilebilir.`);
  }
  const earliest = type === 'SICK' ? new Date(today.getTime() - SICK_BACKDATE_DAYS * 86400000) : today;
  if (start < earliest) {
    throw httpError(400, 'PAST_DATE', 'Geçmiş bir tarih için izin talebi açılamaz.');
  }

  let leave;
  for (let attempt = 1; ; attempt += 1) {
    try {
      leave = await prisma.$transaction(
        async (tx) => {
          const overlap = await tx.leaveRequest.count({
            where: {
              userId: user.id,
              status: { in: ACTIVE_STATUSES },
              startDate: { lte: end },
              endDate: { gte: start },
            },
          });
          if (overlap > 0) {
            throw httpError(409, 'LEAVE_OVERLAP', 'Bu tarihlerle çakışan bekleyen ya da onaylı bir izniniz var.');
          }
          return tx.leaveRequest.create({
            data: { userId: user.id, type, startDate: start, endDate: end, description: description ?? null },
            include: INCLUDE,
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
      );
      break;
    } catch (error) {
      if (error.code === 'P2034' && attempt < 3) continue;
      if (error.code === 'P2034') throw httpError(409, 'LEAVE_OVERLAP', 'Bu tarihlerle çakışan bir talep var.');
      throw error;
    }
  }

  const { ids: approvers, link: approvalsLink } = await approvalPolicy.approversFor(leave.user);
  notificationService.notifyLater(approvers, {
    type: notificationService.NOTIFICATION_TYPES.LEAVE_REQUESTED,
    title: 'Yeni izin talebi',
    // Ad ve izin türü yazılmaz (güvenlik taraması M4): bildirim çalışanın KVKK silmesinde
    // anonimleşmez ve izin türü sağlık bilgisi olabilir. Ayrıntı onay ekranındadır.
    body: `Onayınızı bekleyen bir izin talebi var: ${startDate} – ${endDate}.`,
    link: approvalsLink,
  });

  return serialize(leave);
}

const MY_LIST_LIMIT = 200;
const LIST_LIMIT = 500;

async function listMine(userId) {
  const leaves = await prisma.leaveRequest.findMany({
    where: { userId },
    orderBy: [{ startDate: 'desc' }, { createdAt: 'desc' }],
    take: MY_LIST_LIMIT + 1,
    include: INCLUDE,
  });
  return limitedList(leaves, MY_LIST_LIMIT, (leave) => serialize(leave));
}

async function listForViewer(viewer, { status, from, to } = {}) {
  const userWhere = await approvalPolicy.reviewableUsersWhere(viewer);
  const leaves = await prisma.leaveRequest.findMany({
    where: {
      user: userWhere,
      ...(status ? { status } : {}),
      ...(to ? { startDate: { lte: new Date(`${to}T00:00:00.000Z`) } } : {}),
      ...(from ? { endDate: { gte: new Date(`${from}T00:00:00.000Z`) } } : {}),
    },
    orderBy: [{ status: 'asc' }, { startDate: 'asc' }],
    take: LIST_LIMIT + 1,
    include: INCLUDE,
  });
  return limitedList(leaves, LIST_LIMIT, (leave) => serialize(leave, viewer));
}

async function decide(viewer, leaveId, { decision, note }) {
  const notFound = httpError(404, 'LEAVE_NOT_FOUND', 'İzin talebi bulunamadı.');

  const decided = await prisma.$transaction(async (tx) => {
    const leave = await tx.leaveRequest.findUnique({ where: { id: leaveId }, include: INCLUDE });
    if (!leave) throw notFound;
    await approvalPolicy.assertCanDecide(viewer, leave.user, notFound, tx);

    const claimed = await tx.leaveRequest.updateMany({
      where: { id: leaveId, status: 'PENDING' },
      data: { status: decision, decidedById: viewer.id, decidedAt: new Date(), decisionNote: note ?? null },
    });
    if (claimed.count !== 1) throw httpError(409, 'ALREADY_DECIDED', 'Bu talep hakkında zaten karar verilmiş ya da talep iptal edilmiş.');

    await auditService.recordFor(tx, viewer, {
      action: auditService.AUDIT_ACTIONS.LEAVE_DECIDED,
      entityType: auditService.ENTITY_TYPES.LEAVE_REQUEST,
      entityId: leaveId,
      metadata: {
        userId: leave.userId,
        type: leave.type,
        startDate: dateOnly(leave.startDate),
        endDate: dateOnly(leave.endDate),
        decision,
        reason: note ?? undefined,
      },
    });

    return tx.leaveRequest.findUnique({ where: { id: leaveId }, include: INCLUDE });
  });

  notificationService.notifyLater(decided.userId, {
    type: notificationService.NOTIFICATION_TYPES.LEAVE_DECIDED,
    title: decision === 'APPROVED' ? 'İzin talebiniz onaylandı' : 'İzin talebiniz reddedildi',
    body: `${LEAVE_TYPE_LABELS[decided.type]}, ${dateOnly(decided.startDate)} – ${dateOnly(decided.endDate)}${
      note ? `. Not: ${note}` : ''
    }`,
    link: '/portal/leave',
  });

  return serialize(decided, viewer);
}

// Yalnızca talep sahibi, yalnızca bekleyen talep
async function cancel(user, leaveId) {
  const result = await prisma.leaveRequest.updateMany({
    where: { id: leaveId, userId: user.id, status: 'PENDING' },
    data: { status: 'CANCELLED' },
  });
  if (result.count !== 1) {
    const exists = await prisma.leaveRequest.findFirst({ where: { id: leaveId, userId: user.id }, select: { id: true } });
    if (!exists) throw httpError(404, 'LEAVE_NOT_FOUND', 'İzin talebi bulunamadı.');
    throw httpError(409, 'NOT_CANCELLABLE', 'Yalnızca bekleyen talepler iptal edilebilir.');
  }
  return serialize(await prisma.leaveRequest.findUnique({ where: { id: leaveId }, include: INCLUDE }));
}

module.exports = { LEAVE_TYPE_LABELS, create, listMine, listForViewer, decide, cancel };
