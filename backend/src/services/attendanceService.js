// Çalışan devamı (Hafta 4, ATT-01…06): QR + konumla giriş/çıkış, resepsiyon incelemesi,
// çalışma süresi, geç kalma ve düzeltme talepleri.
const { Prisma } = require('@prisma/client');
const prisma = require('../config/prisma');
const auditService = require('./auditService');
const notificationService = require('./notificationService');
const attendanceQrService = require('./attendanceQrService');
const approvalPolicy = require('./approvalPolicy');
const { limitedList } = require('../utils/limitedList');
const {
  OFFICE_LOCATION,
  OFFICE_RADIUS_M,
  LOCATION_MAX_ACCURACY_M,
  MIN_SCAN_INTERVAL_S,
  LATE_AFTER,
} = require('../config/attendance');
const {
  istanbulDate,
  istanbulDateString,
  istanbulMinuteOfDay,
} = require('../utils/istanbulTime');

const { httpError } = approvalPolicy;
const MAX_RANGE_DAYS = 62;
const MAX_ROWS = 2000;
// Sabit sınırlı listeler (H9-8): sınır aşılırsa yanıtta truncated: true döner.
const REVIEW_LIST_LIMIT = 200;
const MY_CORRECTION_LIMIT = 100;
const CORRECTION_LIST_LIMIT = 200;
const LATE_AFTER_MINUTES = Number(LATE_AFTER.slice(0, 2)) * 60 + Number(LATE_AFTER.slice(3));

const USER_SELECT = {
  id: true,
  firstName: true,
  lastName: true,
  departmentId: true,
  department: { select: { name: true } },
};

// --- Konum --------------------------------------------------------------------

// İki nokta arası mesafe (metre, haversine)
function distanceMeters(a, b) {
  const R = 6371000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// Konum tek başına kanıt değildir (ATT-02): yalnızca QR geçerliyse değerlendirilir.
// Sonuç OK değilse kayıt yine açılır ama resepsiyon incelemesine düşer (ATT-06).
function evaluateLocation(location, office = OFFICE_LOCATION) {
  if (!office) return { status: 'UNCONFIGURED', accuracyM: null };
  if (!location) return { status: 'MISSING', accuracyM: null };

  const accuracyM = Math.round(location.accuracy);
  if (location.accuracy > LOCATION_MAX_ACCURACY_M) return { status: 'INACCURATE', accuracyM };
  if (distanceMeters(office, location) > OFFICE_RADIUS_M) return { status: 'OUTSIDE', accuracyM };
  return { status: 'OK', accuracyM };
}

// --- Gösterim -----------------------------------------------------------------

function workMinutes(record) {
  if (!record.checkOutAt || record.reviewStatus === 'REJECTED') return null;
  return Math.max(0, Math.round((record.checkOutAt - record.checkInAt) / 60000));
}

// Günün ilk girişi eşikten sonraysa geç kalınmıştır.
function markLate(records) {
  const firstOfDay = new Map();
  for (const record of records) {
    if (record.reviewStatus === 'REJECTED') continue;
    const key = `${record.userId}:${istanbulDateString(record.checkInAt)}`;
    const current = firstOfDay.get(key);
    if (!current || record.checkInAt < current.checkInAt) firstOfDay.set(key, record);
  }
  const late = new Set(
    [...firstOfDay.values()]
      .filter((record) => istanbulMinuteOfDay(record.checkInAt) > LATE_AFTER_MINUTES)
      .map((record) => record.id)
  );
  return (record) => late.has(record.id);
}

function serialize(record, isLate = () => false) {
  return {
    id: record.id,
    workDate: istanbulDateString(record.checkInAt),
    checkInAt: record.checkInAt,
    checkOutAt: record.checkOutAt,
    checkInMethod: record.checkInMethod,
    checkOutMethod: record.checkOutMethod,
    checkInAccuracyM: record.checkInAccuracyM ?? null,
    reviewStatus: record.reviewStatus,
    reviewNote: record.reviewNote,
    workMinutes: workMinutes(record),
    isLate: isLate(record),
    pendingCorrection: (record.corrections ?? []).some((c) => c.status === 'PENDING'),
    ...(record.user
      ? {
          user: {
            id: record.user.id,
            firstName: record.user.firstName,
            lastName: record.user.lastName,
            department: record.user.department?.name ?? null,
          },
        }
      : {}),
  };
}

function parseRange({ from, to }, now = new Date()) {
  const toDate = to ? new Date(`${to}T00:00:00.000Z`) : istanbulDate(now);
  const fromDate = from ? new Date(`${from}T00:00:00.000Z`) : new Date(toDate.getTime() - 29 * 86400000);
  if (fromDate > toDate) throw httpError(400, 'INVALID_RANGE', 'Başlangıç tarihi bitişten sonra olamaz.');
  if ((toDate - fromDate) / 86400000 > MAX_RANGE_DAYS) {
    throw httpError(400, 'RANGE_TOO_LONG', `En fazla ${MAX_RANGE_DAYS} günlük aralık seçilebilir.`);
  }
  return { gte: fromDate, lte: toDate };
}

// --- Tarama (ATT-01, ATT-02) -------------------------------------------------

async function scan({ user, qr, location, now = new Date() }) {
  attendanceQrService.verify(qr, now);
  const place = evaluateLocation(location);
  const locationOk = place.status === 'OK';
  const method = locationOk ? 'QR_LOCATION' : 'QR_ONLY';

  try {
    return await prisma.$transaction(
      async (tx) => {
        const open = await tx.attendanceRecord.findFirst({
          where: { userId: user.id, checkOutAt: null },
          orderBy: { checkInAt: 'desc' },
        });

        if (open) {
          if ((now - open.checkInAt) / 1000 < MIN_SCAN_INTERVAL_S) {
            throw httpError(409, 'ALREADY_CHECKED_IN', 'Girişiniz az önce kaydedildi.');
          }
          const updated = await tx.attendanceRecord.update({
            where: { id: open.id },
            data: {
              checkOutAt: now,
              checkOutMethod: method,
              checkOutAccuracyM: place.accuracyM,
              ...(locationOk || open.reviewStatus !== 'NOT_REQUIRED' ? {} : { reviewStatus: 'PENDING' }),
            },
          });
          return { action: 'CHECK_OUT', record: updated };
        }

        const created = await tx.attendanceRecord.create({
          data: {
            userId: user.id,
            workDate: istanbulDate(now),
            checkInAt: now,
            checkInMethod: method,
            checkInAccuracyM: place.accuracyM,
            reviewStatus: locationOk ? 'NOT_REQUIRED' : 'PENDING',
          },
        });
        return { action: 'CHECK_IN', record: created };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
    ).then(({ action, record }) => ({
      action,
      locationStatus: place.status,
      needsReview: record.reviewStatus === 'PENDING',
      record: serialize(record),
    }));
  } catch (error) {
    // Eşzamanlı iki giriş: kısmi benzersiz indeks ikinciyi reddeder (P2002) ya da
    // serileştirme çakışması (P2034). İkisi de "zaten işlendi" demektir.
    if (error.code === 'P2002' || error.code === 'P2034') {
      throw httpError(409, 'ALREADY_CHECKED_IN', 'Girişiniz az önce kaydedildi.');
    }
    throw error;
  }
}

// --- Listeler (ATT-03, ATT-04) -----------------------------------------------

async function listMine(userId, range) {
  const records = await prisma.attendanceRecord.findMany({
    where: { userId, workDate: parseRange(range) },
    orderBy: { checkInAt: 'desc' },
    take: MAX_ROWS,
    include: { corrections: { select: { status: true } } },
  });
  const isLate = markLate(records);
  const data = records.map((record) => serialize(record, isLate));
  return {
    data,
    summary: {
      totalWorkMinutes: data.reduce((sum, record) => sum + (record.workMinutes ?? 0), 0),
      lateDays: data.filter((record) => record.isLate).length,
      openRecord: data.find((record) => !record.checkOutAt) ?? null,
    },
  };
}

// Yönetici kendi departmanı, ADMIN tümü. lateOnly: geç kalma raporu (ATT-03).
async function listForViewer(viewer, { from, to, userId, lateOnly = false }) {
  const userWhere = await approvalPolicy.reviewableUsersWhere(viewer);
  const records = await prisma.attendanceRecord.findMany({
    where: { workDate: parseRange({ from, to }), ...(userId ? { userId } : {}), user: userWhere },
    orderBy: [{ checkInAt: 'desc' }],
    take: MAX_ROWS,
    include: { user: { select: USER_SELECT }, corrections: { select: { status: true } } },
  });
  const isLate = markLate(records);
  const data = records.map((record) => serialize(record, isLate));
  return { data: lateOnly ? data.filter((record) => record.isLate) : data, lateAfter: LATE_AFTER };
}

// --- Resepsiyon incelemesi (ATT-06) ------------------------------------------

async function listPendingReviews() {
  const records = await prisma.attendanceRecord.findMany({
    where: { reviewStatus: 'PENDING' },
    orderBy: { checkInAt: 'asc' },
    take: REVIEW_LIST_LIMIT + 1,
    include: { user: { select: USER_SELECT } },
  });
  return limitedList(records, REVIEW_LIST_LIMIT, (record) => serialize(record));
}

async function review(viewer, recordId, { decision, note }) {
  const result = await prisma.$transaction(async (tx) => {
    const record = await tx.attendanceRecord.findUnique({ where: { id: recordId } });
    if (!record || record.reviewStatus !== 'PENDING') {
      throw httpError(404, 'REVIEW_NOT_FOUND', 'İnceleme bekleyen kayıt bulunamadı.');
    }
    if (record.userId === viewer.id) {
      throw httpError(403, 'SELF_APPROVAL_FORBIDDEN', 'Kendi kaydınızı inceleyemezsiniz.');
    }

    const updated = await tx.attendanceRecord.update({
      where: { id: recordId },
      data: { reviewStatus: decision, reviewedById: viewer.id, reviewedAt: new Date(), reviewNote: note ?? null },
      include: { user: { select: USER_SELECT } },
    });

    await auditService.recordFor(tx, viewer, {
      action: auditService.AUDIT_ACTIONS.ATTENDANCE_REVIEWED,
      entityType: auditService.ENTITY_TYPES.ATTENDANCE,
      entityId: recordId,
      metadata: { userId: record.userId, decision, reason: note ?? undefined },
    });
    return updated;
  });

  notificationService.notifyLater(result.userId, {
    type: notificationService.NOTIFICATION_TYPES.ATTENDANCE_REVIEW_DECIDED,
    title: decision === 'APPROVED' ? 'Devam kaydınız onaylandı' : 'Devam kaydınız reddedildi',
    body: `${istanbulDateString(result.checkInAt)} tarihli kaydınız resepsiyon tarafından ${
      decision === 'APPROVED' ? 'onaylandı' : 'reddedildi'
    }.${note ? ` Not: ${note}` : ''}`,
    link: '/portal/attendance',
  });

  return serialize(result);
}

// --- Düzeltme talepleri (ATT-05, LEA-03) -------------------------------------

const CORRECTION_INCLUDE = {
  requester: { select: { ...USER_SELECT, roles: { select: { role: { select: { name: true } } } } } },
  record: { select: { id: true, checkInAt: true, checkOutAt: true } },
  decidedBy: { select: { id: true, firstName: true, lastName: true } },
};

function serializeCorrection(correction) {
  return {
    id: correction.id,
    recordId: correction.recordId,
    previousCheckInAt: correction.previousCheckInAt,
    previousCheckOutAt: correction.previousCheckOutAt,
    requestedCheckInAt: correction.requestedCheckInAt,
    requestedCheckOutAt: correction.requestedCheckOutAt,
    reason: correction.reason,
    status: correction.status,
    decisionNote: correction.decisionNote,
    decidedAt: correction.decidedAt,
    createdAt: correction.createdAt,
    decidedBy: correction.decidedBy ?? null,
    requester: correction.requester
      ? {
          id: correction.requester.id,
          firstName: correction.requester.firstName,
          lastName: correction.requester.lastName,
          department: correction.requester.department?.name ?? null,
        }
      : undefined,
  };
}

async function requestCorrection(user, recordId, { checkInAt, checkOutAt, reason }, now = new Date()) {
  if (checkOutAt && checkOutAt <= checkInAt) {
    throw httpError(400, 'INVALID_RANGE', 'Çıkış saati girişten sonra olmalı.');
  }
  if (checkInAt > now || (checkOutAt && checkOutAt > now)) {
    throw httpError(400, 'FUTURE_TIME', 'İleri bir saat girilemez.');
  }

  const correction = await prisma.$transaction(async (tx) => {
    const record = await tx.attendanceRecord.findFirst({ where: { id: recordId, userId: user.id } });
    if (!record) throw httpError(404, 'ATTENDANCE_NOT_FOUND', 'Devam kaydı bulunamadı.');
    // Kapanmış bir kayıt düzeltmeyle yeniden açılamaz: açık kalan eski kayıt sonraki
    // taramada çıkış alır ve çalışma süresi günlerce uzar.
    if (record.checkOutAt && !checkOutAt) {
      throw httpError(400, 'CHECK_OUT_REQUIRED', 'Çıkışı kaydedilmiş bir kayıtta çıkış saati boş bırakılamaz.');
    }

    const pending = await tx.attendanceCorrection.count({ where: { recordId, status: 'PENDING' } });
    if (pending > 0) {
      throw httpError(409, 'CORRECTION_PENDING', 'Bu kayıt için bekleyen bir düzeltme talebiniz var.');
    }

    return tx.attendanceCorrection.create({
      data: {
        recordId,
        requesterId: user.id,
        previousCheckInAt: record.checkInAt,
        previousCheckOutAt: record.checkOutAt,
        requestedCheckInAt: checkInAt,
        requestedCheckOutAt: checkOutAt ?? null,
        reason,
      },
      include: CORRECTION_INCLUDE,
    });
  });

  const { ids: approvers, link: approvalsLink } = await approvalPolicy.approversFor(correction.requester);
  notificationService.notifyLater(approvers, {
    type: notificationService.NOTIFICATION_TYPES.CORRECTION_REQUESTED,
    title: 'Yeni devam düzeltme talebi',
    // Ad yazılmaz (güvenlik taraması M4); ayrıntı onay ekranındadır.
    body: 'Onayınızı bekleyen bir devam düzeltme talebi var.',
    link: approvalsLink,
  });

  return serializeCorrection(correction);
}

async function listMyCorrections(userId) {
  const corrections = await prisma.attendanceCorrection.findMany({
    where: { requesterId: userId },
    orderBy: { createdAt: 'desc' },
    take: MY_CORRECTION_LIMIT + 1,
    include: { decidedBy: CORRECTION_INCLUDE.decidedBy },
  });
  return limitedList(corrections, MY_CORRECTION_LIMIT, serializeCorrection);
}

async function listCorrections(viewer, { status } = {}) {
  const userWhere = await approvalPolicy.reviewableUsersWhere(viewer);
  const corrections = await prisma.attendanceCorrection.findMany({
    where: { ...(status ? { status } : {}), requester: userWhere },
    orderBy: { createdAt: 'desc' },
    take: CORRECTION_LIST_LIMIT + 1,
    include: CORRECTION_INCLUDE,
  });
  return limitedList(corrections, CORRECTION_LIST_LIMIT, (correction) => ({
    ...serializeCorrection(correction),
    canDecide:
      correction.status === 'PENDING' &&
      correction.requesterId !== viewer.id &&
      (approvalPolicy.isAdmin(viewer) ||
        !correction.requester.roles.some(({ role }) => ['DEPT_MANAGER', 'ADMIN'].includes(role.name))),
  }));
}

async function decideCorrection(viewer, correctionId, { decision, note }) {
  const notFound = httpError(404, 'CORRECTION_NOT_FOUND', 'Düzeltme talebi bulunamadı.');

  const decided = await prisma.$transaction(async (tx) => {
    const correction = await tx.attendanceCorrection.findUnique({
      where: { id: correctionId },
      include: CORRECTION_INCLUDE,
    });
    if (!correction) throw notFound;
    await approvalPolicy.assertCanDecide(viewer, correction.requester, notFound, tx);
    if (correction.status !== 'PENDING') {
      throw httpError(409, 'ALREADY_DECIDED', 'Bu talep hakkında zaten karar verilmiş.');
    }

    const now = new Date();
    const claimed = await tx.attendanceCorrection.updateMany({
      where: { id: correctionId, status: 'PENDING' },
      data: { status: decision, decidedById: viewer.id, decidedAt: now, decisionNote: note ?? null },
    });
    if (claimed.count !== 1) throw httpError(409, 'ALREADY_DECIDED', 'Bu talep hakkında zaten karar verilmiş.');

    if (decision === 'APPROVED') {
      // Çıkış istenmediyse kayıttaki çıkış korunur: talep açıkken kayıt kapanmış olabilir.
      const checkOutAt = correction.requestedCheckOutAt ?? correction.record.checkOutAt;
      if (checkOutAt && checkOutAt <= correction.requestedCheckInAt) {
        throw httpError(409, 'CORRECTION_OUTDATED', 'Kayıt talepten sonra değişti; istenen giriş saati çıkıştan sonra kalıyor.');
      }
      await tx.attendanceRecord.update({
        where: { id: correction.recordId },
        data: {
          checkInAt: correction.requestedCheckInAt,
          checkOutAt,
          workDate: istanbulDate(correction.requestedCheckInAt),
        },
      });
    }

    await auditService.recordFor(tx, viewer, {
      action: auditService.AUDIT_ACTIONS.ATTENDANCE_CORRECTION_DECIDED,
      entityType: auditService.ENTITY_TYPES.ATTENDANCE_CORRECTION,
      entityId: correctionId,
      metadata: { requesterId: correction.requesterId, recordId: correction.recordId, decision, reason: note ?? undefined },
    });

    return tx.attendanceCorrection.findUnique({ where: { id: correctionId }, include: CORRECTION_INCLUDE });
  });

  notificationService.notifyLater(decided.requesterId, {
    type: notificationService.NOTIFICATION_TYPES.CORRECTION_DECIDED,
    title: decision === 'APPROVED' ? 'Düzeltme talebiniz onaylandı' : 'Düzeltme talebiniz reddedildi',
    body: note ? `Yönetici notu: ${note}` : 'Ayrıntılar Devamım sayfasında.',
    link: '/portal/attendance',
  });

  return serializeCorrection(decided);
}

module.exports = {
  distanceMeters,
  evaluateLocation,
  markLate,
  scan,
  listMine,
  listForViewer,
  listPendingReviews,
  review,
  requestCorrection,
  listMyCorrections,
  listCorrections,
  decideCorrection,
};
