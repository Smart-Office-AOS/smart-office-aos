// Saklama ve anonimleştirme (Hafta 7, K23 / K24).
// Denetim kaydı hiçbir zaman silinmez. Ziyaret kayıtları silinmez, yalnızca ziyaretçinin
// kimliğini belirleyen alanlar (ad, e-posta, telefon) anonimleşir; böylece raporlardaki sayılar değişmez.
const crypto = require('crypto');
const { Prisma } = require('@prisma/client');
const prisma = require('../config/prisma');
const auditService = require('./auditService');
const { RETENTION_DAYS } = require('../config/retention');

const { AUDIT_ACTIONS, ENTITY_TYPES } = auditService;

const DAY_MS = 24 * 60 * 60 * 1000;
const BATCH_SIZE = 500;
const ANONYMOUS_NAME = 'Anonim ziyaretçi';
// Ziyaret hâlâ sürüyor ya da gerçekleşebilir: ziyaretçi anonimleştirilmez.
const OPEN_VISIT_STATUSES = ['PLANNED', 'CHECKED_IN'];

const anonymizedFields = (now) => ({
  fullName: ANONYMOUS_NAME,
  email: null,
  phone: null,
  anonymizedAt: now,
});

// Tek ziyaretçiyi anonimleştirir. KVKK silme talebi (#144) de bunu kullanır.
// Zaten anonimleşmişse bir şey yapmaz ve false döner.
async function anonymizeVisitor(tx, visitorId, now = new Date()) {
  const result = await tx.visitor.updateMany({
    where: { id: visitorId, anonymizedAt: null },
    data: anonymizedFields(now),
  });
  return result.count === 1;
}

// KVKK silme talebi için aynı kişiye ait ziyaretçi kayıtları (güvenlik taraması M2). Her davet ve
// davetsiz kayıt yeni bir ziyaretçi satırı açtığı için aynı kişi birden çok satırda olabilir. Seçilen
// kayıtla aynı e-postayı (büyük-küçük harf farkı gözetmeden) ya da aynı telefonu taşıyan, henüz
// anonimleşmemiş kayıtlar döner; seçilen kayıt her zaman listededir.
async function findMatchingVisitorIds(tx, visitorId) {
  const visitor = await tx.visitor.findUnique({
    where: { id: visitorId },
    select: { id: true, email: true, phone: true },
  });
  if (!visitor) return [];

  const email = visitor.email?.trim();
  const phone = visitor.phone?.trim();
  const or = [];
  if (email) or.push({ email: { equals: email, mode: 'insensitive' } });
  if (phone) or.push({ phone });
  if (or.length === 0) return [visitor.id];

  const matches = await tx.visitor.findMany({
    where: { anonymizedAt: null, OR: or },
    select: { id: true },
  });
  return [...new Set([visitor.id, ...matches.map((match) => match.id)])];
}

// Zorunlu serbest metin alanlarına silmede yazılan değer.
const ERASED_TEXT = 'Silindi (KVKK talebi)';

// KVKK silme talebi (#144): pasif çalışan hesabını anonimleştirir. Hesap önce pasife alınmış olmalıdır
// (son ADMIN ve departman yöneticiliği kuralları o adımda işler). Devam, izin ve rezervasyon kayıtları
// kalır, ama artık kimseyle eşleşmez. Oturumlar, hesap bağlantıları, bildirimler ve giriş denemeleri silinir.
// Kayıtlardaki serbest metin alanları (izin açıklaması, rezervasyon başlığı, kargo notu gibi) ad ve
// ayrıntı taşıyabildiği için boşaltılır (güvenlik taraması M9); tarih, süre ve durum alanları kalır.
async function anonymizeUser(tx, userId) {
  const user = await tx.user.findUnique({ where: { id: userId }, select: { id: true, email: true } });
  if (!user) return false;

  await tx.user.update({
    where: { id: userId },
    data: {
      firstName: 'Anonim',
      lastName: 'Çalışan',
      email: `anonim-${userId}@anonim.invalid`,
      phone: null,
      emailVerifiedAt: null,
      // bcrypt biçiminde olmayan değer hiçbir parolayla eşleşmez.
      passwordHash: `!anonim-${crypto.randomBytes(16).toString('hex')}`,
    },
  });

  await tx.leaveRequest.updateMany({ where: { userId }, data: { description: null, decisionNote: null } });
  await tx.reservation.updateMany({ where: { userId }, data: { title: null, cancelReason: null } });
  await tx.attendanceRecord.updateMany({ where: { userId }, data: { reviewNote: null } });
  await tx.attendanceCorrection.updateMany({
    where: { requesterId: userId },
    data: { reason: ERASED_TEXT, decisionNote: null },
  });
  await tx.parcel.updateMany({
    where: { recipientId: userId },
    data: { description: null, note: null, trackingNumber: null },
  });
  // Teslim edilmiş kargoda teslim alan kişi zorunludur (veritabanı kısıtı); ad yerine işaret yazılır.
  await tx.parcel.updateMany({
    where: { recipientId: userId, deliveredToName: { not: null } },
    data: { deliveredToName: ERASED_TEXT },
  });
  await tx.dataRequest.updateMany({ where: { userId }, data: { description: ERASED_TEXT } });

  await tx.session.deleteMany({ where: { userId } });
  await tx.accountToken.deleteMany({ where: { userId } });
  await tx.notification.deleteMany({ where: { userId } });
  await tx.loginAttempt.deleteMany({ where: { OR: [{ userId }, { email: user.email }] } });
  return true;
}

// Açık ziyareti olmayan ve son ziyareti (çıkış, yoksa planlanan bitiş) kesim tarihinden önce
// bitmiş ziyaretçiler. Hiç ziyareti olmayan kayıtlar oluşturulma tarihine göre değerlendirilir.
async function findExpiredVisitorIds(tx, cutoff, limit) {
  const rows = await tx.$queryRaw`
    SELECT v."id"
    FROM "visitors" v
    WHERE v."anonymizedAt" IS NULL
      AND v."createdAt" < ${cutoff}
      AND NOT EXISTS (
        SELECT 1 FROM "visits" x
        WHERE x."visitorId" = v."id"
          AND (
            x."status"::text IN (${Prisma.join(OPEN_VISIT_STATUSES)})
            OR COALESCE(x."checkedOutAt", x."scheduledEnd") >= ${cutoff}
          )
      )
    ORDER BY v."createdAt"
    LIMIT ${limit}`;
  return rows.map((row) => row.id);
}

async function anonymizeExpiredVisitors({ now, days }) {
  const cutoff = new Date(now.getTime() - days * DAY_MS);
  let total = 0;

  for (;;) {
    const ids = await findExpiredVisitorIds(prisma, cutoff, BATCH_SIZE);
    if (ids.length === 0) break;

    const result = await prisma.visitor.updateMany({
      where: { id: { in: ids }, anonymizedAt: null },
      data: anonymizedFields(now),
    });
    total += result.count;

    if (ids.length < BATCH_SIZE) break;
  }

  return total;
}

// Tüm saklama kurallarını uygular. Idempotent: ikinci çalışma değişiklik yapmaz ve denetim yazmaz.
// Değişiklik olduysa işlemi yapan kişi boş (sistem) olarak RETENTION_APPLIED yazılır; kişisel veri içermez.
async function applyRetention({ now = new Date(), days = RETENTION_DAYS } = {}) {
  const before = (d) => new Date(now.getTime() - d * DAY_MS);

  const visitors = await anonymizeExpiredVisitors({ now, days: days.visitor });

  const loginAttempts = await prisma.loginAttempt.deleteMany({
    where: { createdAt: { lt: before(days.loginAttempt) } },
  });

  const notifications = await prisma.notification.deleteMany({
    where: { readAt: { lt: before(days.notification) } },
  });

  const sessionCutoff = before(days.session);
  const sessions = await prisma.session.deleteMany({
    where: {
      OR: [{ revokedAt: { lt: sessionCutoff } }, { expiresAt: { lt: sessionCutoff } }],
    },
  });

  const accountTokens = await prisma.accountToken.deleteMany({
    where: {
      OR: [{ usedAt: { lt: sessionCutoff } }, { expiresAt: { lt: sessionCutoff } }],
    },
  });

  const result = {
    visitors,
    loginAttempts: loginAttempts.count,
    notifications: notifications.count,
    sessions: sessions.count,
    accountTokens: accountTokens.count,
  };

  const changed = Object.values(result).some((count) => count > 0);

  if (changed) {
    await auditService.record(prisma, {
      actorId: null,
      action: AUDIT_ACTIONS.RETENTION_APPLIED,
      entityType: ENTITY_TYPES.RETENTION,
      entityId: null,
      metadata: { ...result, days: { ...days } },
    });
  }

  return { ...result, changed };
}

module.exports = {
  ERASED_TEXT,
  findMatchingVisitorIds,
  ANONYMOUS_NAME,
  OPEN_VISIT_STATUSES,
  anonymizeVisitor,
  anonymizeUser,
  applyRetention,
};
