// Acil durum ve tahliye takibi (Hafta 7, EMG-01…05, K20).
// Bu modül fiziksel alarm, sensör ya da turnikeye bağlı değildir; listeyi sistemdeki giriş
// kayıtlarından çıkarır (EMG-06). Liste olay başladığı anda dondurulur.
const prisma = require('../config/prisma');
const auditService = require('./auditService');
const notificationService = require('./notificationService');
const { httpError } = require('./approvalPolicy');
const { istanbulDateString, istanbulDayStart } = require('../utils/istanbulTime');
const { buildPdf } = require('../utils/pdfTable');

const STATUSES = ['UNVERIFIED', 'CHECKED', 'EVACUATED'];
const STATUS_LABELS = { UNVERIFIED: 'Henüz doğrulanmadı', CHECKED: 'Kontrol edildi', EVACUATED: 'Tahliye edildi' };
const TYPE_LABELS = { EMPLOYEE: 'Çalışan', VISITOR: 'Ziyaretçi' };
const STATUS_ORDER = { UNVERIFIED: 0, CHECKED: 1, EVACUATED: 2 };

const NOT_FOUND = () => httpError(404, 'EMERGENCY_NOT_FOUND', 'Acil durum kaydı bulunamadı.');
const NOT_ACTIVE = () => httpError(409, 'EMERGENCY_NOT_ACTIVE', 'Acil durum sonlandırılmış; değişiklik yapılamaz.');

const fullName = (user) => (user ? `${user.firstName} ${user.lastName}`.trim() : null);

const PERSON_SELECT = {
  id: true,
  personType: true,
  status: true,
  markedAt: true,
  markedBy: { select: { firstName: true, lastName: true } },
  user: { select: { id: true, firstName: true, lastName: true, department: { select: { name: true } } } },
  visit: {
    select: {
      id: true,
      visitor: { select: { fullName: true, company: true, anonymizedAt: true } },
      host: { select: { firstName: true, lastName: true, department: { select: { name: true } } } },
    },
  },
  _count: { select: { changes: true } },
};

// Ziyaretçide şirket ve ev sahibi, çalışanda departman gösterilir. Ad gibi veriler olayda
// kopyalanmaz; anonimleştirilen ziyaretçi burada da anonim görünür.
function toPerson(row) {
  const base = {
    id: row.id,
    personType: row.personType,
    status: row.status,
    markedAt: row.markedAt,
    markedBy: fullName(row.markedBy),
    changeCount: row._count?.changes ?? 0,
  };
  if (row.personType === 'EMPLOYEE') {
    return { ...base, userId: row.user.id, name: fullName(row.user), department: row.user.department?.name ?? null };
  }
  const { visitor, host } = row.visit;
  return {
    ...base,
    visitId: row.visit.id,
    name: visitor.fullName,
    company: visitor.company ?? null,
    hostName: fullName(host),
    department: host.department?.name ?? null,
  };
}

const sortPeople = (people) =>
  people.sort(
    (a, b) =>
      STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
      a.personType.localeCompare(b.personType) ||
      String(a.name).localeCompare(String(b.name), 'tr')
  );

function countStatuses(people) {
  const counts = { total: people.length, UNVERIFIED: 0, CHECKED: 0, EVACUATED: 0 };
  for (const person of people) counts[person.status] += 1;
  return counts;
}

function toEvent(event, people) {
  return {
    id: event.id,
    status: event.status,
    note: event.note,
    startedAt: event.startedAt,
    startedBy: fullName(event.startedBy),
    endedAt: event.endedAt,
    endedBy: fullName(event.endedBy),
    endNote: event.endNote,
    counts: countStatuses(people),
    people,
  };
}

const EVENT_INCLUDE = {
  startedBy: { select: { firstName: true, lastName: true } },
  endedBy: { select: { firstName: true, lastName: true } },
};

async function loadEvent(id, db = prisma) {
  const event = await db.emergencyEvent.findUnique({ where: { id }, include: EVENT_INCLUDE });
  if (!event) throw NOT_FOUND();
  const rows = await db.emergencyPerson.findMany({ where: { eventId: id }, select: PERSON_SELECT });
  return toEvent(event, sortPeople(rows.map(toPerson)));
}

// Bildirim alıcıları: ekranı kullananlar ekrana, yöneticiler yalnızca bilgi için (K20)
async function recipients(db = prisma) {
  const users = await db.user.findMany({
    where: { status: 'ACTIVE', roles: { some: { role: { name: { in: ['ADMIN', 'RECEPTION', 'DEPT_MANAGER'] } } } } },
    select: { id: true, roles: { select: { role: { select: { name: true } } } } },
  });
  const groups = { admin: [], reception: [], manager: [] };
  for (const user of users) {
    const roles = user.roles.map((item) => item.role.name);
    if (roles.includes('ADMIN')) groups.admin.push(user.id);
    else if (roles.includes('RECEPTION')) groups.reception.push(user.id);
    else groups.manager.push(user.id);
  }
  return groups;
}

async function notifyAll(type, title, body) {
  const groups = await recipients();
  notificationService.notifyLater(groups.admin, { type, title, body, link: '/admin/emergency' });
  notificationService.notifyLater(groups.reception, { type, title, body, link: '/reception/emergency' });
  notificationService.notifyLater(groups.manager, { type, title, body, link: null });
}

// EMG-01, EMG-02: olayı başlatır ve içerideki kişileri (K18) aynı transaction içinde listeler.
async function start(actor, { note } = {}, now = new Date()) {
  const todayStart = istanbulDayStart(istanbulDateString(now));

  let eventId;
  let counts;
  try {
    ({ eventId, counts } = await prisma.$transaction(async (tx) => {
      const event = await tx.emergencyEvent.create({
        data: { status: 'ACTIVE', note: note ?? null, startedById: actor.id, startedAt: now },
      });

      const [records, visits] = await Promise.all([
        tx.attendanceRecord.findMany({
          where: { checkOutAt: null, reviewStatus: { not: 'REJECTED' }, checkInAt: { gte: todayStart, lte: now } },
          select: { userId: true },
        }),
        tx.visit.findMany({
          where: { status: 'CHECKED_IN', checkedInAt: { gte: todayStart, lte: now } },
          select: { id: true },
        }),
      ]);
      const userIds = [...new Set(records.map((record) => record.userId))];

      await tx.emergencyPerson.createMany({
        data: [
          ...userIds.map((userId) => ({ eventId: event.id, personType: 'EMPLOYEE', userId })),
          ...visits.map((visit) => ({ eventId: event.id, personType: 'VISITOR', visitId: visit.id })),
        ],
      });

      const summary = { employees: userIds.length, visitors: visits.length };
      await auditService.recordFor(tx, actor, {
        action: auditService.AUDIT_ACTIONS.EMERGENCY_STARTED,
        entityType: auditService.ENTITY_TYPES.EMERGENCY,
        entityId: event.id,
        metadata: summary,
      });
      return { eventId: event.id, counts: summary };
    }));
  } catch (error) {
    // emergency_events_one_active: aynı anda ikinci açık olay (eşzamanlı başlatmada da)
    if (error.code === 'P2002') {
      throw httpError(409, 'EMERGENCY_ALREADY_ACTIVE', 'Zaten açık bir acil durum var.');
    }
    throw error;
  }

  await notifyAll(
    'EMERGENCY_STARTED',
    'Acil durum başlatıldı',
    `İçeride görünen ${counts.employees} çalışan ve ${counts.visitors} ziyaretçi listelendi. Tahliye durumlarını işaretleyin.`
  );
  return loadEvent(eventId);
}

async function getActive() {
  const event = await prisma.emergencyEvent.findFirst({ where: { status: 'ACTIVE' }, select: { id: true } });
  return event ? loadEvent(event.id) : null;
}

function getById(id) {
  return loadEvent(id);
}

async function list({ page = 1, limit = 20 } = {}) {
  const [events, total] = await Promise.all([
    prisma.emergencyEvent.findMany({
      orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
      include: { ...EVENT_INCLUDE, people: { select: { status: true } } },
    }),
    prisma.emergencyEvent.count(),
  ]);
  return {
    data: events.map(({ people, ...event }) => {
      const { people: _omit, ...summary } = toEvent(event, people);
      return summary;
    }),
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
}

// EMG-04, EMG-05: işaretleme. Satır kilitlenir; eşzamanlı işaretlemede son yazan kazanır ve
// geçmişte her değişiklik doğru "önceki durum"la kalır.
async function markPerson(actor, eventId, personId, { status }) {
  if (!STATUSES.includes(status)) throw httpError(400, 'VALIDATION_ERROR', 'Geçersiz durum.');

  await prisma.$transaction(async (tx) => {
    const event = await tx.emergencyEvent.findUnique({ where: { id: eventId }, select: { status: true } });
    if (!event) throw NOT_FOUND();
    if (event.status !== 'ACTIVE') throw NOT_ACTIVE();

    const [locked] = await tx.$queryRaw`
      SELECT "status"::text AS status FROM "emergency_people"
      WHERE "id" = ${personId} AND "eventId" = ${eventId}
      FOR UPDATE`;
    if (!locked) throw httpError(404, 'EMERGENCY_PERSON_NOT_FOUND', 'Kişi bu acil durum listesinde yok.');
    if (locked.status === status) return;

    const now = new Date();
    await tx.emergencyPerson.update({
      where: { id: personId },
      data: { status, markedById: actor.id, markedAt: now },
    });
    await tx.emergencyStatusChange.create({
      data: { personId, fromStatus: locked.status, toStatus: status, changedById: actor.id, changedAt: now },
    });
    await auditService.recordFor(tx, actor, {
      action: auditService.AUDIT_ACTIONS.EMERGENCY_PERSON_MARKED,
      entityType: auditService.ENTITY_TYPES.EMERGENCY,
      entityId: eventId,
      metadata: { personId, previousStatus: locked.status, newStatus: status },
    });
  });

  // Ekran sayaçları ve başka görevlilerin işaretlemeleriyle birlikte güncel olayı döner (API §17).
  return loadEvent(eventId);
}

async function end(actor, eventId, { note } = {}) {
  const now = new Date();
  await prisma.$transaction(async (tx) => {
    const exists = await tx.emergencyEvent.findUnique({ where: { id: eventId }, select: { id: true } });
    if (!exists) throw NOT_FOUND();
    const result = await tx.emergencyEvent.updateMany({
      where: { id: eventId, status: 'ACTIVE' },
      data: { status: 'ENDED', endedAt: now, endedById: actor.id, endNote: note ?? null },
    });
    if (result.count === 0) throw NOT_ACTIVE();

    const people = await tx.emergencyPerson.findMany({ where: { eventId }, select: { status: true } });
    await auditService.recordFor(tx, actor, {
      action: auditService.AUDIT_ACTIONS.EMERGENCY_ENDED,
      entityType: auditService.ENTITY_TYPES.EMERGENCY,
      entityId: eventId,
      metadata: countStatuses(people),
    });
  });

  await notifyAll('EMERGENCY_ENDED', 'Acil durum sonlandırıldı', 'Acil durum kaydı kapatıldı.');
  return loadEvent(eventId);
}

const dateTimeFormat = new Intl.DateTimeFormat('tr-TR', {
  timeZone: 'Europe/Istanbul',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
const dateTime = (value) => (value ? dateTimeFormat.format(new Date(value)) : '');

// EMG-05: olay raporu (PDF). Dışa aktarma audit'e yazılır.
async function report(actor, eventId) {
  const event = await loadEvent(eventId);
  const counts = event.counts;
  const period = event.endedAt
    ? `${dateTime(event.startedAt)} – ${dateTime(event.endedAt)}`
    : `${dateTime(event.startedAt)} – devam ediyor`;

  const buffer = await buildPdf({
    title: 'Acil durum olay raporu',
    subtitle: [
      period,
      `Başlatan: ${event.startedBy ?? '—'}${event.endedBy ? ` · Sonlandıran: ${event.endedBy}` : ''}`,
      `${counts.total} kişi · ${counts.EVACUATED} tahliye edildi · ${counts.CHECKED} kontrol edildi · ${counts.UNVERIFIED} doğrulanmadı`,
      'Bu kayıt sistemdeki giriş kayıtlarından oluşturulmuştur; fiziksel alarm ya da konum bilgisi içermez.',
    ].join('\n'),
    columns: [
      { header: 'Ad', width: 1.6 },
      { header: 'Tür', width: 0.7 },
      { header: 'Departman', width: 1.2 },
      { header: 'Şirket / ev sahibi', width: 1.6 },
      { header: 'Son durum', width: 1.1 },
      { header: 'İşaretleyen', width: 1.2 },
      { header: 'Zaman', width: 1 },
      { header: 'Değişiklik', width: 0.6 },
    ],
    rows: event.people.map((person) => [
      person.name ?? '',
      TYPE_LABELS[person.personType],
      person.department ?? '',
      person.personType === 'VISITOR' ? [person.company, person.hostName].filter(Boolean).join(' / ') : '',
      STATUS_LABELS[person.status],
      person.markedBy ?? '',
      dateTime(person.markedAt),
      String(person.changeCount),
    ]),
    footer: 'Smart Office AOS',
  });

  await auditService.recordFor(prisma, actor, {
    action: auditService.AUDIT_ACTIONS.REPORT_EXPORTED,
    entityType: auditService.ENTITY_TYPES.EMERGENCY,
    entityId: eventId,
    metadata: { type: 'emergency', format: 'pdf', rows: event.people.length },
  });

  const day = istanbulDateString(new Date(event.startedAt));
  return { buffer, contentType: 'application/pdf', fileName: `acil-durum-${day}.pdf` };
}

module.exports = { STATUSES, STATUS_LABELS, start, getActive, getById, list, markPerson, end, report };
