// Hafta 7 — Acil durum ve tahliye takibi (EMG-01…05, K20)
const request = require('supertest');
const app = require('../../src/app');
const { istanbulDateString, istanbulDayStart } = require('../../src/utils/istanbulTime');
const { prisma, resetTransactionalData, createUser, createDepartment, authHeaders, flushBackground } = require('./helpers');

const HOUR = 60 * 60 * 1000;
let admin;
let reception;
let manager;
let employee;
let insideA;
let insideB;
let department;

const api = (user, roles) => ({
  get: (path) => request(app).get(`/api/emergencies${path}`).set(authHeaders(user, roles)),
  post: (path, body = {}) => request(app).post(`/api/emergencies${path}`).set(authHeaders(user, roles)).send(body),
  patch: (path, body) => request(app).patch(`/api/emergencies${path}`).set(authHeaders(user, roles)).send(body),
});

async function checkIn(user, at, { checkOutAt = null, reviewStatus = 'NOT_REQUIRED' } = {}) {
  return prisma.attendanceRecord.create({
    data: {
      userId: user.id,
      workDate: new Date(`${at.toISOString().slice(0, 10)}T00:00:00.000Z`),
      checkInAt: at,
      checkOutAt,
      checkInMethod: 'QR_LOCATION',
      reviewStatus,
    },
  });
}

async function visitInside(host, name, checkedInAt, status = 'CHECKED_IN') {
  const visitor = await prisma.visitor.create({ data: { fullName: name, email: 'int-acil@example.com', company: 'Demo A.Ş.' } });
  return prisma.visit.create({
    data: {
      visitorId: visitor.id,
      hostId: host.id,
      purpose: 'Acil durum testi',
      scheduledStart: checkedInAt,
      scheduledEnd: new Date(checkedInAt.getTime() + 2 * HOUR),
      status,
      checkedInAt,
      checkedOutAt: status === 'CHECKED_OUT' ? new Date() : null,
    },
  });
}

beforeAll(async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  await resetTransactionalData();
  admin = await createUser({ roles: ['ADMIN'] });
  reception = await createUser({ roles: ['RECEPTION'] });
  manager = await createUser({ roles: ['DEPT_MANAGER'] });
  department = await createDepartment({ managerId: manager.id });
  employee = await createUser({ departmentId: department.id });
  insideA = await createUser({ departmentId: department.id });
  insideB = await createUser();
});

beforeEach(async () => {
  await prisma.emergencyEvent.deleteMany();
  await prisma.visit.deleteMany();
  await prisma.visitor.deleteMany();
  await prisma.attendanceRecord.deleteMany();
  await prisma.notification.deleteMany();
});

afterAll(async () => {
  jest.restoreAllMocks();
  await resetTransactionalData();
  await prisma.$disconnect();
});

// Saatler "şimdi"ye birkaç saniye uzaklıkta: test İstanbul'da gece yarısına yakın çalışsa da
// içerideki kayıtlar bugüne düşer. Dünden kalan açık kayıt dünün öğleden sonrasına yazılır.
async function seedInside() {
  const now = Date.now();
  const sec = (n) => new Date(now - n * 1000);
  const yesterday = new Date(istanbulDayStart(istanbulDateString(new Date(now))).getTime() - 6 * HOUR);
  await checkIn(insideA, sec(9));
  await checkIn(insideB, sec(8));
  // Sayılmayanlar: çıkış yapmış, reddedilmiş, dünden açık kalmış
  await checkIn(employee, sec(7), { checkOutAt: sec(6) });
  await checkIn(manager, sec(5), { reviewStatus: 'REJECTED' });
  await checkIn(reception, yesterday);
  const visit = await visitInside(insideA, 'Ayşe Öztürk', sec(4));
  await visitInside(insideA, 'Çıkmış Ziyaretçi', sec(3), 'CHECKED_OUT');
  return { visit };
}

describe('Acil durum', () => {
  test('başlatma anında içerideki çalışan ve ziyaretçiler listelenir, bildirim gider, audit yazılır', async () => {
    const { visit } = await seedInside();
    const res = await api(admin, ['ADMIN']).post('', { note: 'Tatbikat' });
    expect(res.status).toBe(201);
    const event = res.body.data;
    expect(event).toMatchObject({ status: 'ACTIVE', note: 'Tatbikat', counts: { total: 3, UNVERIFIED: 3, CHECKED: 0, EVACUATED: 0 } });

    const employees = event.people.filter((person) => person.personType === 'EMPLOYEE').map((person) => person.userId);
    expect(employees.sort()).toEqual([insideA.id, insideB.id].sort());
    const visitor = event.people.find((person) => person.personType === 'VISITOR');
    expect(visitor).toMatchObject({ visitId: visit.id, name: 'Ayşe Öztürk', company: 'Demo A.Ş.', department: department.name });
    expect(visitor).not.toHaveProperty('email');

    await flushBackground(100);
    const notified = await prisma.notification.findMany({ where: { type: 'EMERGENCY_STARTED' } });
    const byUser = Object.fromEntries(notified.map((item) => [item.userId, item.link]));
    expect(byUser[admin.id]).toBe('/admin/emergency');
    expect(byUser[reception.id]).toBe('/reception/emergency');
    expect(byUser[manager.id]).toBeNull();
    expect(byUser[employee.id]).toBeUndefined();

    const audit = await prisma.auditLog.findFirst({ where: { action: 'EMERGENCY_STARTED', entityId: event.id } });
    expect(audit.metadata).toEqual({ employees: 2, visitors: 1 });
  });

  test('aynı anda tek açık olay: eşzamanlı başlatmalardan yalnızca biri kabul edilir', async () => {
    const results = await Promise.all([1, 2, 3].map(() => api(admin, ['ADMIN']).post('')));
    expect(results.map((res) => res.status).sort()).toEqual([201, 409, 409]);
    expect(results.find((res) => res.status === 409).body.code).toBe('EMERGENCY_ALREADY_ACTIVE');
    expect(await prisma.emergencyEvent.count({ where: { status: 'ACTIVE' } })).toBe(1);
  });

  test('resepsiyon işaretler; geçmiş ve audit tutulur; aynı durum tekrar yazılmaz', async () => {
    await seedInside();
    const { body } = await api(admin, ['ADMIN']).post('');
    const person = body.data.people.find((item) => item.userId === insideA.id);
    const path = `/${body.data.id}/people/${person.id}`;

    const first = await api(reception, ['RECEPTION']).patch(path, { status: 'CHECKED' });
    expect(first.status).toBe(200);
    // Yanıt güncel olaydır: ekran sayaçları ve liste bununla yenilenir.
    expect(first.body.data).toMatchObject({ id: body.data.id, status: 'ACTIVE', counts: { CHECKED: 1, UNVERIFIED: 2 } });
    const marked = (res) => res.body.data.people.find((item) => item.id === person.id);
    expect(marked(first)).toMatchObject({ status: 'CHECKED', markedBy: `${reception.firstName} ${reception.lastName}`, changeCount: 1 });

    await api(admin, ['ADMIN']).patch(path, { status: 'EVACUATED' });
    const again = await api(admin, ['ADMIN']).patch(path, { status: 'EVACUATED' });
    expect(marked(again).changeCount).toBe(2);

    const changes = await prisma.emergencyStatusChange.findMany({ where: { personId: person.id }, orderBy: { changedAt: 'asc' } });
    expect(changes.map((change) => [change.fromStatus, change.toStatus])).toEqual([
      ['UNVERIFIED', 'CHECKED'],
      ['CHECKED', 'EVACUATED'],
    ]);
    expect(await prisma.auditLog.count({ where: { action: 'EMERGENCY_PERSON_MARKED' } })).toBe(2);

    const active = await api(reception, ['RECEPTION']).get('/active');
    expect(active.body.data.counts).toMatchObject({ EVACUATED: 1, UNVERIFIED: 2 });
  });

  test('eşzamanlı işaretlemede geçmiş tutarlı kalır', async () => {
    await seedInside();
    const { body } = await api(admin, ['ADMIN']).post('');
    const person = body.data.people[0];
    const path = `/${body.data.id}/people/${person.id}`;
    await Promise.all([
      api(admin, ['ADMIN']).patch(path, { status: 'CHECKED' }),
      api(reception, ['RECEPTION']).patch(path, { status: 'EVACUATED' }),
    ]);
    const changes = await prisma.emergencyStatusChange.findMany({ where: { personId: person.id }, orderBy: { changedAt: 'asc' } });
    const final = await prisma.emergencyPerson.findUnique({ where: { id: person.id } });
    expect(changes[0].fromStatus).toBe('UNVERIFIED');
    for (let i = 1; i < changes.length; i += 1) expect(changes[i].fromStatus).toBe(changes[i - 1].toStatus);
    expect(changes.at(-1).toStatus).toBe(final.status);
  });

  test('yetki: çalışan ve yönetici liste göremez, resepsiyon başlatamaz ve sonlandıramaz', async () => {
    const { body } = await api(admin, ['ADMIN']).post('');
    expect((await api(employee, ['EMPLOYEE']).get('/active')).status).toBe(403);
    expect((await api(manager, ['DEPT_MANAGER']).get(`/${body.data.id}`)).status).toBe(403);
    expect((await api(reception, ['RECEPTION']).post('')).status).toBe(403);
    expect((await api(reception, ['RECEPTION']).post(`/${body.data.id}/end`)).status).toBe(403);
    expect((await api(reception, ['RECEPTION']).get(`/${body.data.id}/report`)).status).toBe(403);
    expect((await api(reception, ['RECEPTION']).get('')).status).toBe(403);
  });

  test('sonlandırma: olay kapanır, sonra işaretleme ve ikinci sonlandırma 409; rapor PDF', async () => {
    await seedInside();
    const { body } = await api(admin, ['ADMIN']).post('');
    const id = body.data.id;

    const ended = await api(admin, ['ADMIN']).post(`/${id}/end`, { note: 'Tatbikat bitti' });
    expect(ended.status).toBe(200);
    expect(ended.body.data).toMatchObject({ status: 'ENDED', endNote: 'Tatbikat bitti' });
    expect(ended.body.data.endedAt).toBeTruthy();

    const late = await api(reception, ['RECEPTION']).patch(`/${id}/people/${body.data.people[0].id}`, { status: 'CHECKED' });
    expect(late.status).toBe(409);
    expect(late.body.code).toBe('EMERGENCY_NOT_ACTIVE');
    expect((await api(admin, ['ADMIN']).post(`/${id}/end`)).body.code).toBe('EMERGENCY_NOT_ACTIVE');
    expect((await api(admin, ['ADMIN']).get('/active')).body.data).toBeNull();

    const history = await api(admin, ['ADMIN']).get('');
    expect(history.body.data[0]).toMatchObject({ id, status: 'ENDED', counts: { total: 3 } });
    expect(history.body.data[0]).not.toHaveProperty('people');

    const pdf = await api(admin, ['ADMIN']).get(`/${id}/report`).buffer(true).parse((res, done) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => done(null, Buffer.concat(chunks)));
    });
    expect(pdf.status).toBe(200);
    expect(pdf.headers['content-type']).toBe('application/pdf');
    expect(pdf.body.subarray(0, 5).toString()).toBe('%PDF-');
    expect(await prisma.auditLog.count({ where: { action: 'REPORT_EXPORTED', entityType: 'EMERGENCY', entityId: id } })).toBe(1);

    // Yeni olay başlatılabilir
    expect((await api(admin, ['ADMIN']).post('')).status).toBe(201);
  });

  test('bilinmeyen olay ve kişi 404', async () => {
    const missing = '00000000-0000-4000-8000-000000000000';
    expect((await api(admin, ['ADMIN']).get(`/${missing}`)).body.code).toBe('EMERGENCY_NOT_FOUND');
    expect((await api(admin, ['ADMIN']).get('/abc')).status).toBe(404);
    const { body } = await api(admin, ['ADMIN']).post('');
    const res = await api(admin, ['ADMIN']).patch(`/${body.data.id}/people/${missing}`, { status: 'CHECKED' });
    expect(res.status).toBe(404);
    expect(res.body.code).toBe('EMERGENCY_PERSON_NOT_FOUND');
    expect((await api(admin, ['ADMIN']).patch(`/${body.data.id}/people/${missing}`, { status: 'GONE' })).status).toBe(400);
  });
});

// H8-6 (#157): kişi kimliği yalnızca kendi olayında geçerlidir. Kapanmış bir olaydaki kişinin
// kimliği açık olayın adresiyle gönderilirse o kişi işaretlenmez.
test('başka (kapanmış) olaydaki kişinin kimliği açık olayda kullanılamaz: 404, kayıt değişmez', async () => {
  await checkIn(insideA, new Date(Date.now() - HOUR));
  const first = await api(admin, ['ADMIN']).post('');
  const oldPerson = first.body.data.people[0];
  expect((await api(admin, ['ADMIN']).post(`/${first.body.data.id}/end`)).status).toBe(200);

  const second = await api(admin, ['ADMIN']).post('');
  expect(second.status).toBe(201);
  const res = await api(reception, ['RECEPTION']).patch(`/${second.body.data.id}/people/${oldPerson.id}`, { status: 'EVACUATED' });
  expect(res.status).toBe(404);
  expect(res.body.code).toBe('EMERGENCY_PERSON_NOT_FOUND');

  const stored = await prisma.emergencyPerson.findUnique({ where: { id: oldPerson.id } });
  expect(stored.status).toBe('UNVERIFIED');
  expect(await prisma.emergencyStatusChange.count({ where: { personId: oldPerson.id } })).toBe(0);
});
