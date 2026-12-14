// Ziyaretçi kiosk'u (Hafta 4, KSK-01…04, KSK-06, PRV-01).
// Kiosk herkese açık bir cihazdır: yanıtlar en az bilgiyle döner, başka kişilerin kaydı
// listelenmez ve kiosk hiçbir zaman giriş kaydı OLUŞTURMAZ (K4).
const prisma = require('../config/prisma');
const auditService = require('./auditService');
const qrTokenService = require('./qrTokenService');
const notificationService = require('./notificationService');

const HOST_SEARCH_MIN = 2;
const HOST_SEARCH_LIMIT = 10;

function httpError(statusCode, code, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

// "Ayşe Demir" -> "Ayşe D." (kiosk ekranında soyadın tamamı gösterilmez)
function shortName(fullName) {
  const parts = String(fullName ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) return parts[0] ?? '';
  const last = parts.pop();
  return `${parts.join(' ')} ${last.charAt(0).toLocaleUpperCase('tr-TR')}.`;
}

async function currentNotices(db = prisma) {
  const [kvkk, isg] = await Promise.all(
    ['KVKK', 'ISG'].map((type) =>
      db.noticeVersion.findFirst({
        where: { type },
        orderBy: [{ publishedAt: 'desc' }, { version: 'desc' }],
        select: { id: true, type: true, version: true, title: true, body: true, publishedAt: true },
      })
    )
  );
  if (!kvkk || !isg) {
    throw httpError(503, 'NOTICE_MISSING', 'Bilgilendirme metinleri yüklenmemiş. Lütfen resepsiyona başvurun.');
  }
  return { kvkk, isg };
}

// Ev sahibi araması: yalnızca kimlik (seçim için), ad soyad ve departman (KSK-04).
async function searchHosts(search) {
  const term = String(search ?? '').trim();
  if (term.length < HOST_SEARCH_MIN) return [];

  const words = term.split(/\s+/).slice(0, 3);
  const users = await prisma.user.findMany({
    where: {
      status: 'ACTIVE',
      AND: words.map((word) => ({
        OR: [
          { firstName: { contains: word, mode: 'insensitive' } },
          { lastName: { contains: word, mode: 'insensitive' } },
        ],
      })),
    },
    orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
    take: HOST_SEARCH_LIMIT,
    select: { id: true, firstName: true, lastName: true, department: { select: { name: true } } },
  });

  return users.map((user) => ({
    id: user.id,
    name: `${user.firstName} ${user.lastName}`.trim(),
    department: user.department?.name ?? null,
  }));
}

// Davetsiz kayıt + iki onay (KVKK, İSG). Onaylar ekranda gösterilen güncel sürüme verilmiş olmalı.
async function createWalkIn(input, kiosk) {
  const { visitorName, visitorCompany, visitorPhone, hostId, purpose, consents } = input;

  const created = await prisma.$transaction(async (tx) => {
    const notices = await currentNotices(tx);
    if (consents.kvkkVersionId !== notices.kvkk.id || consents.isgVersionId !== notices.isg.id) {
      throw httpError(
        409,
        'NOTICE_OUTDATED',
        'Bilgilendirme metni güncellendi. Lütfen yeni metni okuyup tekrar onaylayın.'
      );
    }

    const host = await tx.user.findUnique({
      where: { id: hostId },
      select: { id: true, firstName: true, lastName: true, status: true },
    });
    if (!host || host.status !== 'ACTIVE') {
      throw httpError(400, 'INVALID_HOST', 'Seçilen kişi bulunamadı. Lütfen resepsiyona başvurun.');
    }

    const now = new Date();
    const visitor = await tx.visitor.create({
      data: {
        fullName: visitorName,
        company: visitorCompany || null,
        phone: visitorPhone || null,
      },
    });
    const visit = await tx.visit.create({
      data: {
        visitorId: visitor.id,
        hostId: host.id,
        purpose,
        // Resepsiyondaki davetsiz kayıtla aynı: giriş resepsiyonda yapılır, yapılmazsa
        // süre dolumu görevi kaydı 30 dk sonra EXPIRED yapar (#88).
        scheduledStart: now,
        scheduledEnd: now,
        source: 'WALK_IN',
        status: 'PLANNED',
      },
    });

    await tx.visitorConsent.createMany({
      data: [notices.kvkk, notices.isg].map((notice) => ({
        visitorId: visitor.id,
        visitId: visit.id,
        noticeVersionId: notice.id,
        source: 'KIOSK',
        kioskDeviceId: kiosk.id,
        acceptedAt: now,
      })),
    });

    // Kiosk'ta işlemi yapan bir kullanıcı yok: aktör boş, cihaz metadata'da (AUD-01)
    await auditService.record(tx, {
      actorId: null,
      action: auditService.AUDIT_ACTIONS.KIOSK_WALK_IN_CREATED,
      entityType: auditService.ENTITY_TYPES.VISIT,
      entityId: visit.id,
      metadata: {
        kioskDeviceId: kiosk.id,
        kioskName: kiosk.name,
        visitorId: visitor.id,
        hostId: host.id,
        kvkkVersion: notices.kvkk.version,
        isgVersion: notices.isg.version,
      },
    });

    return { visit, visitor, host };
  });

  try {
    notificationService.notifyLater(created.host.id, {
      type: notificationService.NOTIFICATION_TYPES.WALK_IN_ARRIVED,
      title: 'Davetsiz ziyaretçiniz var',
      // Ad yazılmaz (güvenlik taraması M3); ziyaret kaydında görünür.
      body: "Bir ziyaretçi kiosk'tan kayıt oldu, resepsiyonda bekliyor.",
      link: '/portal/invitations',
    });
  } catch (error) {
    console.error('Bildirim kuyruğa alınamadı:', error.code || error.name);
  }

  return {
    hostName: shortName(`${created.host.firstName} ${created.host.lastName}`),
    createdAt: created.visit.createdAt,
  };
}

// Davet sorgusu: QR tüketilmez, ziyaret durumu değişmez, tarama kaydı yazılmaz (KSK-03, K4).
// Kullanılamayacak her QR için aynı yanıt (ayrıntı sızdırmaz).
async function lookupInvitation(qr, now = new Date()) {
  const token = await qrTokenService.peek(qr);
  const usable =
    token &&
    token.type === 'CHECK_IN' &&
    token.status === 'ACTIVE' &&
    token.visit.status === 'PLANNED' &&
    token.validUntil > now;

  if (!usable) {
    throw httpError(404, 'INVITATION_NOT_FOUND', 'Davet bulunamadı. Lütfen resepsiyona başvurun.');
  }

  const { visit } = token;
  return {
    visitorName: shortName(visit.visitor.fullName),
    hostName: shortName(`${visit.host.firstName} ${visit.host.lastName}`),
    scheduledStart: visit.scheduledStart,
    scheduledEnd: visit.scheduledEnd,
    tooEarly: token.validFrom > now,
  };
}

module.exports = { shortName, currentNotices, searchHosts, createWalkIn, lookupInvitation };
