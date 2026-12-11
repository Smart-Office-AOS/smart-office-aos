// Uygulama içi bildirimler (Hafta 4, NTF-01 / NTF-04).
// İş kaydından BAĞIMSIZDIR: iş işleminin transaction'ı bittikten sonra çağrılır, hata
// fırlatmaz ve yazılamazsa birkaç kez tekrar dener. Bildirim kaybolsa da iş işlemi geçerlidir.
// Anlık iletim (Socket.IO) ve FCM sonraki haftalarda; istemci şimdilik periyodik sorgular (K11).
const prisma = require('../config/prisma');

const NOTIFICATION_TYPES = Object.freeze({
  WALK_IN_ARRIVED: 'WALK_IN_ARRIVED',
  VISITOR_CHECKED_IN: 'VISITOR_CHECKED_IN',
  LEAVE_REQUESTED: 'LEAVE_REQUESTED',
  LEAVE_DECIDED: 'LEAVE_DECIDED',
  CORRECTION_REQUESTED: 'CORRECTION_REQUESTED',
  CORRECTION_DECIDED: 'CORRECTION_DECIDED',
  ATTENDANCE_REVIEW_DECIDED: 'ATTENDANCE_REVIEW_DECIDED',
  RESERVATION_CANCELLED: 'RESERVATION_CANCELLED',
  PARCEL_ARRIVED: 'PARCEL_ARRIVED',
  EMERGENCY_STARTED: 'EMERGENCY_STARTED',
  EMERGENCY_ENDED: 'EMERGENCY_ENDED',
  DATA_REQUEST_CREATED: 'DATA_REQUEST_CREATED',
  DATA_REQUEST_DECIDED: 'DATA_REQUEST_DECIDED',
});

const RETRY_DELAYS_MS = [200, 1000];
const TITLE_MAX = 120;
const BODY_MAX = 500;

function httpError(statusCode, code, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function toRow(userId, { type, title, body, link }) {
  if (!NOTIFICATION_TYPES[type]) throw new Error(`Bilinmeyen bildirim türü: ${type}`);
  return {
    userId,
    type,
    title: String(title).slice(0, TITLE_MAX),
    body: String(body ?? '').slice(0, BODY_MAX),
    link: link ?? null,
  };
}

// Bir ya da birden çok kullanıcıya bildirim yazar. ASLA hata fırlatmaz; yazılan sayıyı döner.
async function notify(userIds, notification, { db = prisma, logger = console, delays = RETRY_DELAYS_MS } = {}) {
  const ids = [...new Set([].concat(userIds).filter(Boolean))];
  if (ids.length === 0) return 0;

  let rows;
  try {
    rows = ids.map((id) => toRow(id, notification));
  } catch (error) {
    logger.error('Bildirim oluşturulamadı:', error.code || error.name);
    return 0;
  }

  for (let attempt = 0; ; attempt += 1) {
    try {
      const result = await db.notification.createMany({ data: rows });
      return result.count;
    } catch (error) {
      if (attempt >= delays.length) {
        // Kişisel veri yazmadan yalnızca tür ve hata
        // Prisma mesajı satır verisini (başlık, gövde) içerebilir; yalnızca kod yazılır (#150)
        logger.error('Bildirim yazılamadı:', { type: notification.type, error: error.code || error.name });
        return 0;
      }
      await wait(delays[attempt]);
    }
  }
}

// İsteği bekletmeden arka planda gönderir (yanıt süresi bildirim yüzünden uzamasın).
function notifyLater(userIds, notification, options) {
  setImmediate(() => {
    notify(userIds, notification, options).catch(() => {});
  });
}

async function listForUser(userId, { page = 1, limit = 20, unread = false } = {}) {
  const where = { userId, ...(unread ? { readAt: null } : {}) };
  const [items, total, unreadCount] = await prisma.$transaction([
    prisma.notification.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
      select: { id: true, type: true, title: true, body: true, link: true, readAt: true, createdAt: true },
    }),
    prisma.notification.count({ where }),
    prisma.notification.count({ where: { userId, readAt: null } }),
  ]);

  return {
    data: items,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    unreadCount,
  };
}

function unreadCount(userId) {
  return prisma.notification.count({ where: { userId, readAt: null } });
}

// Başkasının bildirimi yokmuş gibi davranılır (SEC-02).
async function markRead(userId, notificationId) {
  const result = await prisma.notification.updateMany({
    where: { id: notificationId, userId, readAt: null },
    data: { readAt: new Date() },
  });
  if (result.count === 0) {
    const exists = await prisma.notification.findFirst({ where: { id: notificationId, userId }, select: { id: true } });
    if (!exists) throw httpError(404, 'NOTIFICATION_NOT_FOUND', 'Bildirim bulunamadı.');
  }
  return prisma.notification.findUnique({
    where: { id: notificationId },
    select: { id: true, type: true, title: true, body: true, link: true, readAt: true, createdAt: true },
  });
}

async function markAllRead(userId) {
  const result = await prisma.notification.updateMany({
    where: { userId, readAt: null },
    data: { readAt: new Date() },
  });
  return result.count;
}

module.exports = {
  NOTIFICATION_TYPES,
  notify,
  notifyLater,
  listForUser,
  unreadCount,
  markRead,
  markAllRead,
};
