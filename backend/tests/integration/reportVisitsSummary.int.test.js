// #172 — Rapor özetindeki ziyaret bölümü. Sayım veritabanına taşınmadan önce yazıldı ve eski
// uygulamada yeşildi; yeni uygulama aynı yanıtı vermelidir. Sınır vakaları: İstanbul gün ve
// saat sınırı (UTC 21:00), yarım dakikaya denk gelen süreler, çıkışı olmayan giriş, boş kapsam.
const request = require('supertest');
const app = require('../../src/app');
const { prisma, resetTransactionalData, createUser, createDepartment, authHeaders } = require('./helpers');

// 5 Ekim 2026 Pazartesi … 11 Ekim 2026 Pazar (İstanbul)
const RANGE = { from: '2026-10-05', to: '2026-10-11' };

let admin;
let manager;
let managerWithoutDepartment;
let employeeA;
let employeeB;
let departmentA;
let departmentEmpty;

const summary = (user, roles, query = RANGE) =>
  request(app).get('/api/reports/summary').query(query).set(authHeaders(user, roles));

async function visit({ host, start, status = 'PLANNED', source = 'INVITED', checkedInAt = null, checkedOutAt = null }) {
  const visitor = await prisma.visitor.create({
    data: { fullName: 'Sınır Ziyaretçi', email: 'int-sinir@example.com', phone: '05550000000' },
  });
  return prisma.visit.create({
    data: {
      visitorId: visitor.id,
      hostId: host.id,
      purpose: 'Sınır testi',
      scheduledStart: new Date(start),
      scheduledEnd: new Date(new Date(start).getTime() + 60 * 60 * 1000),
      status,
      source,
      checkedInAt: checkedInAt && new Date(checkedInAt),
      checkedOutAt: checkedOutAt && new Date(checkedOutAt),
    },
  });
}

const zeroHours = () => Array.from({ length: 24 }, (_, hour) => ({ hour, count: 0 }));

beforeAll(async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  await resetTransactionalData();

  admin = await createUser({ roles: ['ADMIN'] });
  manager = await createUser({ roles: ['DEPT_MANAGER'] });
  managerWithoutDepartment = await createUser({ roles: ['DEPT_MANAGER'] });
  departmentA = await createDepartment({ managerId: manager.id });
  const departmentB = await createDepartment();
  departmentEmpty = await createDepartment();
  employeeA = await createUser({ departmentId: departmentA.id });
  employeeB = await createUser({ departmentId: departmentB.id });

  // Aralığın başı: İstanbul 4 Ekim 23:59:59.999 (dışarıda) ve 5 Ekim 00:00 (içeride)
  await visit({ host: employeeA, start: '2026-10-04T20:59:59.999Z' });
  // 30 sn: yarım dakika yukarı yuvarlanır (1 dk). Giriş İstanbul 00:00 (saat 0).
  await visit({
    host: employeeA,
    start: '2026-10-04T21:00:00.000Z',
    status: 'CHECKED_OUT',
    checkedInAt: '2026-10-04T21:00:00.000Z',
    checkedOutAt: '2026-10-04T21:00:30.000Z',
  });
  // 150 sn: 2,5 dk -> 3 dk. Giriş İstanbul 23:59:59.999 (saat 23).
  await visit({
    host: employeeA,
    start: '2026-10-06T08:00:00.000Z',
    status: 'CHECKED_OUT',
    source: 'WALK_IN',
    checkedInAt: '2026-10-06T20:59:59.999Z',
    checkedOutAt: '2026-10-06T21:02:29.999Z',
  });
  // 61 dk, başka departman. Giriş İstanbul 10:00.
  await visit({
    host: employeeB,
    start: '2026-10-07T07:00:00.000Z',
    status: 'CHECKED_OUT',
    checkedInAt: '2026-10-07T07:00:00.000Z',
    checkedOutAt: '2026-10-07T08:01:00.000Z',
  });
  // Çıkışı olmayan giriş: girişe sayılır, süreye sayılmaz. Giriş İstanbul 12:15.
  await visit({
    host: employeeB,
    start: '2026-10-08T09:00:00.000Z',
    status: 'CHECKED_IN',
    source: 'WALK_IN',
    checkedInAt: '2026-10-08T09:15:00.000Z',
  });
  await visit({ host: employeeA, start: '2026-10-09T09:00:00.000Z', status: 'CANCELLED' });
  await visit({ host: employeeB, start: '2026-10-10T09:00:00.000Z', status: 'EXPIRED' });
  // Aralığın sonu: İstanbul 11 Ekim 23:59:59.999 (içeride) ve 12 Ekim 00:00 (dışarıda)
  await visit({ host: employeeA, start: '2026-10-11T20:59:59.999Z' });
  await visit({ host: employeeA, start: '2026-10-11T21:00:00.000Z' });
});

afterAll(async () => {
  jest.restoreAllMocks();
  await resetTransactionalData();
  await prisma.$disconnect();
});

test('ADMIN: bütün sayılar ve sınır vakaları', async () => {
  const res = await summary(admin, ['ADMIN']);
  expect(res.status).toBe(200);

  const peakHours = zeroHours();
  peakHours[0].count = 1;
  peakHours[10].count = 1;
  peakHours[12].count = 1;
  peakHours[23].count = 1;
  expect(res.body.data.visits).toEqual({
    total: 7,
    walkIns: 2,
    checkedIn: 4,
    byStatus: { PLANNED: 1, CHECKED_IN: 1, CHECKED_OUT: 3, CANCELLED: 1, EXPIRED: 1 },
    // (1 + 3 + 61) / 3 = 21,67
    averageDurationMinutes: 22,
    peakHours,
  });
  expect(res.body.data.daily.map((point) => [point.date, point.visits])).toEqual([
    ['2026-10-05', 1],
    ['2026-10-06', 1],
    ['2026-10-07', 1],
    ['2026-10-08', 1],
    ['2026-10-09', 1],
    ['2026-10-10', 1],
    ['2026-10-11', 1],
  ]);
});

test('DEPT_MANAGER: yalnızca yönettiği departmanın ziyaretleri', async () => {
  const res = await summary(manager, ['DEPT_MANAGER']);
  expect(res.status).toBe(200);
  const peakHours = zeroHours();
  peakHours[0].count = 1;
  peakHours[23].count = 1;
  expect(res.body.data.visits).toEqual({
    total: 4,
    walkIns: 1,
    checkedIn: 2,
    byStatus: { PLANNED: 1, CHECKED_IN: 0, CHECKED_OUT: 2, CANCELLED: 1, EXPIRED: 0 },
    // (1 + 3) / 2
    averageDurationMinutes: 2,
    peakHours,
  });
  expect(res.body.data.daily.map((point) => point.visits)).toEqual([1, 1, 0, 0, 1, 0, 1]);
});

const EMPTY_VISITS = {
  total: 0,
  walkIns: 0,
  checkedIn: 0,
  byStatus: { PLANNED: 0, CHECKED_IN: 0, CHECKED_OUT: 0, CANCELLED: 0, EXPIRED: 0 },
  averageDurationMinutes: null,
  peakHours: zeroHours(),
};

test('Departmanı olmayan yönetici: boş bölüm', async () => {
  const res = await summary(managerWithoutDepartment, ['DEPT_MANAGER']);
  expect(res.status).toBe(200);
  expect(res.body.data.visits).toEqual(EMPTY_VISITS);
  expect(res.body.data.daily.every((point) => point.visits === 0)).toBe(true);
});

test('Ziyareti olmayan departman filtresi: ortalama null', async () => {
  const res = await summary(admin, ['ADMIN'], { ...RANGE, departmentId: departmentEmpty.id });
  expect(res.status).toBe(200);
  expect(res.body.data.visits).toEqual(EMPTY_VISITS);
});
