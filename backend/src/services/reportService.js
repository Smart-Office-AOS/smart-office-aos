// Dashboard ve raporlar (Hafta 6, RPT-01…07, K16–K18).
// Bütün sayılar doğrudan veritabanı kayıtlarından hesaplanır (RPT-06); önbellek yoktur.
// Kişisel veri en az düzeyde döner (RPT-07): ad soyad ve departman, iletişim bilgisi yok.
const { Prisma } = require('@prisma/client');
const prisma = require('../config/prisma');
const approvalPolicy = require('./approvalPolicy');
const { markLate } = require('./attendanceService');
const { istanbulDateString, istanbulDayStart } = require('../utils/istanbulTime');
const {
  REPORT_MAX_DAYS,
  REPORT_DEFAULT_DAYS,
  REPORT_MAX_ROWS,
  WORKDAY_START_HOUR,
  WORKDAY_END_HOUR,
} = require('../config/reports');

const { httpError } = approvalPolicy;

const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

const REPORT_TYPES = ['visits', 'attendance', 'parcels', 'reservations'];

// K16: hangi rol hangi bölümü, hangi kapsamda görür.
// all: şirketin tamamı; department: yalnızca yönettiği departman(lar).
const SECTION_RULES = {
  occupancy: { all: ['ADMIN', 'RECEPTION'], department: ['DEPT_MANAGER'] },
  visits: { all: ['ADMIN', 'RECEPTION'], department: ['DEPT_MANAGER'] },
  attendance: { all: ['ADMIN'], department: ['DEPT_MANAGER'] },
  parcels: { all: ['ADMIN', 'RECEPTION'], department: [] },
  reservations: { all: ['ADMIN'], department: [] },
};

// Bölümün departman filtresi hangi ilişki üzerinden uygulanır
const DEPARTMENT_PATH = {
  visits: (ids) => ({ host: { departmentId: { in: ids } } }),
  attendance: (ids) => ({ user: { departmentId: { in: ids } } }),
  parcels: (ids) => ({ recipient: { departmentId: { in: ids } } }),
  reservations: (ids) => ({ user: { departmentId: { in: ids } } }),
};

const hasAny = (roles, list) => list.some((role) => roles.includes(role));

// Kullanıcının görebildiği bölümler ve her bölümün departman filtresi (null = tümü).
// departmentId verilirse yalnızca o departmana daraltılır; kapsam dışındaysa 404.
async function resolveScope(viewer, { departmentId } = {}, db = prisma) {
  const roles = viewer?.roles ?? [];
  const managed = roles.includes('DEPT_MANAGER') ? await approvalPolicy.managedDepartmentIds(viewer.id, db) : [];

  const sections = {};
  for (const [name, rule] of Object.entries(SECTION_RULES)) {
    if (hasAny(roles, rule.all)) sections[name] = { departmentIds: null };
    else if (hasAny(roles, rule.department)) sections[name] = { departmentIds: managed };
  }

  if (Object.keys(sections).length === 0) {
    throw httpError(403, 'FORBIDDEN', 'Bu işlem için yetkiniz bulunmuyor.');
  }

  if (!departmentId) return { sections, departmentId: null };

  const notFound = httpError(404, 'DEPARTMENT_NOT_FOUND', 'Departman bulunamadı.');
  const department = await db.department.findUnique({ where: { id: departmentId }, select: { id: true } });
  if (!department) throw notFound;

  const narrowed = {};
  for (const [name, scope] of Object.entries(sections)) {
    if (scope.departmentIds === null || scope.departmentIds.includes(departmentId)) {
      narrowed[name] = { departmentIds: [departmentId] };
    }
  }
  if (Object.keys(narrowed).length === 0) throw notFound;

  return { sections: narrowed, departmentId };
}

function departmentWhere(section, scope) {
  return scope.departmentIds === null ? {} : DEPARTMENT_PATH[section](scope.departmentIds);
}

// "YYYY-MM-DD" aralığı -> İstanbul gün başları. Varsayılan: bugün dahil son 7 gün.
function parseRange({ from, to } = {}, now = new Date()) {
  const toDate = to ?? istanbulDateString(now);
  const fromDate =
    from ?? istanbulDateString(new Date(istanbulDayStart(toDate).getTime() - (REPORT_DEFAULT_DAYS - 1) * DAY_MS));

  const start = istanbulDayStart(fromDate);
  const endDayStart = istanbulDayStart(toDate);
  if (start > endDayStart) throw httpError(400, 'INVALID_RANGE', 'Başlangıç tarihi bitişten sonra olamaz.');

  const days = Math.round((endDayStart - start) / DAY_MS) + 1;
  if (days > REPORT_MAX_DAYS) {
    throw httpError(400, 'RANGE_TOO_LONG', `En fazla ${REPORT_MAX_DAYS} günlük aralık seçilebilir.`);
  }

  const dates = Array.from({ length: days }, (_, index) =>
    istanbulDateString(new Date(start.getTime() + index * DAY_MS))
  );

  return { from: fromDate, to: toDate, days, start, end: new Date(endDayStart.getTime() + DAY_MS), dates };
}

const minutesBetween = (a, b) => Math.max(0, Math.round((b - a) / MINUTE_MS));
const average = (values) => (values.length ? Math.round(values.reduce((sum, v) => sum + v, 0) / values.length) : null);
const fullName = (user) => (user ? `${user.firstName} ${user.lastName}`.trim() : null);

function countBy(items, keyOf) {
  const counts = {};
  for (const item of items) {
    const key = keyOf(item);
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

// --- Anlık doluluk (RPT-01, K18) ---------------------------------------------

async function occupancy(viewer, { departmentId } = {}, now = new Date()) {
  const { sections } = await resolveScope(viewer, { departmentId });
  const scope = sections.occupancy;
  if (!scope) throw httpError(403, 'FORBIDDEN', 'Bu işlem için yetkiniz bulunmuyor.');

  const todayStart = istanbulDayStart(istanbulDateString(now));
  const userFilter = scope.departmentIds === null ? {} : { departmentId: { in: scope.departmentIds } };

  const [employees, visitors] = await Promise.all([
    prisma.attendanceRecord.findMany({
      where: {
        checkOutAt: null,
        reviewStatus: { not: 'REJECTED' },
        checkInAt: { gte: todayStart },
        user: userFilter,
      },
      select: { user: { select: { departmentId: true } } },
    }),
    prisma.visit.findMany({
      where: { status: 'CHECKED_IN', checkedInAt: { gte: todayStart }, host: userFilter },
      select: { host: { select: { departmentId: true } } },
    }),
  ]);

  const rows = new Map();
  const row = (id) => {
    if (!rows.has(id)) rows.set(id, { departmentId: id, employees: 0, visitors: 0 });
    return rows.get(id);
  };
  employees.forEach((record) => (row(record.user.departmentId ?? null).employees += 1));
  visitors.forEach((visit) => (row(visit.host.departmentId ?? null).visitors += 1));

  const ids = [...rows.keys()].filter(Boolean);
  const departments = ids.length
    ? await prisma.department.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })
    : [];
  const names = new Map(departments.map((department) => [department.id, department.name]));

  const byDepartment = [...rows.values()]
    .map((item) => ({ ...item, name: item.departmentId ? names.get(item.departmentId) ?? null : null }))
    .sort((a, b) => b.employees + b.visitors - (a.employees + a.visitors) || String(a.name).localeCompare(String(b.name), 'tr'));

  return {
    employeesInside: employees.length,
    visitorsInside: visitors.length,
    total: employees.length + visitors.length,
    byDepartment,
    updatedAt: now,
  };
}

// --- Özet (RPT-02, RPT-04, RPT-06) -------------------------------------------

// Ziyaret bölümü veritabanında sayılır (#172): satırlar belleğe okunmaz. Gün ve saat İstanbul'a
// göredir; istanbulTime.js gibi sabit UTC+3 kullanılır. Süre her ziyaret için dakikaya yuvarlanır
// (yarım dakika yukarı, en az 0) ve ortalaması JS'te alınır; eski hesapla aynı sonucu verir.
// Tarih parametreleri timestamptz gelir; oturum saat diliminden bağımsız olsun diye UTC'ye çevrilir.
async function visitsSummary(scope, range) {
  let departmentFilter = Prisma.empty;
  if (scope.departmentIds !== null) {
    departmentFilter = scope.departmentIds.length
      ? Prisma.sql`AND h."departmentId" IN (${Prisma.join(scope.departmentIds)})`
      : Prisma.sql`AND FALSE`;
  }
  const scoped = Prisma.sql`
    FROM "visits" v
    JOIN "users" h ON h."id" = v."hostId"
    WHERE v."scheduledStart" >= (${range.start}::timestamptz AT TIME ZONE 'UTC')
      AND v."scheduledStart" < (${range.end}::timestamptz AT TIME ZONE 'UTC')
      ${departmentFilter}`;

  const [[totals], hours, days] = await Promise.all([
    prisma.$queryRaw`
      SELECT
        COUNT(*)::int AS "total",
        COUNT(*) FILTER (WHERE v."source"::text = 'WALK_IN')::int AS "walkIns",
        COUNT(v."checkedInAt")::int AS "checkedIn",
        COUNT(*) FILTER (WHERE v."status"::text = 'PLANNED')::int AS "PLANNED",
        COUNT(*) FILTER (WHERE v."status"::text = 'CHECKED_IN')::int AS "CHECKED_IN",
        COUNT(*) FILTER (WHERE v."status"::text = 'CHECKED_OUT')::int AS "CHECKED_OUT",
        COUNT(*) FILTER (WHERE v."status"::text = 'CANCELLED')::int AS "CANCELLED",
        COUNT(*) FILTER (WHERE v."status"::text = 'EXPIRED')::int AS "EXPIRED",
        COUNT(v."checkedOutAt") FILTER (WHERE v."checkedInAt" IS NOT NULL)::int AS "durationCount",
        COALESCE(SUM(GREATEST(0, ROUND(EXTRACT(EPOCH FROM (v."checkedOutAt" - v."checkedInAt")) / 60)))
          FILTER (WHERE v."checkedInAt" IS NOT NULL), 0)::float8 AS "durationSum"
      ${scoped}`,
    prisma.$queryRaw`
      SELECT EXTRACT(HOUR FROM v."checkedInAt" + interval '3 hours')::int AS "hour", COUNT(*)::int AS "count"
      ${scoped} AND v."checkedInAt" IS NOT NULL
      GROUP BY 1`,
    prisma.$queryRaw`
      SELECT to_char(v."scheduledStart" + interval '3 hours', 'YYYY-MM-DD') AS "date", COUNT(*)::int AS "count"
      ${scoped}
      GROUP BY 1`,
  ]);

  const peakHours = Array.from({ length: 24 }, (_, hour) => ({ hour, count: 0 }));
  for (const row of hours) peakHours[row.hour].count = row.count;

  return {
    kpis: {
      total: totals.total,
      walkIns: totals.walkIns,
      checkedIn: totals.checkedIn,
      byStatus: {
        PLANNED: totals.PLANNED,
        CHECKED_IN: totals.CHECKED_IN,
        CHECKED_OUT: totals.CHECKED_OUT,
        CANCELLED: totals.CANCELLED,
        EXPIRED: totals.EXPIRED,
      },
      averageDurationMinutes: totals.durationCount ? Math.round(totals.durationSum / totals.durationCount) : null,
      peakHours,
    },
    daily: Object.fromEntries(days.map((row) => [row.date, row.count])),
  };
}

async function attendanceSummary(scope, range) {
  const records = await prisma.attendanceRecord.findMany({
    where: {
      workDate: { gte: new Date(`${range.from}T00:00:00.000Z`), lte: new Date(`${range.to}T00:00:00.000Z`) },
      reviewStatus: { not: 'REJECTED' },
      ...departmentWhere('attendance', scope),
    },
    select: { id: true, userId: true, checkInAt: true, checkOutAt: true, reviewStatus: true },
  });

  const isLate = markLate(records);
  const presentDays = new Set(records.map((record) => `${record.userId}:${istanbulDateString(record.checkInAt)}`));
  const closed = records.filter((record) => record.checkOutAt);
  const worked = closed.map((record) => minutesBetween(record.checkInAt, record.checkOutAt));

  const dailyUsers = {};
  for (const key of presentDays) {
    const date = key.slice(key.indexOf(':') + 1);
    dailyUsers[date] = (dailyUsers[date] ?? 0) + 1;
  }

  return {
    kpis: {
      employees: new Set(records.map((record) => record.userId)).size,
      presentDays: presentDays.size,
      totalWorkMinutes: worked.reduce((sum, minutes) => sum + minutes, 0),
      averageWorkMinutes: average(worked),
      lateDays: records.filter(isLate).length,
      openRecords: records.length - closed.length,
    },
    daily: dailyUsers,
  };
}

async function parcelsSummary(scope, range) {
  const departmentFilter = departmentWhere('parcels', scope);
  const [parcels, waitingNow] = await Promise.all([
    prisma.parcel.findMany({
      where: { arrivedAt: { gte: range.start, lt: range.end }, ...departmentFilter },
      select: { arrivedAt: true, status: true, deliveredAt: true },
    }),
    prisma.parcel.count({ where: { status: 'WAITING', ...departmentFilter } }),
  ]);

  const byStatus = countBy(parcels, (parcel) => parcel.status);
  const waits = parcels
    .filter((parcel) => parcel.status === 'DELIVERED' && parcel.deliveredAt)
    .map((parcel) => minutesBetween(parcel.arrivedAt, parcel.deliveredAt));

  return {
    kpis: {
      total: parcels.length,
      byStatus: {
        WAITING: byStatus.WAITING ?? 0,
        DELIVERED: byStatus.DELIVERED ?? 0,
        RETURNED: byStatus.RETURNED ?? 0,
        CANCELLED: byStatus.CANCELLED ?? 0,
      },
      averageWaitMinutes: average(waits),
      waitingNow,
    },
    daily: countBy(parcels, (parcel) => istanbulDateString(parcel.arrivedAt)),
  };
}

// K18: iş günlerinde (Pzt–Cum) 08:00–18:00 arasına düşen etkin rezervasyon dakikası /
// (oda sayısı × mesai dakikası × iş günü). Oda yoksa ya da aralıkta iş günü yoksa null.
function roomUtilization(reservations, roomCount, dates) {
  const windows = dates
    .filter((date) => {
      const weekday = new Date(`${date}T00:00:00.000Z`).getUTCDay();
      return weekday >= 1 && weekday <= 5;
    })
    .map((date) => {
      const dayStart = istanbulDayStart(date).getTime();
      return [dayStart + WORKDAY_START_HOUR * 60 * MINUTE_MS, dayStart + WORKDAY_END_HOUR * 60 * MINUTE_MS];
    });

  const capacityMinutes = roomCount * windows.length * (WORKDAY_END_HOUR - WORKDAY_START_HOUR) * 60;
  if (capacityMinutes === 0) return { rate: null, reservedMinutes: 0, capacityMinutes: 0 };

  let reservedMinutes = 0;
  for (const reservation of reservations) {
    const start = reservation.startAt.getTime();
    const end = reservation.endAt.getTime();
    for (const [windowStart, windowEnd] of windows) {
      const overlap = Math.min(end, windowEnd) - Math.max(start, windowStart);
      if (overlap > 0) reservedMinutes += overlap / MINUTE_MS;
    }
  }
  reservedMinutes = Math.round(reservedMinutes);

  return {
    rate: Math.round((reservedMinutes / capacityMinutes) * 1000) / 1000,
    reservedMinutes,
    capacityMinutes,
  };
}

async function reservationsSummary(scope, range) {
  const [reservations, roomCount] = await Promise.all([
    prisma.reservation.findMany({
      where: { startAt: { gte: range.start, lt: range.end }, ...departmentWhere('reservations', scope) },
      select: { startAt: true, endAt: true, status: true, checkedInAt: true, resource: { select: { type: true } } },
    }),
    prisma.resource.count({ where: { type: 'ROOM' } }),
  ]);

  const byStatus = countBy(reservations, (reservation) => reservation.status);
  const activeRooms = reservations.filter(
    (reservation) => reservation.status === 'ACTIVE' && reservation.resource.type === 'ROOM'
  );

  return {
    kpis: {
      total: reservations.length,
      byStatus: {
        ACTIVE: byStatus.ACTIVE ?? 0,
        CANCELLED: byStatus.CANCELLED ?? 0,
        AUTO_CANCELLED: byStatus.AUTO_CANCELLED ?? 0,
      },
      checkedIn: reservations.filter((reservation) => reservation.checkedInAt).length,
      roomUtilization: roomUtilization(activeRooms, roomCount, range.dates),
    },
    daily: countBy(reservations, (reservation) => istanbulDateString(reservation.startAt)),
  };
}

const SUMMARY_BUILDERS = {
  visits: visitsSummary,
  attendance: attendanceSummary,
  parcels: parcelsSummary,
  reservations: reservationsSummary,
};

async function summary(viewer, { from, to, departmentId } = {}, now = new Date()) {
  const range = parseRange({ from, to }, now);
  const { sections } = await resolveScope(viewer, { departmentId });

  const names = REPORT_TYPES.filter((name) => sections[name]);
  const results = await Promise.all(names.map((name) => SUMMARY_BUILDERS[name](sections[name], range)));

  const body = {
    range: { from: range.from, to: range.to, days: range.days },
    departmentId: departmentId ?? null,
    sections: names,
  };
  names.forEach((name, index) => {
    body[name] = results[index].kpis;
  });
  body.daily = range.dates.map((date) => {
    const point = { date };
    names.forEach((name, index) => {
      point[name] = results[index].daily[date] ?? 0;
    });
    return point;
  });

  return body;
}

// --- Satırlar ve dışa aktarma (RPT-05, RPT-07, K17) --------------------------

const DEPARTMENT_NAME = { department: { select: { name: true } } };
const PERSON = { select: { firstName: true, lastName: true, ...DEPARTMENT_NAME } };

const ROW_QUERIES = {
  async visits(scope, range, take) {
    const where = { scheduledStart: { gte: range.start, lt: range.end }, ...departmentWhere('visits', scope) };
    const [items, total] = await Promise.all([
      prisma.visit.findMany({
        where,
        orderBy: [{ scheduledStart: 'asc' }, { id: 'asc' }],
        take,
        select: {
          id: true,
          scheduledStart: true,
          purpose: true,
          source: true,
          status: true,
          checkedInAt: true,
          checkedOutAt: true,
          visitor: { select: { fullName: true, company: true } },
          host: PERSON,
        },
      }),
      prisma.visit.count({ where }),
    ]);
    return {
      total,
      rows: items.map((visit) => ({
        id: visit.id,
        date: istanbulDateString(visit.scheduledStart),
        scheduledStart: visit.scheduledStart,
        visitorName: visit.visitor.fullName,
        visitorCompany: visit.visitor.company,
        hostName: fullName(visit.host),
        department: visit.host.department?.name ?? null,
        purpose: visit.purpose,
        source: visit.source,
        status: visit.status,
        checkedInAt: visit.checkedInAt,
        checkedOutAt: visit.checkedOutAt,
        durationMinutes:
          visit.checkedInAt && visit.checkedOutAt ? minutesBetween(visit.checkedInAt, visit.checkedOutAt) : null,
      })),
    };
  },

  async attendance(scope, range, take) {
    const where = {
      workDate: { gte: new Date(`${range.from}T00:00:00.000Z`), lte: new Date(`${range.to}T00:00:00.000Z`) },
      ...departmentWhere('attendance', scope),
    };
    const [items, total] = await Promise.all([
      prisma.attendanceRecord.findMany({
        where,
        orderBy: [{ checkInAt: 'asc' }, { id: 'asc' }],
        take,
        select: {
          id: true,
          userId: true,
          checkInAt: true,
          checkOutAt: true,
          checkInMethod: true,
          reviewStatus: true,
          user: PERSON,
        },
      }),
      prisma.attendanceRecord.count({ where }),
    ]);
    const isLate = markLate(items);
    return {
      total,
      rows: items.map((record) => ({
        id: record.id,
        date: istanbulDateString(record.checkInAt),
        employeeName: fullName(record.user),
        department: record.user.department?.name ?? null,
        checkInAt: record.checkInAt,
        checkOutAt: record.checkOutAt,
        workMinutes:
          record.checkOutAt && record.reviewStatus !== 'REJECTED'
            ? minutesBetween(record.checkInAt, record.checkOutAt)
            : null,
        isLate: isLate(record),
        method: record.checkInMethod,
        reviewStatus: record.reviewStatus,
      })),
    };
  },

  async parcels(scope, range, take) {
    const where = { arrivedAt: { gte: range.start, lt: range.end }, ...departmentWhere('parcels', scope) };
    const [items, total] = await Promise.all([
      prisma.parcel.findMany({
        where,
        orderBy: [{ arrivedAt: 'asc' }, { id: 'asc' }],
        take,
        select: {
          id: true,
          arrivedAt: true,
          carrier: true,
          status: true,
          deliveredAt: true,
          recipient: PERSON,
        },
      }),
      prisma.parcel.count({ where }),
    ]);
    return {
      total,
      rows: items.map((parcel) => ({
        id: parcel.id,
        date: istanbulDateString(parcel.arrivedAt),
        arrivedAt: parcel.arrivedAt,
        recipientName: fullName(parcel.recipient),
        department: parcel.recipient.department?.name ?? null,
        carrier: parcel.carrier,
        status: parcel.status,
        deliveredAt: parcel.deliveredAt,
        waitMinutes:
          parcel.status === 'DELIVERED' && parcel.deliveredAt ? minutesBetween(parcel.arrivedAt, parcel.deliveredAt) : null,
      })),
    };
  },

  async reservations(scope, range, take) {
    const where = { startAt: { gte: range.start, lt: range.end }, ...departmentWhere('reservations', scope) };
    const [items, total] = await Promise.all([
      prisma.reservation.findMany({
        where,
        orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
        take,
        select: {
          id: true,
          startAt: true,
          endAt: true,
          status: true,
          checkedInAt: true,
          resource: { select: { name: true, type: true } },
          user: PERSON,
        },
      }),
      prisma.reservation.count({ where }),
    ]);
    return {
      total,
      rows: items.map((reservation) => ({
        id: reservation.id,
        date: istanbulDateString(reservation.startAt),
        resourceName: reservation.resource.name,
        resourceType: reservation.resource.type,
        userName: fullName(reservation.user),
        department: reservation.user.department?.name ?? null,
        startAt: reservation.startAt,
        endAt: reservation.endAt,
        status: reservation.status,
        checkedIn: Boolean(reservation.checkedInAt),
      })),
    };
  },
};

async function scopeFor(viewer, type, departmentId) {
  if (!REPORT_TYPES.includes(type)) throw httpError(404, 'REPORT_NOT_FOUND', 'Rapor bulunamadı.');
  const { sections } = await resolveScope(viewer, { departmentId });
  if (!sections[type]) throw httpError(403, 'FORBIDDEN', 'Bu rapor için yetkiniz bulunmuyor.');
  return sections[type];
}

// Sayfalı satırlar. Geç kalma günün ilk girişine göre hesaplandığı için (ATT-03) satırlar
// aralığın tamamından (en fazla REPORT_MAX_ROWS) okunur, sayfa bellekte kesilir.
async function rows(viewer, type, { from, to, departmentId, page = 1, limit = 50 } = {}, now = new Date()) {
  const range = parseRange({ from, to }, now);
  const scope = await scopeFor(viewer, type, departmentId);
  const result = await ROW_QUERIES[type](scope, range, REPORT_MAX_ROWS);

  const available = result.rows.length;
  return {
    data: result.rows.slice((page - 1) * limit, page * limit),
    pagination: { page, limit, total: available, totalPages: Math.ceil(available / limit) },
    truncated: result.total > available,
    range: { from: range.from, to: range.to, days: range.days },
  };
}

// Dışa aktarma için satırların tamamı. Sınırı aşan aralık reddedilir (yarım dosya üretilmez).
async function exportRows(viewer, type, { from, to, departmentId } = {}, now = new Date()) {
  const range = parseRange({ from, to }, now);
  const scope = await scopeFor(viewer, type, departmentId);
  const result = await ROW_QUERIES[type](scope, range, REPORT_MAX_ROWS);

  if (result.total > REPORT_MAX_ROWS) {
    throw httpError(
      400,
      'EXPORT_TOO_LARGE',
      `Dışa aktarma en fazla ${REPORT_MAX_ROWS} satır olabilir (${result.total} satır). Daha kısa bir aralık seçin.`
    );
  }

  return { rows: result.rows, range: { from: range.from, to: range.to, days: range.days } };
}

module.exports = {
  REPORT_TYPES,
  SECTION_RULES,
  resolveScope,
  parseRange,
  roomUtilization,
  occupancy,
  summary,
  rows,
  exportRows,
};
