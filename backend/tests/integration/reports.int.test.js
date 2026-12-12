// Hafta 6 — Dashboard ve raporlar (RPT-01…07, K16–K18).
// Sabit bir haftanın verisi kurulur; her KPI elle hesaplanan değerle karşılaştırılır (RPT-06).
const request = require('supertest');
const { unzipSync, strFromU8 } = require('fflate');
const app = require('../../src/app');
const { prisma, resetTransactionalData, createUser, createDepartment, authHeaders } = require('./helpers');

// 2 Kasım 2026 Pazartesi … 8 Kasım 2026 Pazar (5 iş günü)
const RANGE = { from: '2026-11-02', to: '2026-11-08' };
const HOUR = 60 * 60 * 1000;

let admin;
let reception;
let manager;
let employeeA1;
let employeeA2;
let employeeB1;
let departmentA;
let departmentB;
let room;

const get = (user, roles, path, query = {}) =>
  request(app).get(`/api/reports${path}`).query(query).set(authHeaders(user, roles));

async function visit({ host, start, status, source = 'INVITED', checkedInAt = null, checkedOutAt = null, name }) {
  const visitor = await prisma.visitor.create({
    data: { fullName: name, email: 'int-rapor@example.com', phone: '05550000000', company: 'Demo A.Ş.' },
  });
  return prisma.visit.create({
    data: {
      visitorId: visitor.id,
      hostId: host.id,
      purpose: 'Rapor testi',
      scheduledStart: new Date(start),
      scheduledEnd: new Date(new Date(start).getTime() + 2 * HOUR),
      status,
      source,
      checkedInAt: checkedInAt && new Date(checkedInAt),
      checkedOutAt: checkedOutAt && new Date(checkedOutAt),
    },
  });
}

function attendance(user, checkInAt, checkOutAt, reviewStatus = 'NOT_REQUIRED') {
  return prisma.attendanceRecord.create({
    data: {
      userId: user.id,
      workDate: new Date(`${checkInAt.slice(0, 10)}T00:00:00.000Z`),
      checkInAt: new Date(checkInAt),
      checkOutAt: checkOutAt && new Date(checkOutAt),
      checkInMethod: 'QR_LOCATION',
      reviewStatus,
    },
  });
}

function reservation(user, startAt, endAt, status = 'ACTIVE', checkedInAt = null) {
  return prisma.reservation.create({
    data: {
      resourceId: room.id,
      userId: user.id,
      startAt: new Date(startAt),
      endAt: new Date(endAt),
      status,
      checkedInAt: checkedInAt && new Date(checkedInAt),
    },
  });
}

beforeAll(async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  await resetTransactionalData();

  admin = await createUser({ roles: ['ADMIN'] });
  reception = await createUser({ roles: ['RECEPTION'] });
  manager = await createUser({ roles: ['DEPT_MANAGER'] });
  departmentA = await createDepartment({ managerId: manager.id });
  departmentB = await createDepartment();
  await prisma.user.update({ where: { id: manager.id }, data: { departmentId: departmentA.id } });
  employeeA1 = await createUser({ departmentId: departmentA.id });
  employeeA2 = await createUser({ departmentId: departmentA.id });
  employeeB1 = await createUser({ departmentId: departmentB.id });
  room = await prisma.resource.create({ data: { name: `int-rapor-oda-${Date.now()}`, type: 'ROOM', capacity: 6 } });

  // Ziyaretler: 60 dk ve 30 dk süren iki ziyaret (ortalama 45), biri süresi dolmuş
  await visit({
    host: employeeA1,
    name: 'Ayşe Öztürk',
    start: '2026-11-02T07:00:00Z',
    status: 'CHECKED_OUT',
    checkedInAt: '2026-11-02T07:05:00Z', // 10:05 İstanbul
    checkedOutAt: '2026-11-02T08:05:00Z',
  });
  await visit({ host: employeeB1, name: 'Çağrı Işık', start: '2026-11-03T11:00:00Z', status: 'EXPIRED' });
  await visit({
    host: employeeA2,
    name: 'Şule Güneş',
    start: '2026-11-03T06:30:00Z',
    status: 'CHECKED_OUT',
    source: 'WALK_IN',
    checkedInAt: '2026-11-03T06:30:00Z', // 09:30 İstanbul
    checkedOutAt: '2026-11-03T07:00:00Z',
  });
  // Aralık dışı (sayılmaz)
  await visit({ host: employeeA1, name: 'Aralık Dışı', start: '2026-11-09T07:00:00Z', status: 'PLANNED' });

  // Devam: 540 + 480 + 420 dk; 09:15'ten sonra iki giriş (geç); reddedilen kayıt sayılmaz
  await attendance(employeeA1, '2026-11-02T05:00:00Z', '2026-11-02T14:00:00Z'); // 08:00–17:00
  await attendance(employeeA1, '2026-11-03T06:30:00Z', '2026-11-03T14:30:00Z'); // 09:30 geç
  await attendance(employeeB1, '2026-11-02T06:20:00Z', '2026-11-02T13:20:00Z'); // 09:20 geç
  await attendance(employeeA2, '2026-11-04T05:00:00Z', '2026-11-04T06:00:00Z', 'REJECTED');

  // Kargo: biri 90 dk sonra teslim, biri bekliyor
  await prisma.parcel.create({
    data: {
      recipientId: employeeA1.id,
      carrier: 'Demo Kargo',
      arrivedAt: new Date('2026-11-02T08:00:00Z'),
      status: 'DELIVERED',
      deliveredAt: new Date('2026-11-02T09:30:00Z'),
      deliveredToName: 'Kendisi',
    },
  });
  await prisma.parcel.create({
    data: { recipientId: employeeB1.id, carrier: 'Demo Kargo', arrivedAt: new Date('2026-11-04T08:00:00Z') },
  });

  // Rezervasyon: Pazartesi 09:00–11:00 (120 dk), Cumartesi (iş günü değil), iptal, otomatik iptal
  await reservation(employeeA1, '2026-11-02T06:00:00Z', '2026-11-02T08:00:00Z', 'ACTIVE', '2026-11-02T06:00:00Z');
  await reservation(employeeA1, '2026-11-07T07:00:00Z', '2026-11-07T08:00:00Z');
  await reservation(employeeB1, '2026-11-03T07:00:00Z', '2026-11-03T08:00:00Z', 'CANCELLED');
  await reservation(employeeB1, '2026-11-04T07:00:00Z', '2026-11-04T08:00:00Z', 'AUTO_CANCELLED');
});

afterAll(async () => {
  jest.restoreAllMocks();
  await resetTransactionalData();
  await prisma.resource.deleteMany({ where: { name: { startsWith: 'int-rapor-' } } });
  await prisma.$disconnect();
});

describe('Özet rapor (RPT-02, RPT-04, RPT-06)', () => {
  test('ADMIN: her KPI elle hesaplanan değere eşit', async () => {
    const res = await get(admin, ['ADMIN'], '/summary', RANGE);
    expect(res.status).toBe(200);
    const data = res.body.data;

    expect(data.range).toEqual({ from: '2026-11-02', to: '2026-11-08', days: 7 });
    expect(data.sections).toEqual(['visits', 'attendance', 'parcels', 'reservations']);

    expect(data.visits).toMatchObject({
      total: 3,
      walkIns: 1,
      checkedIn: 2,
      byStatus: { PLANNED: 0, CHECKED_IN: 0, CHECKED_OUT: 2, CANCELLED: 0, EXPIRED: 1 },
      averageDurationMinutes: 45,
    });
    expect(data.visits.peakHours[9].count).toBe(1);
    expect(data.visits.peakHours[10].count).toBe(1);

    expect(data.attendance).toEqual({
      employees: 2,
      presentDays: 3,
      totalWorkMinutes: 1440,
      averageWorkMinutes: 480,
      lateDays: 2,
      openRecords: 0,
    });

    expect(data.parcels).toEqual({
      total: 2,
      byStatus: { WAITING: 1, DELIVERED: 1, RETURNED: 0, CANCELLED: 0 },
      averageWaitMinutes: 90,
      waitingNow: 1,
    });

    const rooms = await prisma.resource.count({ where: { type: 'ROOM' } });
    expect(data.reservations).toMatchObject({
      total: 4,
      byStatus: { ACTIVE: 2, CANCELLED: 1, AUTO_CANCELLED: 1 },
      checkedIn: 1,
      roomUtilization: {
        reservedMinutes: 120,
        capacityMinutes: rooms * 5 * 600,
        rate: Math.round((120 / (rooms * 5 * 600)) * 1000) / 1000,
      },
    });

    expect(data.daily).toHaveLength(7);
    expect(data.daily[0]).toEqual({ date: '2026-11-02', visits: 1, attendance: 2, parcels: 1, reservations: 1 });
    expect(data.daily[1]).toEqual({ date: '2026-11-03', visits: 2, attendance: 1, parcels: 0, reservations: 1 });
  });

  test('DEPT_MANAGER: yalnızca kendi departmanı, kargo ve rezervasyon yok (K16)', async () => {
    const res = await get(manager, ['DEPT_MANAGER'], '/summary', RANGE);
    expect(res.status).toBe(200);
    const data = res.body.data;
    expect(data.sections).toEqual(['visits', 'attendance']);
    expect(data.parcels).toBeUndefined();
    expect(data.visits).toMatchObject({ total: 2, averageDurationMinutes: 45 });
    expect(data.attendance).toMatchObject({ employees: 1, presentDays: 2, totalWorkMinutes: 1020, lateDays: 1 });
  });

  test('RECEPTION: ziyaret ve kargo', async () => {
    const res = await get(reception, ['RECEPTION'], '/summary', RANGE);
    expect(res.body.data.sections).toEqual(['visits', 'parcels']);
  });

  test('ADMIN departman filtresi', async () => {
    const res = await get(admin, ['ADMIN'], '/summary', { ...RANGE, departmentId: departmentB.id });
    expect(res.body.data.visits.total).toBe(1);
    expect(res.body.data.attendance.totalWorkMinutes).toBe(420);
    expect(res.body.data.parcels.waitingNow).toBe(1);
    expect(res.body.data.reservations.total).toBe(2);
  });

  test('yetki ve doğrulama hataları', async () => {
    expect((await get(employeeA1, ['EMPLOYEE'], '/summary', RANGE)).status).toBe(403);

    const otherDepartment = await get(manager, ['DEPT_MANAGER'], '/summary', { ...RANGE, departmentId: departmentB.id });
    expect(otherDepartment.status).toBe(404);
    expect(otherDepartment.body.code).toBe('DEPARTMENT_NOT_FOUND');

    const reversed = await get(admin, ['ADMIN'], '/summary', { from: '2026-11-08', to: '2026-11-02' });
    expect(reversed.body.code).toBe('INVALID_RANGE');

    const tooLong = await get(admin, ['ADMIN'], '/summary', { from: '2026-01-01', to: '2026-12-01' });
    expect(tooLong.body.code).toBe('RANGE_TOO_LONG');

    const badDate = await get(admin, ['ADMIN'], '/summary', { from: '2026-02-30' });
    expect(badDate.body.code).toBe('VALIDATION_ERROR');
  });
});

describe('Anlık doluluk (RPT-01, K18)', () => {
  beforeAll(async () => {
    const now = Date.now();
    // Bugün açık kayıt (içeride) ve dün açık kalmış kayıt (sayılmaz)
    await prisma.attendanceRecord.create({
      data: {
        userId: employeeA1.id,
        workDate: new Date(new Date(now + 3 * HOUR).toISOString().slice(0, 10)),
        checkInAt: new Date(now - 60 * 1000),
        checkInMethod: 'QR_LOCATION',
      },
    });
    await prisma.attendanceRecord.create({
      data: {
        userId: employeeA2.id,
        workDate: new Date(new Date(now - 45 * HOUR).toISOString().slice(0, 10)),
        checkInAt: new Date(now - 48 * HOUR),
        checkInMethod: 'QR_ONLY',
      },
    });
    await visit({
      host: employeeB1,
      name: 'İçerideki Ziyaretçi',
      start: new Date(now - 30 * 60 * 1000).toISOString(),
      status: 'CHECKED_IN',
      checkedInAt: new Date(now - 60 * 1000).toISOString(),
    });
  });

  test('ADMIN ve RECEPTION herkesi, departman kırılımıyla görür', async () => {
    for (const [user, roles] of [
      [admin, ['ADMIN']],
      [reception, ['RECEPTION']],
    ]) {
      const res = await get(user, roles, '/occupancy');
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ employeesInside: 1, visitorsInside: 1, total: 2 });
      expect(res.body.data.byDepartment).toEqual(
        expect.arrayContaining([
          { departmentId: departmentA.id, name: departmentA.name, employees: 1, visitors: 0 },
          { departmentId: departmentB.id, name: departmentB.name, employees: 0, visitors: 1 },
        ])
      );
    }
  });

  test('yönetici yalnızca kendi departmanını görür; çalışan 403', async () => {
    const res = await get(manager, ['DEPT_MANAGER'], '/occupancy');
    expect(res.body.data).toMatchObject({ employeesInside: 1, visitorsInside: 0 });
    expect(res.body.data.byDepartment).toHaveLength(1);

    expect((await get(employeeA1, ['EMPLOYEE'], '/occupancy')).status).toBe(403);
  });
});

describe('Rapor satırları (RPT-03, RPT-07)', () => {
  test('ziyaret satırlarında iletişim bilgisi yok; sayfalama çalışır', async () => {
    const res = await get(admin, ['ADMIN'], '/visits', { ...RANGE, limit: 2 });
    expect(res.status).toBe(200);
    expect(res.body.pagination).toEqual({ page: 1, limit: 2, total: 3, totalPages: 2 });
    expect(res.body.truncated).toBe(false);
    const text = JSON.stringify(res.body.data);
    expect(text).not.toContain('example.com');
    expect(text).not.toContain('0555');
    expect(res.body.data[0]).toMatchObject({ visitorName: 'Ayşe Öztürk', durationMinutes: 60 });
  });

  test('devam satırlarında geç kalma günün ilk girişine göre', async () => {
    const res = await get(admin, ['ADMIN'], '/attendance', RANGE);
    const late = res.body.data.filter((row) => row.isLate).map((row) => row.date).sort();
    expect(late).toEqual(['2026-11-02', '2026-11-03']);
    const rejected = res.body.data.find((row) => row.reviewStatus === 'REJECTED');
    expect(rejected.workMinutes).toBeNull();
  });

  test('rol kapsamı: yönetici kargo raporunu alamaz, bilinmeyen tür 404', async () => {
    expect((await get(manager, ['DEPT_MANAGER'], '/parcels', RANGE)).status).toBe(403);
    expect((await get(reception, ['RECEPTION'], '/attendance', RANGE)).status).toBe(403);
    expect((await get(admin, ['ADMIN'], '/maaslar', RANGE)).body.code).toBe('REPORT_NOT_FOUND');
  });
});

describe('Dışa aktarma (RPT-05, K17, AUD-01)', () => {
  test('Excel: geçerli xlsx, Türkçe karakterler, audit kaydı', async () => {
    const res = await get(admin, ['ADMIN'], '/visits/export', { ...RANGE, format: 'xlsx' })
      .buffer(true)
      .parse((response, callback) => {
        const chunks = [];
        response.on('data', (chunk) => chunks.push(chunk));
        response.on('end', () => callback(null, Buffer.concat(chunks)));
      });

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('spreadsheetml');
    expect(res.headers['content-disposition']).toBe('attachment; filename="rapor-visits-2026-11-02_2026-11-08.xlsx"');

    const files = unzipSync(new Uint8Array(res.body));
    expect(Object.keys(files)).toEqual(expect.arrayContaining(['[Content_Types].xml', 'xl/workbook.xml']));
    const sheet = strFromU8(files['xl/worksheets/sheet1.xml']);
    expect(sheet).toContain('Ziyaretçi');
    expect(sheet).toContain('Şule Güneş');
    expect(sheet).toContain('Çağrı Işık');
    expect(sheet).not.toContain('example.com');
    expect(sheet.match(/<row /g)).toHaveLength(4); // başlık + 3 satır

    const audit = await prisma.auditLog.findFirst({ where: { action: 'REPORT_EXPORTED', actorId: admin.id } });
    expect(audit).toMatchObject({ entityType: 'REPORT' });
    expect(audit.metadata).toMatchObject({ type: 'visits', format: 'xlsx', from: '2026-11-02', to: '2026-11-08', rows: 3 });
  });

  test('PDF: geçerli dosya, Türkçe yazı tipi gömülü', async () => {
    const res = await get(manager, ['DEPT_MANAGER'], '/attendance/export', { ...RANGE, format: 'pdf' })
      .buffer(true)
      .parse((response, callback) => {
        const chunks = [];
        response.on('data', (chunk) => chunks.push(chunk));
        response.on('end', () => callback(null, Buffer.concat(chunks)));
      });

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('application/pdf');
    expect(res.body.subarray(0, 5).toString()).toBe('%PDF-');
    expect(res.body.toString('latin1')).toContain('DejaVuSans');
    expect(await prisma.auditLog.count({ where: { action: 'REPORT_EXPORTED', actorId: manager.id } })).toBe(1);
  });

  // H8-6 (#157): yönetici adres satırında başka departmanın kimliğini verse de o departmanın dökümünü alamaz.
  test('yönetici başka departman için dışa aktarma isteyemez: 404, dosya ve audit yok', async () => {
    const before = await prisma.auditLog.count({ where: { action: 'REPORT_EXPORTED' } });
    for (const format of ['xlsx', 'pdf']) {
      const res = await get(manager, ['DEPT_MANAGER'], '/visits/export', { ...RANGE, format, departmentId: departmentB.id });
      expect(res.status).toBe(404);
      expect(res.headers['content-disposition']).toBeUndefined();
    }
    expect(await prisma.auditLog.count({ where: { action: 'REPORT_EXPORTED' } })).toBe(before);
  });

  test('yetkisiz dışa aktarma 403 ve audit yazılmaz; geçersiz biçim 400', async () => {
    const before = await prisma.auditLog.count({ where: { action: 'REPORT_EXPORTED' } });
    expect((await get(manager, ['DEPT_MANAGER'], '/parcels/export', { ...RANGE, format: 'xlsx' })).status).toBe(403);
    expect((await get(admin, ['ADMIN'], '/visits/export', { ...RANGE, format: 'csv' })).body.code).toBe('VALIDATION_ERROR');
    expect(await prisma.auditLog.count({ where: { action: 'REPORT_EXPORTED' } })).toBe(before);
  });
});
