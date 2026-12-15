// Oda ve masa rezervasyonu (Hafta 5, RES-02, RES-03, RES-05, K12, K15)
//
// Çakışma iki katmanda engellenir (RES-03, REL-01):
//   1. İş mantığı: kayıttan önce aynı kaynakta çakışan ACTIVE rezervasyon aranır (anlaşılır hata).
//   2. Veritabanı: EXCLUDE kısıtı (reservations_no_overlap). Aynı anda gelen iki istek
//      1. adımı birlikte geçse bile yalnızca biri kaydedilir; diğeri burada yakalanıp 409 olur.
// Aralık yarı açıktır [startAt, endAt): 10:00'da biten ile 10:00'da başlayan çakışmaz.
const prisma = require('../config/prisma');
const auditService = require('./auditService');
const notificationService = require('./notificationService');
const { httpError } = require('./approvalPolicy');
const { istanbulDayStart } = require('../utils/istanbulTime');
const config = require('../config/reservations');
const { limitedList } = require('../utils/limitedList');

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;
// Formun açık kalması ve saat farkı için: "şimdi" başlayan rezervasyon birkaç dakika geriden gelebilir.
const PAST_TOLERANCE_MS = 5 * MINUTE_MS;

const RESOURCE_SELECT = { select: { id: true, name: true, type: true, location: true, capacity: true } };
const INCLUDE = {
  resource: RESOURCE_SELECT,
  user: { select: { id: true, firstName: true, lastName: true } },
  cancelledBy: { select: { id: true, firstName: true, lastName: true } },
};

const notFound = () => httpError(404, 'RESERVATION_NOT_FOUND', 'Rezervasyon bulunamadı.');
const conflict = () =>
  httpError(409, 'RESERVATION_CONFLICT', 'Seçtiğiniz saat aralığında bu oda/masa dolu. Başka bir saat ya da kaynak seçin.');

const isAdmin = (viewer) => viewer.roles?.includes('ADMIN');

const timeFormat = new Intl.DateTimeFormat('tr-TR', {
  timeZone: 'Europe/Istanbul',
  day: 'numeric',
  month: 'long',
  hour: '2-digit',
  minute: '2-digit',
});

function serialize(reservation, { withUser = false } = {}) {
  return {
    id: reservation.id,
    title: reservation.title,
    startAt: reservation.startAt,
    endAt: reservation.endAt,
    status: reservation.status,
    checkedInAt: reservation.checkedInAt,
    cancelledAt: reservation.cancelledAt,
    cancelReason: reservation.cancelReason,
    createdAt: reservation.createdAt,
    resource: reservation.resource,
    ...(withUser
      ? { user: reservation.user, cancelledBy: reservation.cancelledBy ?? null }
      : { cancelledByOther: Boolean(reservation.cancelledById && reservation.cancelledById !== reservation.userId) }),
  };
}

// Veritabanı çakışma kısıtının hatası (PostgreSQL 23P01, kısıt adı mesajda)
function isOverlapViolation(error) {
  const text = `${error?.message ?? ''} ${JSON.stringify(error?.meta ?? {})}`;
  return text.includes('reservations_no_overlap') || text.includes('23P01');
}

function validateTimes(start, end, now) {
  const minutes = (end - start) / MINUTE_MS;
  if (!(end > start)) throw httpError(400, 'INVALID_RANGE', 'Bitiş saati başlangıçtan sonra olmalı.');
  if (start.getTime() < now.getTime() - PAST_TOLERANCE_MS) {
    throw httpError(400, 'PAST_TIME', 'Geçmiş bir saat için rezervasyon yapılamaz.');
  }
  if (minutes < config.RESERVATION_MIN_MINUTES) {
    throw httpError(400, 'DURATION_TOO_SHORT', `Rezervasyon en az ${config.RESERVATION_MIN_MINUTES} dakika olmalı.`);
  }
  if (minutes > config.RESERVATION_MAX_MINUTES) {
    throw httpError(400, 'DURATION_TOO_LONG', `Tek rezervasyon en fazla ${config.RESERVATION_MAX_MINUTES / 60} saat olabilir.`);
  }
  if (start.getTime() > now.getTime() + config.RESERVATION_MAX_ADVANCE_DAYS * DAY_MS) {
    throw httpError(400, 'TOO_FAR_AHEAD', `En fazla ${config.RESERVATION_MAX_ADVANCE_DAYS} gün ileriye rezervasyon yapılabilir.`);
  }
}

async function create(user, { resourceId, startAt, endAt, title }, now = new Date()) {
  const start = new Date(startAt);
  const end = new Date(endAt);
  validateTimes(start, end, now);

  try {
    const reservation = await prisma.$transaction(async (tx) => {
      const resource = await tx.resource.findUnique({ where: { id: resourceId }, select: { status: true } });
      if (!resource) throw httpError(404, 'RESOURCE_NOT_FOUND', 'Oda ya da masa bulunamadı.');
      if (resource.status !== 'AVAILABLE') {
        throw httpError(409, 'RESOURCE_UNAVAILABLE', 'Bu oda/masa bakımda ya da kullanım dışı; rezervasyon alınmıyor.');
      }

      // Sayım işlem içinde ama Serializable değil: aynı anda gelen istekler sınırı birkaç kayıt
      // aşabilir; sınırın amacı tek kişinin bütün kaynakları kapatmasını engellemektir.
      const upcoming = await tx.reservation.count({
        where: { userId: user.id, status: 'ACTIVE', endAt: { gt: now } },
      });
      if (upcoming >= config.RESERVATION_MAX_ACTIVE_PER_USER) {
        throw httpError(
          409,
          'RESERVATION_LIMIT_REACHED',
          `Aynı anda en fazla ${config.RESERVATION_MAX_ACTIVE_PER_USER} etkin rezervasyonunuz olabilir. Kullanmayacağınız bir rezervasyonu iptal edin.`
        );
      }

      const overlapping = await tx.reservation.count({
        where: { resourceId, status: 'ACTIVE', startAt: { lt: end }, endAt: { gt: start } },
      });
      if (overlapping > 0) throw conflict();

      return tx.reservation.create({
        data: { resourceId, userId: user.id, startAt: start, endAt: end, title: title ?? null },
        include: INCLUDE,
      });
    });
    return serialize(reservation);
  } catch (error) {
    if (isOverlapViolation(error)) throw conflict();
    throw error;
  }
}

const MY_LIST_LIMIT = 200;
const LIST_LIMIT = 500;

async function listMine(userId, { scope = 'upcoming' } = {}, now = new Date()) {
  const upcoming = scope === 'upcoming';
  const reservations = await prisma.reservation.findMany({
    where: upcoming
      ? { userId, status: 'ACTIVE', endAt: { gt: now } }
      : { userId, OR: [{ endAt: { lte: now } }, { status: { not: 'ACTIVE' } }] },
    orderBy: [{ startAt: upcoming ? 'asc' : 'desc' }],
    take: MY_LIST_LIMIT + 1,
    include: INCLUDE,
  });
  return limitedList(reservations, MY_LIST_LIMIT, (reservation) => serialize(reservation));
}

// ADMIN listesi
async function listAll({ resourceId, userId, status, from, to } = {}) {
  const reservations = await prisma.reservation.findMany({
    where: {
      ...(resourceId ? { resourceId } : {}),
      ...(userId ? { userId } : {}),
      ...(status ? { status } : {}),
      ...(from ? { endAt: { gt: new Date(from) } } : {}),
      ...(to ? { startAt: { lt: new Date(to) } } : {}),
    },
    orderBy: [{ startAt: 'asc' }],
    take: LIST_LIMIT + 1,
    include: INCLUDE,
  });
  return limitedList(reservations, LIST_LIMIT, (reservation) => serialize(reservation, { withUser: true }));
}

// Takvim: verilen İstanbul gününde kaynaklar ve dolu aralıkları.
// Başkasının rezervasyonunda yalnızca saat aralığı görünür (kişi ve konu gizli);
// ADMIN için kişi de döner.
async function calendar(viewer, { date, type, resourceId }) {
  const dayStart = istanbulDayStart(date);
  const dayEnd = new Date(dayStart.getTime() + DAY_MS);

  const resources = await prisma.resource.findMany({
    where: { ...(type ? { type } : {}), ...(resourceId ? { id: resourceId } : {}) },
    orderBy: [{ type: 'asc' }, { name: 'asc' }],
    include: {
      reservations: {
        where: { status: 'ACTIVE', startAt: { lt: dayEnd }, endAt: { gt: dayStart } },
        orderBy: { startAt: 'asc' },
        include: { user: { select: { id: true, firstName: true, lastName: true } } },
      },
    },
  });
  if (resourceId && resources.length === 0) throw httpError(404, 'RESOURCE_NOT_FOUND', 'Oda ya da masa bulunamadı.');

  return {
    date,
    dayStart,
    dayEnd,
    resources: resources.map(({ reservations, ...resource }) => ({
      id: resource.id,
      name: resource.name,
      type: resource.type,
      capacity: resource.capacity,
      location: resource.location,
      equipment: resource.equipment ?? [],
      status: resource.status,
      slots: reservations.map((reservation) => {
        const mine = reservation.userId === viewer.id;
        return {
          id: reservation.id,
          startAt: reservation.startAt,
          endAt: reservation.endAt,
          isMine: mine,
          ...(mine || isAdmin(viewer) ? { title: reservation.title } : {}),
          ...(isAdmin(viewer) ? { user: reservation.user } : {}),
        };
      }),
    })),
  };
}

// Sahibi ya da ADMIN; yalnızca bitmemiş ACTIVE rezervasyon.
async function cancel(viewer, reservationId, { reason } = {}, now = new Date()) {
  const cancelled = await prisma.$transaction(async (tx) => {
    const reservation = await tx.reservation.findUnique({ where: { id: reservationId }, include: INCLUDE });
    // Başkasının rezervasyonu çalışana "yok" görünür (IDOR)
    if (!reservation || (reservation.userId !== viewer.id && !isAdmin(viewer))) throw notFound();

    const claimed = await tx.reservation.updateMany({
      where: { id: reservationId, status: 'ACTIVE', endAt: { gt: now } },
      data: { status: 'CANCELLED', cancelledAt: now, cancelledById: viewer.id, cancelReason: reason ?? null },
    });
    if (claimed.count !== 1) {
      throw httpError(409, 'NOT_CANCELLABLE', 'Yalnızca bitmemiş, etkin rezervasyonlar iptal edilebilir.');
    }

    await auditService.recordFor(tx, viewer, {
      action: auditService.AUDIT_ACTIONS.RESERVATION_CANCELLED,
      entityType: auditService.ENTITY_TYPES.RESERVATION,
      entityId: reservationId,
      metadata: {
        resourceId: reservation.resourceId,
        userId: reservation.userId,
        startAt: reservation.startAt,
        reason: reason ?? undefined,
      },
    });

    return tx.reservation.findUnique({ where: { id: reservationId }, include: INCLUDE });
  });

  if (cancelled.userId !== viewer.id) {
    notificationService.notifyLater(cancelled.userId, {
      type: notificationService.NOTIFICATION_TYPES.RESERVATION_CANCELLED,
      title: 'Rezervasyonunuz iptal edildi',
      body: `${cancelled.resource.name}, ${timeFormat.format(cancelled.startAt)}${reason ? `. Gerekçe: ${reason}` : ''}`,
      link: '/portal/reservations',
    });
  }

  return serialize(cancelled, { withUser: isAdmin(viewer) });
}

// Kullanım onayı (RES-04): başlangıçtan 15 dk önce açılır, bitişe kadar sürer. Tekrar çağrı zararsız.
async function checkIn(user, reservationId, now = new Date()) {
  const reservation = await prisma.reservation.findUnique({ where: { id: reservationId }, include: INCLUDE });
  if (!reservation || reservation.userId !== user.id) throw notFound();
  if (reservation.status !== 'ACTIVE') {
    throw httpError(409, 'NOT_ACTIVE', 'Bu rezervasyon iptal edilmiş.');
  }
  if (reservation.checkedInAt) return serialize(reservation);

  const opensAt = reservation.startAt.getTime() - config.RESERVATION_CHECK_IN_EARLY_MINUTES * MINUTE_MS;
  if (now.getTime() < opensAt || now >= reservation.endAt) {
    throw httpError(
      409,
      'CHECK_IN_NOT_OPEN',
      `Kullanım onayı başlangıçtan ${config.RESERVATION_CHECK_IN_EARLY_MINUTES} dakika önce açılır ve bitişte kapanır.`
    );
  }

  await prisma.reservation.updateMany({
    where: { id: reservationId, status: 'ACTIVE', checkedInAt: null },
    data: { checkedInAt: now },
  });
  const updated = await prisma.reservation.findUnique({ where: { id: reservationId }, include: INCLUDE });
  if (updated.status !== 'ACTIVE') throw httpError(409, 'NOT_ACTIVE', 'Bu rezervasyon iptal edilmiş.');
  return serialize(updated);
}

// RES-05: iCalendar (.ics). Metin alanları RFC 5545'e göre kaçışlanır, satırlar CRLF.
function icsEscape(value) {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

const icsTime = (date) => new Date(date).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

function buildIcs(reservation, now = new Date()) {
  const summary = reservation.title ? `${reservation.title} (${reservation.resource.name})` : reservation.resource.name;
  const location = [reservation.resource.name, reservation.resource.location].filter(Boolean).join(', ');
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Smart Office AOS//Rezervasyon//TR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${reservation.id}@smart-office-aos`,
    `DTSTAMP:${icsTime(now)}`,
    `DTSTART:${icsTime(reservation.startAt)}`,
    `DTEND:${icsTime(reservation.endAt)}`,
    `SUMMARY:${icsEscape(summary)}`,
    `LOCATION:${icsEscape(location)}`,
    `STATUS:${reservation.status === 'ACTIVE' ? 'CONFIRMED' : 'CANCELLED'}`,
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}

async function ics(viewer, reservationId) {
  const reservation = await prisma.reservation.findUnique({ where: { id: reservationId }, include: INCLUDE });
  if (!reservation || (reservation.userId !== viewer.id && !isAdmin(viewer))) throw notFound();
  return buildIcs(reservation);
}

module.exports = {
  create,
  listMine,
  listAll,
  calendar,
  cancel,
  checkIn,
  ics,
  buildIcs,
  isOverlapViolation,
  serialize,
  INCLUDE,
};
