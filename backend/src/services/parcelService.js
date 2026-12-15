// Kargo kabul ve teslim (Hafta 5, PRC-01…05)
// Durumlar: WAITING -> DELIVERED | RETURNED | CANCELLED (K13). Geçişler yalnızca WAITING'den
// yapılır; koşullu güncelleme (updateMany + status: WAITING) eşzamanlı iki teslimden yalnızca
// birini kabul eder. DELIVERED için teslim zamanı ve teslim alan, veritabanında da zorunludur.
const prisma = require('../config/prisma');
const auditService = require('./auditService');
const notificationService = require('./notificationService');
const mailService = require('./mailService');
const { httpError } = require('./approvalPolicy');
const { limitedList } = require('../utils/limitedList');

// Saat farkı ve formun açık kalması için küçük tolerans: geliş zamanı ileri tarihli olamaz.
const FUTURE_TOLERANCE_MS = 5 * 60 * 1000;
const LIST_LIMIT = 500;
const MY_LIST_LIMIT = 200;

const PERSON = { select: { id: true, firstName: true, lastName: true } };
const INCLUDE = {
  recipient: { select: { id: true, firstName: true, lastName: true, department: { select: { name: true } } } },
  registeredBy: PERSON,
  handedOverBy: PERSON,
};

const notFound = () => httpError(404, 'PARCEL_NOT_FOUND', 'Kargo bulunamadı.');

function serialize(parcel, { forRecipient = false } = {}) {
  const base = {
    id: parcel.id,
    carrier: parcel.carrier,
    trackingNumber: parcel.trackingNumber,
    description: parcel.description,
    arrivedAt: parcel.arrivedAt,
    status: parcel.status,
    deliveredAt: parcel.deliveredAt,
    deliveredToName: parcel.deliveredToName,
    statusChangedAt: parcel.statusChangedAt,
  };
  if (forRecipient) return base;
  return {
    ...base,
    note: parcel.note,
    createdAt: parcel.createdAt,
    recipient: {
      id: parcel.recipient.id,
      firstName: parcel.recipient.firstName,
      lastName: parcel.recipient.lastName,
      departmentName: parcel.recipient.department?.name ?? null,
    },
    registeredBy: parcel.registeredBy ?? null,
    handedOverBy: parcel.handedOverBy ?? null,
  };
}

async function register(actor, { recipientId, arrivedAt, carrier, trackingNumber, description }, now = new Date()) {
  const arrived = arrivedAt ? new Date(arrivedAt) : now;
  if (arrived.getTime() > now.getTime() + FUTURE_TOLERANCE_MS) {
    throw httpError(400, 'FUTURE_ARRIVAL', 'Geliş zamanı ileri bir tarih olamaz.');
  }

  const { created, recipient } = await prisma.$transaction(async (tx) => {
    const recipient = await tx.user.findUnique({
      where: { id: recipientId },
      select: { id: true, status: true, email: true, firstName: true, lastName: true },
    });
    if (!recipient || recipient.status !== 'ACTIVE') {
      throw httpError(400, 'INVALID_RECIPIENT', 'Alıcı aktif bir çalışan olmalı.');
    }

    const created = await tx.parcel.create({
      data: {
        recipientId,
        arrivedAt: arrived,
        carrier: carrier ?? null,
        trackingNumber: trackingNumber ?? null,
        description: description ?? null,
        registeredById: actor.id,
      },
      include: INCLUDE,
    });

    await auditService.recordFor(tx, actor, {
      action: auditService.AUDIT_ACTIONS.PARCEL_REGISTERED,
      entityType: auditService.ENTITY_TYPES.PARCEL,
      entityId: created.id,
      metadata: { recipientId, carrier: carrier ?? undefined },
    });

    return { created, recipient };
  });

  // PRC-02: alıcıya bildirim. Kargo kaydından bağımsız; yazılamazsa kayıt geçerli kalır (NTF-04).
  const detail = [carrier, description].filter(Boolean).join(' · ');
  notificationService.notifyLater(recipientId, {
    type: notificationService.NOTIFICATION_TYPES.PARCEL_ARRIVED,
    title: 'Kargonuz resepsiyonda',
    body: detail ? `Teslim almak için resepsiyona uğrayın. ${detail}` : 'Teslim almak için resepsiyona uğrayın.',
    link: '/portal/packages',
  });
  mailService.queueParcelNotice({
    parcelId: created.id,
    recipientName: `${recipient.firstName} ${recipient.lastName}`,
    recipientEmail: recipient.email,
    carrier,
    description,
    arrivedAt: created.arrivedAt,
  });

  return serialize(created);
}

// Resepsiyon listesi: durum, alıcı, tarih aralığı ve serbest arama (alıcı adı, firma, takip no)
async function list({ status, recipientId, from, to, search } = {}) {
  const where = {
    ...(status ? { status } : {}),
    ...(recipientId ? { recipientId } : {}),
    ...(from || to
      ? { arrivedAt: { ...(from ? { gte: new Date(from) } : {}), ...(to ? { lte: new Date(to) } : {}) } }
      : {}),
  };
  if (search) {
    const contains = { contains: search, mode: 'insensitive' };
    where.OR = [
      { carrier: contains },
      { trackingNumber: contains },
      { description: contains },
      { recipient: { firstName: contains } },
      { recipient: { lastName: contains } },
    ];
  }

  const parcels = await prisma.parcel.findMany({
    where,
    orderBy: [{ arrivedAt: 'desc' }],
    take: LIST_LIMIT + 1,
    include: INCLUDE,
  });
  return limitedList(parcels, LIST_LIMIT, (parcel) => serialize(parcel));
}

// Çalışan yalnızca kendi kargolarını görür (PRC-05); önce bekleyenler.
async function listMine(userId) {
  const parcels = await prisma.parcel.findMany({
    where: { recipientId: userId },
    orderBy: [{ arrivedAt: 'desc' }],
    take: MY_LIST_LIMIT + 1,
  });
  const { data: kept, truncated, limit } = limitedList(parcels, MY_LIST_LIMIT);
  const waiting = kept.filter((parcel) => parcel.status === 'WAITING');
  const others = kept.filter((parcel) => parcel.status !== 'WAITING');
  return { data: [...waiting, ...others].map((parcel) => serialize(parcel, { forRecipient: true })), truncated, limit };
}

const TRANSITIONS = {
  DELIVERED: auditService.AUDIT_ACTIONS.PARCEL_DELIVERED,
  RETURNED: auditService.AUDIT_ACTIONS.PARCEL_RETURNED,
  CANCELLED: auditService.AUDIT_ACTIONS.PARCEL_CANCELLED,
};

// WAITING -> hedef durum. Yalnızca bekleyen kargo değişir; değilse 409.
async function transition(actor, parcelId, status, data, metadata, now = new Date()) {
  const updated = await prisma.$transaction(async (tx) => {
    const claimed = await tx.parcel.updateMany({
      where: { id: parcelId, status: 'WAITING' },
      data: { status, statusChangedAt: now, ...data },
    });
    if (claimed.count !== 1) {
      const exists = await tx.parcel.findUnique({ where: { id: parcelId }, select: { status: true } });
      if (!exists) throw notFound();
      throw httpError(409, 'PARCEL_NOT_WAITING', 'Bu kargo artık beklemede değil; teslim, iade ya da iptal edilmiş.');
    }

    const parcel = await tx.parcel.findUnique({ where: { id: parcelId }, include: INCLUDE });
    await auditService.recordFor(tx, actor, {
      action: TRANSITIONS[status],
      entityType: auditService.ENTITY_TYPES.PARCEL,
      entityId: parcelId,
      metadata: { recipientId: parcel.recipientId, ...metadata },
    });
    return parcel;
  });

  return serialize(updated);
}

function deliver(actor, parcelId, { deliveredToName, deliveredAt }, now = new Date()) {
  const at = deliveredAt ? new Date(deliveredAt) : now;
  if (at.getTime() > now.getTime() + FUTURE_TOLERANCE_MS) {
    return Promise.reject(httpError(400, 'FUTURE_DELIVERY', 'Teslim zamanı ileri bir tarih olamaz.'));
  }
  return deliverAfterArrival(actor, parcelId, at, deliveredToName, now, Boolean(deliveredAt));
}

// Teslim zamanı kargonun geliş zamanından önce olamaz (elle inceleme). Geliş zamanı kayıttan sonra
// değişmediği için kontrol işlemden önce yapılabilir. Zaman elle girilmediyse (şimdi) denetlenmez:
// geliş zamanındaki küçük ileri tarih toleransı teslimi engellemesin.
async function deliverAfterArrival(actor, parcelId, at, deliveredToName, now, explicit) {
  const parcel = explicit
    ? await prisma.parcel.findUnique({ where: { id: parcelId }, select: { arrivedAt: true } })
    : null;
  if (parcel && at.getTime() < parcel.arrivedAt.getTime()) {
    throw httpError(400, 'DELIVERY_BEFORE_ARRIVAL', 'Teslim zamanı kargonun geliş zamanından önce olamaz.');
  }
  return transition(
    actor,
    parcelId,
    'DELIVERED',
    { deliveredAt: at, deliveredToName, handedOverById: actor.id },
    {},
    now
  );
}

function returnParcel(actor, parcelId, { note } = {}) {
  return transition(actor, parcelId, 'RETURNED', { note: note ?? null }, { reason: note ?? undefined });
}

function cancel(actor, parcelId, { note } = {}) {
  return transition(actor, parcelId, 'CANCELLED', { note: note ?? null }, { reason: note ?? undefined });
}

module.exports = { register, list, listMine, deliver, returnParcel, cancel, serialize };
