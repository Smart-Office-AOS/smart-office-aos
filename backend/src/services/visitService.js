
const { Prisma } = require('@prisma/client');
const prisma = require('../config/prisma');
const qrTokenService = require('./qrTokenService');
const auditService = require('./auditService');
const mailService = require('./mailService');
const notificationService = require('./notificationService');
const {
  VISIT_MAX_DAYS_AHEAD,
  VISIT_MAX_DURATION_HOURS,
  INVITATION_MAX_RESENDS,
  INVITATION_DAILY_LIMIT,
} = require('../config/visits');

const MAX_TX_RETRIES = 3;

const TRANSITIONS = {
  CHECK_IN: {
    from: 'PLANNED',
    to: 'CHECKED_IN',
    timestampField: 'checkedInAt',
    scanType: 'CHECK_IN',
  },
  CHECK_OUT: {
    from: 'CHECKED_IN',
    to: 'CHECKED_OUT',
    timestampField: 'checkedOutAt',
    scanType: 'CHECK_OUT',
  },
};

const VISIT_INCLUDE = {
  visitor: true,
  host: {
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      departmentId: true,
    },
  },
  invitation: true,
};

function httpError(statusCode, code, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

function invalidState(
  message = 'Ziyaret mevcut durumundan bu işleme geçirilemez.'
) {
  return httpError(409, 'INVALID_STATE', message);
}

async function runSerializable(work) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await prisma.$transaction(work, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      });
    } catch (error) {
      if (error.code !== 'P2034') {
        throw error;
      }

      if (attempt >= MAX_TX_RETRIES) {
        throw httpError(
          409,
          'TRANSACTION_CONFLICT',
          'İşlem çakıştı, lütfen tekrar deneyin.'
        );
      }
    }
  }
}

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

function audit(tx, actor, action, entityId, metadata) {
  if (!actor || !actor.id) {
    return Promise.resolve(null);
  }

  return auditService.recordFor(tx, actor, {
    action,
    entityType: auditService.ENTITY_TYPES.VISIT,
    entityId,
    metadata,
  });
}

async function visitScope(viewer, db = prisma) {
  if (!viewer || !viewer.id) {
    throw httpError(401, 'UNAUTHENTICATED', 'Oturum gerekli.');
  }

  const roles = viewer.roles || [];

  if (roles.includes('ADMIN') || roles.includes('RECEPTION')) {
    return {};
  }

  // Yönetici önce kontrol edilir: EMPLOYEE rolü de olan yönetici departmanını görmeye
  // devam eder. Kendi ev sahibi olduğu ziyaretler her durumda kapsamdadır (departman
  // atanmamış yönetici kendi davetlerini görebilsin).
  if (roles.includes('DEPT_MANAGER')) {
    const departments = await db.department.findMany({
      where: { managerId: viewer.id },
      select: { id: true },
    });

    const departmentIds = departments.map(
      (department) => department.id
    );

    return {
      OR: [
        { hostId: viewer.id },
        { host: { departmentId: { in: departmentIds } } },
      ],
    };
  }

  if (roles.includes('EMPLOYEE')) {
    return { hostId: viewer.id };
  }

  throw httpError(
    403,
    'FORBIDDEN',
    'Bu işlem için yetkiniz bulunmuyor.'
  );
}

// Bildirim, iş işlemi tamamlandıktan sonra gönderilir; burada oluşan hiçbir hata
// işlemin sonucunu değiştirmez (NTF-04).
function safeNotify(send) {
  try {
    send();
  } catch (error) {
    console.error('Bildirim kuyruğa alınamadı:', error.code || error.name);
  }
}

const ISTANBUL_TIME = new Intl.DateTimeFormat('tr-TR', {
  timeZone: 'Europe/Istanbul',
  hour: '2-digit',
  minute: '2-digit',
});

// Bildirim metinlerine ziyaretçinin adı yazılmaz (güvenlik taraması M3): bildirim KVKK silmesinde
// anonimleşmez ve ev sahibinin erişim dökümüne girer. Ad, bağlantıdaki ziyaret kaydında görünür ve
// silmede orada anonimleşir.
// Ev sahibine bildirim (iş işleminden sonra, arka planda; NTF-04)
function notifyHostCheckedIn(visit) {
  if (!visit?.hostId) return;
  const time = visit.scheduledStart ? ISTANBUL_TIME.format(new Date(visit.scheduledStart)) : null;
  safeNotify(() => notificationService.notifyLater(visit.hostId, {
    type: notificationService.NOTIFICATION_TYPES.VISITOR_CHECKED_IN,
    title: 'Ziyaretçiniz geldi',
    body: time ? `Saat ${time} için davet ettiğiniz ziyaretçi giriş yaptı.` : 'Ziyaretçiniz giriş yaptı.',
    link: '/portal/invitations',
  }));
}

function notifyHostWalkIn(visit) {
  if (!visit?.hostId) return;
  safeNotify(() => notificationService.notifyLater(visit.hostId, {
    type: notificationService.NOTIFICATION_TYPES.WALK_IN_ARRIVED,
    title: 'Davetsiz ziyaretçiniz var',
    body:
      visit.status === 'CHECKED_IN'
        ? 'Bir ziyaretçi sizi ziyarete geldi ve içeri alındı.'
        : 'Bir ziyaretçi sizi ziyarete geldi, resepsiyonda bekliyor.',
    link: '/portal/invitations',
  }));
}

function hostFullName(host) {
  return `${host.firstName} ${host.lastName}`.trim();
}

function invitationEmailDetails(visit, qrTokens) {
  return {
    invitationId: visit.invitation.id,
    visitorName: visit.visitor.fullName,
    visitorEmail: visit.visitor.email,
    hostName: hostFullName(visit.host),
    purpose: visit.purpose,
    scheduledStart: visit.scheduledStart,
    scheduledEnd: visit.scheduledEnd,
    checkInQr: qrTokens.checkIn.qr,
    checkOutQr: qrTokens.checkOut.qr,
  };
}

async function createVisit(input, actor) {
  const {
    visitorName,
    visitorEmail,
    visitorPhone,
    visitorCompany,
    hostId,
    purpose,
    scheduledStart,
    scheduledEnd,
  } = input;

  if (!visitorName || !visitorEmail || !hostId || !purpose) {
    throw httpError(
      400,
      'INVALID_VISIT',
      'Ziyaretçi, e-posta, ev sahibi ve amaç zorunludur.'
    );
  }

  const start = new Date(scheduledStart);
  const end = new Date(scheduledEnd);
  const now = new Date();

  if (
    Number.isNaN(start.getTime()) ||
    Number.isNaN(end.getTime()) ||
    start <= now ||
    end <= now ||
    end <= start
  ) {
    throw httpError(
      400,
      'INVALID_SCHEDULE',
      'Ziyaret tarihleri geçersiz veya geçmişte olamaz.'
    );
  }

  if (start.getTime() - now.getTime() > VISIT_MAX_DAYS_AHEAD * DAY_MS) {
    throw httpError(
      400,
      'VISIT_TOO_FAR_AHEAD',
      `Ziyaret en fazla ${VISIT_MAX_DAYS_AHEAD} gün sonrası için planlanabilir.`
    );
  }

  if (end.getTime() - start.getTime() > VISIT_MAX_DURATION_HOURS * HOUR_MS) {
    throw httpError(
      400,
      'VISIT_TOO_LONG',
      `Bir ziyaret en fazla ${VISIT_MAX_DURATION_HOURS} saat sürebilir.`
    );
  }

  let delivery;

  const result = await prisma.$transaction(async (tx) => {
    const host = await tx.user.findUnique({
      where: { id: hostId },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        status: true,
      },
    });

    if (!host || host.status !== 'ACTIVE') {
      throw httpError(
        400,
        'INVALID_HOST',
        'Aktif ev sahibi kullanıcı bulunamadı.'
      );
    }

    // Sayım işlem içinde ama Serializable değil: aynı anda gelen birkaç istek sınırı birkaç davet
    // aşabilir. Kısa süreli patlamayı zaten 15 dakikalık sınır (visitRoutes.js) keser.
    const createdToday = await tx.visit.count({
      where: {
        hostId,
        source: 'INVITED',
        createdAt: { gte: new Date(now.getTime() - DAY_MS) },
      },
    });

    if (createdToday >= INVITATION_DAILY_LIMIT) {
      throw httpError(
        429,
        'DAILY_INVITATION_LIMIT',
        `Son 24 saatte en fazla ${INVITATION_DAILY_LIMIT} davet oluşturulabilir.`
      );
    }

    const visitor = await tx.visitor.create({
      data: {
        fullName: visitorName.trim(),
        email: visitorEmail.trim().toLowerCase(),
        phone: visitorPhone || null,
        company: visitorCompany || null,
      },
    });

    const visit = await tx.visit.create({
      data: {
        visitorId: visitor.id,
        hostId,
        purpose: purpose.trim(),
        scheduledStart: start,
        scheduledEnd: end,
        source: 'INVITED',
        status: 'PLANNED',
      },
    });

    const invitation = await tx.invitation.create({
      data: {
        visitId: visit.id,
        status: 'PENDING',
      },
    });

    const qrTokens = await qrTokenService.generateForVisit({
      visitId: visit.id,
      scheduledStart: start,
      scheduledEnd: end,
      db: tx,
    });

    const completeVisit = await tx.visit.findUnique({
      where: { id: visit.id },
      include: VISIT_INCLUDE,
    });

    await audit(tx, actor, 'VISIT_CREATED', visit.id, {
      visitorId: visitor.id,
      hostId,
      invitationId: invitation.id,
      scheduledStart: start,
      scheduledEnd: end,
    });

    delivery = invitationEmailDetails(completeVisit, qrTokens);

    return {
      ...completeVisit,
      qrCodes: {
        checkIn: qrTokens.checkIn.qr,
        checkOut: qrTokens.checkOut.qr,
      },
    };
  });

  mailService.queueInvitationDelivery(delivery);

  return result;
}

/**
 * Resepsiyonda davetsiz ziyaretçi kaydı oluşturur.
 * İsteğe bağlı olarak ziyaretçiyi doğrudan CHECKED_IN durumuna alır.
 */
async function createWalkIn(input, actor) {
  const {
    visitorName,
    visitorEmail,
    visitorPhone,
    visitorCompany,
    hostId,
    purpose,
    immediateCheckIn = false,
  } = input || {};

  if (typeof visitorName !== 'string' || !visitorName.trim()) {
    throw httpError(
      400,
      'VISITOR_NAME_REQUIRED',
      'Ziyaretçi adı zorunludur.'
    );
  }

  if (typeof hostId !== 'string' || !hostId.trim()) {
    throw httpError(
      400,
      'HOST_REQUIRED',
      'Ev sahibi çalışan zorunludur.'
    );
  }

  if (typeof purpose !== 'string' || !purpose.trim()) {
    throw httpError(
      400,
      'PURPOSE_REQUIRED',
      'Ziyaret amacı zorunludur.'
    );
  }

  if (typeof immediateCheckIn !== 'boolean') {
    throw httpError(
      400,
      'INVALID_IMMEDIATE_CHECK_IN',
      'Doğrudan giriş alanı true veya false olmalıdır.'
    );
  }

  const created = await runSerializable(async (tx) => {
    const host = await tx.user.findUnique({
      where: { id: hostId },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        status: true,
      },
    });

    if (!host || host.status !== 'ACTIVE') {
      throw httpError(
        400,
        'INVALID_HOST',
        'Aktif ev sahibi kullanıcı bulunamadı.'
      );
    }

    const now = new Date();

    const visitor = await tx.visitor.create({
      data: {
        fullName: visitorName.trim(),
        email:
          typeof visitorEmail === 'string' && visitorEmail.trim()
            ? visitorEmail.trim().toLowerCase()
            : null,
        phone:
          typeof visitorPhone === 'string' && visitorPhone.trim()
            ? visitorPhone.trim()
            : null,
        company:
          typeof visitorCompany === 'string' && visitorCompany.trim()
            ? visitorCompany.trim()
            : null,
      },
    });

    const visit = await tx.visit.create({
      data: {
        visitorId: visitor.id,
        hostId: host.id,
        purpose: purpose.trim(),
        scheduledStart: now,
        scheduledEnd: now,
        source: 'WALK_IN',
        status: immediateCheckIn ? 'CHECKED_IN' : 'PLANNED',
        checkedInAt: immediateCheckIn ? now : null,
      },
    });

    await audit(tx, actor, 'WALK_IN_CREATED', visit.id, {
      visitorId: visitor.id,
      hostId: host.id,
      immediateCheckIn,
      status: visit.status,
    });

    return tx.visit.findUnique({
      where: { id: visit.id },
      include: VISIT_INCLUDE,
    });
  });

  notifyHostWalkIn(created);
  return created;
}

async function listVisits(
  { page = 1, limit = 20, search, status, from, to } = {},
  viewer
) {
  const scope = await visitScope(viewer);
  // Kapsam AND altında tutulur: aramanın OR koşulu kapsamın OR'unu ezmesin.
  const where = { AND: [scope] };

  if (status) {
    where.status = status;
  }

  if (from || to) {
    where.scheduledStart = {};

    if (from) where.scheduledStart.gte = new Date(from);
    if (to) where.scheduledStart.lte = new Date(to);
  }

  if (search) {
    where.OR = [
      {
        visitor: {
          fullName: {
            contains: search,
            mode: 'insensitive',
          },
        },
      },
      {
        visitor: {
          email: {
            contains: search,
            mode: 'insensitive',
          },
        },
      },
      {
        purpose: {
          contains: search,
          mode: 'insensitive',
        },
      },
      {
        host: {
          firstName: {
            contains: search,
            mode: 'insensitive',
          },
        },
      },
      {
        host: {
          lastName: {
            contains: search,
            mode: 'insensitive',
          },
        },
      },
    ];
  }

  const [visits, total] = await prisma.$transaction([
    prisma.visit.findMany({
      where,
      include: VISIT_INCLUDE,
      orderBy: [
        { scheduledStart: 'desc' },
        { id: 'desc' },
      ],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.visit.count({ where }),
  ]);

  return {
    data: visits,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

async function getVisitById(visitId, viewer) {
  const scope = await visitScope(viewer);

  const visit = await prisma.visit.findFirst({
    where: {
      id: visitId,
      ...scope,
    },
    include: {
      ...VISIT_INCLUDE,
      qrTokens: {
        select: {
          id: true,
          type: true,
          status: true,
          validFrom: true,
          validUntil: true,
          usedAt: true,
          revokedAt: true,
          createdAt: true,
          scanLogs: {
            select: {
              id: true,
              scannedById: true,
              scanType: true,
              result: true,
              reason: true,
              ipAddress: true,
              createdAt: true,
            },
            orderBy: {
              createdAt: 'desc',
            },
          },
        },
      },
    },
  });

  if (!visit) {
    throw httpError(
      404,
      'VISIT_NOT_FOUND',
      'Ziyaret bulunamadı.'
    );
  }

  // Tarama geçmişindeki IP adresi (resepsiyon ya da kiosk cihazı) yalnızca ADMIN ve resepsiyona
  // gösterilir; ev sahibi ve departman yöneticisi için boş döner (elle inceleme, veri en azlığı).
  const roles = viewer?.roles || [];
  if (!roles.includes('ADMIN') && !roles.includes('RECEPTION')) {
    for (const token of visit.qrTokens ?? []) {
      for (const log of token.scanLogs ?? []) log.ipAddress = null;
    }
  }

  return visit;
}

async function logInvalidState({
  tokenId,
  scannedById,
  scanType,
  ipAddress,
}) {
  try {
    await prisma.qrScanLog.create({
      data: {
        qrTokenId: tokenId,
        scannedById,
        scanType,
        result: 'REJECTED_INVALID_STATE',
        reason: 'INVALID_STATE',
        ipAddress,
      },
    });
  } catch (error) {
    // Log hatası asıl işlem hatasını değiştirmemelidir.
  }
}

async function processQrTransition({
  qr,
  scanType,
  scannedById = null,
  ipAddress = null,
}) {
  const transition = TRANSITIONS[scanType];

  if (!transition) {
    throw httpError(
      422,
      'QR_INVALID',
      'QR işlem türü geçersiz.'
    );
  }

  let qrResult = null;

  try {
    return await runSerializable(async (tx) => {
      qrResult = await qrTokenService.verifyAndConsume({
        qr,
        scanType,
        scannedById,
        ipAddress,
        db: tx,
        logDb: prisma,
      });

      const visit = await tx.visit.findUnique({
        where: { id: qrResult.visitId },
      });

      if (!visit) {
        throw httpError(
          404,
          'VISIT_NOT_FOUND',
          'Ziyaret bulunamadı.'
        );
      }

      if (visit.status !== transition.from) {
        throw invalidState();
      }

      const now = new Date();

      const updated = await tx.visit.updateMany({
        where: {
          id: visit.id,
          status: transition.from,
        },
        data: {
          status: transition.to,
          [transition.timestampField]: now,
        },
      });

      if (updated.count !== 1) {
        throw invalidState();
      }

      // QR ile giriş/çıkış da audit'e düşer (AUD-01); geçiş geri alınırsa kayıt da kalmaz.
      // QR değeri yazılmaz, yalnızca token kimliği.
      await audit(
        tx,
        scannedById ? { id: scannedById, ipAddress } : null,
        scanType,
        visit.id,
        {
          qrTokenId: qrResult.tokenId,
          previousStatus: transition.from,
          newStatus: transition.to,
        }
      );

      return tx.visit.findUnique({
        where: { id: visit.id },
        include: VISIT_INCLUDE,
      });
    });
  } catch (error) {
    if (error.code === 'INVALID_STATE' && qrResult) {
      await logInvalidState({
        tokenId: qrResult.tokenId,
        scannedById,
        scanType,
        ipAddress,
      });
    }

    throw error;
  }
}

async function checkIn({
  qr,
  scannedById = null,
  ipAddress = null,
}) {
  const visit = await processQrTransition({
    qr,
    scanType: 'CHECK_IN',
    scannedById,
    ipAddress,
  });
  notifyHostCheckedIn(visit);
  return visit;
}

async function checkOut({
  qr,
  scannedById = null,
  ipAddress = null,
}) {
  return processQrTransition({
    qr,
    scanType: 'CHECK_OUT',
    scannedById,
    ipAddress,
  });
}

async function manualOverride({
  visitId,
  scanType,
  reason,
  actor,
}) {
  if (!visitId) {
    throw httpError(
      400,
      'INVALID_VISIT_ID',
      'Ziyaret bilgisi geçersiz.'
    );
  }

  if (typeof reason !== 'string' || reason.trim().length < 10) {
    throw httpError(
      400,
      'MANUAL_REASON_REQUIRED',
      'Manuel işlem gerekçesi en az 10 karakter olmalıdır.'
    );
  }

  const transition = TRANSITIONS[scanType];

  if (!transition) {
    throw httpError(
      400,
      'INVALID_SCAN_TYPE',
      'Manuel işlem türü geçersiz.'
    );
  }

  const result = await runSerializable(async (tx) => {
    const visit = await tx.visit.findUnique({
      where: { id: visitId },
    });

    if (!visit) {
      throw httpError(
        404,
        'VISIT_NOT_FOUND',
        'Ziyaret bulunamadı.'
      );
    }

    if (visit.status !== transition.from) {
      throw invalidState();
    }

    const now = new Date();

    const updated = await tx.visit.updateMany({
      where: {
        id: visitId,
        status: transition.from,
      },
      data: {
        status: transition.to,
        [transition.timestampField]: now,
      },
    });

    if (updated.count !== 1) {
      throw invalidState();
    }

    // Manuel geçiş de tarama geçmişine yazılır (SRS QR-08). Ziyaret detayı geçmişi
    // QR token'ları üzerinden okuduğu için kayıt, varsa aynı türdeki token'a bağlanır;
    // QR'ı olmayan walk-in ziyaretlerde bağsız kalır (audit kaydı her durumda yazılır).
    const matchingToken = await tx.qrToken.findFirst({
      where: { visitId, type: scanType },
      orderBy: { createdAt: 'desc' },
      select: { id: true },
    });

    await tx.qrScanLog.create({
      data: {
        qrTokenId: matchingToken?.id ?? null,
        scannedById: actor?.id ?? null,
        scanType,
        result: 'MANUAL_OVERRIDE',
        reason: reason.trim(),
        ipAddress: actor?.ipAddress ?? null,
      },
    });

    await audit(
      tx,
      actor,
      'MANUAL_OVERRIDE',
      visitId,
      {
        scanType,
        reason: reason.trim(),
        previousStatus: transition.from,
        newStatus: transition.to,
      }
    );

    return tx.visit.findUnique({
      where: { id: visitId },
      include: VISIT_INCLUDE,
    });
  });

  if (scanType === 'CHECK_IN') notifyHostCheckedIn(result);
  return result;
}

async function cancelVisit(
  visitId,
  actor = null,
  viewer = null
) {
  if (!visitId) {
    throw httpError(
      400,
      'INVALID_VISIT_ID',
      'Ziyaret bilgisi geçersiz.'
    );
  }

  const scope = viewer
    ? await visitScope(viewer)
    : null;

  return runSerializable(async (tx) => {
    const visit = scope
      ? await tx.visit.findFirst({
          where: {
            id: visitId,
            ...scope,
          },
        })
      : await tx.visit.findUnique({
          where: { id: visitId },
        });

    if (!visit) {
      throw httpError(
        404,
        'VISIT_NOT_FOUND',
        'Ziyaret bulunamadı.'
      );
    }

    if (visit.status !== 'PLANNED') {
      throw invalidState(
        'Yalnızca planlanmış ziyaretler iptal edilebilir.'
      );
    }

    const now = new Date();

    // Kilit sırası QR ile girişle aynıdır (önce QR tokenları, sonra ziyaret). Ters sırada
    // eşzamanlı iptal ve okutma birbirini bekleyip kilitleniyordu (deadlock, 500; H8-6 #157).
    // Ziyaret güncellenemezse transaction geri alınır, tokenlar da eski haline döner.
    await tx.qrToken.updateMany({
      where: {
        visitId,
        status: 'ACTIVE',
      },
      data: {
        status: 'REVOKED',
        revokedAt: now,
      },
    });

    const updated = await tx.visit.updateMany({
      where: {
        id: visitId,
        status: 'PLANNED',
      },
      data: {
        status: 'CANCELLED',
      },
    });

    if (updated.count !== 1) {
      throw invalidState();
    }

    await tx.invitation.updateMany({
      where: {
        visitId,
        status: {
          in: ['PENDING', 'SENT'],
        },
      },
      data: {
        status: 'CANCELLED',
        cancelledAt: now,
      },
    });

    await audit(
      tx,
      actor,
      'VISIT_CANCELLED',
      visitId,
      {
        previousStatus: 'PLANNED',
      }
    );

    return tx.visit.findUnique({
      where: { id: visitId },
      include: VISIT_INCLUDE,
    });
  });
}

// Pasife alınan çalışanın planlanmış ziyaretleri iptal edilir ve QR kodları geçersiz olur
// (güvenlik taraması F5). Kullanıcıyı pasife alan işlemin içinde çağrılır. Kilit sırası
// cancelVisit ile aynıdır: önce QR tokenları, sonra ziyaretler.
async function cancelPlannedVisitsOfHost(tx, hostId, actor) {
  const visits = await tx.visit.findMany({
    where: { hostId, status: 'PLANNED' },
    select: { id: true },
  });
  if (visits.length === 0) return 0;

  const visitIds = visits.map((visit) => visit.id);
  const now = new Date();

  await tx.qrToken.updateMany({
    where: { visitId: { in: visitIds }, status: 'ACTIVE' },
    data: { status: 'REVOKED', revokedAt: now },
  });
  await tx.visit.updateMany({
    where: { id: { in: visitIds }, status: 'PLANNED' },
    data: { status: 'CANCELLED' },
  });
  await tx.invitation.updateMany({
    where: { visitId: { in: visitIds }, status: { in: ['PENDING', 'SENT'] } },
    data: { status: 'CANCELLED', cancelledAt: now },
  });
  for (const visitId of visitIds) {
    await audit(tx, actor, 'VISIT_CANCELLED', visitId, {
      previousStatus: 'PLANNED',
      reason: 'HOST_DEACTIVATED',
    });
  }
  return visitIds.length;
}

async function resendInvitation(
  visitId,
  actor,
  viewer
) {
  if (!visitId) {
    throw httpError(
      400,
      'INVALID_VISIT_ID',
      'Ziyaret bilgisi geçersiz.'
    );
  }

  const scope = await visitScope(viewer);

  let delivery;

  const result = await runSerializable(async (tx) => {
    const visit = await tx.visit.findFirst({
      where: {
        id: visitId,
        ...scope,
      },
      include: VISIT_INCLUDE,
    });

    if (!visit) {
      throw httpError(
        404,
        'VISIT_NOT_FOUND',
        'Ziyaret bulunamadı.'
      );
    }

    if (visit.status !== 'PLANNED') {
      throw invalidState(
        'Yalnızca planlanmış ziyaretlerin daveti yeniden gönderilebilir.'
      );
    }

    if (
      !visit.invitation ||
      visit.invitation.status === 'CANCELLED'
    ) {
      throw invalidState(
        'İptal edilmiş davet yeniden gönderilemez.'
      );
    }

    if (visit.invitation.resendCount >= INVITATION_MAX_RESENDS) {
      throw httpError(
        409,
        'RESEND_LIMIT_REACHED',
        `Bu davet en fazla ${INVITATION_MAX_RESENDS} kez yeniden gönderilebilir.`
      );
    }

    const now = new Date();

    await tx.qrToken.updateMany({
      where: {
        visitId,
        status: 'ACTIVE',
      },
      data: {
        status: 'REVOKED',
        revokedAt: now,
      },
    });

    const qrTokens = await qrTokenService.generateForVisit({
      visitId,
      scheduledStart: visit.scheduledStart,
      scheduledEnd: visit.scheduledEnd,
      db: tx,
    });

    const invitation = await tx.invitation.update({
      where: { visitId },
      data: {
        status: 'PENDING',
        sentAt: null,
        resendCount: {
          increment: 1,
        },
      },
    });

    await audit(
      tx,
      actor,
      'VISIT_RESENT',
      visitId,
      {
        invitationId: invitation.id,
        resendCount: invitation.resendCount,
      }
    );

    delivery = invitationEmailDetails(
      visit,
      qrTokens
    );

    return {
      visitId,
      invitation,
      qrCodes: {
        checkIn: qrTokens.checkIn.qr,
        checkOut: qrTokens.checkOut.qr,
      },
    };
  });

  mailService.queueInvitationDelivery(delivery);

  return result;
}

module.exports = {
  createVisit,
  createWalkIn,
  listVisits,
  getVisitById,
  cancelVisit,
  cancelPlannedVisitsOfHost,
  resendInvitation,
  checkIn,
  checkOut,
  manualOverride,
};
