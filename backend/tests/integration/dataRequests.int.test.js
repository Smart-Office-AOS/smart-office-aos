// Hafta 7 — KVKK veri talepleri (K24, #144)
const request = require('supertest');
const app = require('../../src/app');
const crypto = require('crypto');
const { prisma, resetTransactionalData, createUser, authHeaders, flushBackground } = require('./helpers');

const DAY = 24 * 60 * 60 * 1000;
let admin;
let reception;
let employee;
let other;

const api = (user) => ({
  get: (path) => request(app).get(`/api/data-requests${path}`).set(authHeaders(user)),
  post: (path, body = {}) => request(app).post(`/api/data-requests${path}`).set(authHeaders(user)).send(body),
});

async function createVisitor({ status = 'CHECKED_OUT' } = {}) {
  const visitor = await prisma.visitor.create({
    data: { fullName: 'Deneme Ziyaretçi', email: 'int-kvkk-ziyaretci@example.com', phone: '05551112233', company: 'Örnek Ltd.' },
  });
  const start = new Date(Date.now() - 3 * DAY);
  await prisma.visit.create({
    data: {
      visitorId: visitor.id,
      hostId: employee.id,
      purpose: 'KVKK testi',
      scheduledStart: start,
      scheduledEnd: new Date(start.getTime() + 60 * 60 * 1000),
      status,
      checkedInAt: status === 'PLANNED' ? null : start,
      checkedOutAt: status === 'CHECKED_OUT' ? new Date(start.getTime() + 30 * 60 * 1000) : null,
    },
  });
  return visitor;
}

beforeAll(async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  await resetTransactionalData();
  admin = await createUser({ roles: ['ADMIN'] });
  reception = await createUser({ roles: ['RECEPTION'] });
  employee = await createUser();
  other = await createUser();
});

beforeEach(async () => {
  await prisma.dataRequest.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.visit.deleteMany();
  await prisma.visitor.deleteMany();
});

afterAll(async () => {
  jest.restoreAllMocks();
  await resetTransactionalData();
  await prisma.$disconnect();
});

test('Çalışan kendisi için erişim talebi açmalı; ADMIN onaylayınca JSON döküm almalı', async () => {
  await prisma.leaveRequest.create({
    data: { userId: employee.id, type: 'ANNUAL', startDate: new Date('2026-11-02'), endDate: new Date('2026-11-03'), description: 'Tatil' },
  });

  const created = await api(employee).post('/', { type: 'ACCESS', description: 'Hakkımdaki tüm verilerin kopyasını istiyorum.' });
  expect(created.status).toBe(201);
  const req = created.body.data;
  expect(req).toMatchObject({ type: 'ACCESS', subjectType: 'EMPLOYEE', userId: employee.id, status: 'PENDING', overdue: false });
  expect(new Date(req.dueAt) - new Date(req.createdAt)).toBe(30 * DAY);

  await flushBackground();
  const adminNote = await prisma.notification.findFirst({ where: { userId: admin.id, type: 'DATA_REQUEST_CREATED' } });
  expect(adminNote.link).toBe('/admin/data-requests');

  const dup = await api(employee).post('/', { type: 'ACCESS', description: 'Aynı talebi bir daha açıyorum.' });
  expect(dup.status).toBe(409);
  expect(dup.body.code).toBe('DATA_REQUEST_DUPLICATE');

  const mine = await api(employee).get('/me');
  expect(mine.body.data.map((r) => r.id)).toEqual([req.id]);
  expect((await api(other).get('/me')).body.data).toEqual([]);
  expect((await api(other).get(`/${req.id}`)).status).toBe(404);
  expect((await api(employee).get('/')).status).toBe(403);

  const decided = await api(admin).post(`/${req.id}/decide`, { decision: 'APPROVED' });
  expect(decided.status).toBe(200);
  expect(decided.body.data.status).toBe('APPROVED');
  const dump = decided.body.data.export;
  expect(dump.data.profile).toMatchObject({ id: employee.id, email: employee.email });
  expect(dump.data.leaveRequests).toHaveLength(1);
  expect(JSON.stringify(dump)).not.toContain('passwordHash');
  expect(JSON.stringify(dump)).not.toContain(employee.passwordHash);

  const again = await api(admin).post(`/${req.id}/decide`, { decision: 'REJECTED', note: 'İkinci karar' });
  expect(again.status).toBe(409);
  expect(again.body.code).toBe('DATA_REQUEST_ALREADY_DECIDED');

  await flushBackground();
  const decidedNote = await prisma.notification.findFirst({ where: { userId: employee.id, type: 'DATA_REQUEST_DECIDED' } });
  expect(decidedNote.link).toBe('/portal/data-requests');

  // Kişi dökümü sonradan indirebilir; başkası indiremez.
  const download = await api(employee).get(`/${req.id}/export`);
  expect(download.status).toBe(200);
  expect(download.headers['content-disposition']).toMatch(/kvkk-veri-dokumu-/);
  expect(download.body.data.profile.id).toBe(employee.id);
  expect((await api(other).get(`/${req.id}/export`)).status).toBe(404);

  const audits = await prisma.auditLog.findMany({ where: { entityId: req.id }, orderBy: { createdAt: 'asc' } });
  expect(audits.map((a) => a.action)).toEqual(['DATA_REQUEST_CREATED', 'DATA_REQUEST_DECIDED', 'REPORT_EXPORTED']);
  expect(audits[1].metadata).toMatchObject({ type: 'ACCESS', decision: 'APPROVED', anonymized: false, exported: true });
});

test('Resepsiyon ziyaretçi adına silme talebi açmalı; onayda ziyaretçi anonimleşmeli, ziyaret kalmalı', async () => {
  const visitor = await createVisitor();

  const search = await api(reception).get('/visitors?search=deneme');
  expect(search.status).toBe(200);
  expect(search.body.data[0]).toMatchObject({ id: visitor.id, email: 'i***@example.com' });
  expect((await api(employee).get('/visitors?search=deneme')).status).toBe(403);

  const forbidden = await api(employee).post('/', {
    type: 'ERASURE', subjectType: 'VISITOR', visitorId: visitor.id, description: 'Ziyaretçi verisinin silinmesini istiyor.',
  });
  expect(forbidden.status).toBe(403);

  const created = await api(reception).post('/', {
    type: 'ERASURE', subjectType: 'VISITOR', visitorId: visitor.id, description: 'Ziyaretçi verisinin silinmesini istiyor.',
  });
  expect(created.status).toBe(201);
  const id = created.body.data.id;
  expect(created.body.data).toMatchObject({ subjectType: 'VISITOR', visitorId: visitor.id, subjectName: 'Deneme Ziyaretçi' });

  // Resepsiyon açtığı talebi kendi listesinde görür.
  expect((await api(reception).get('/me')).body.data.map((r) => r.id)).toEqual([id]);

  const noNote = await api(admin).post(`/${id}/decide`, { decision: 'REJECTED' });
  expect(noNote.status).toBe(400);
  expect(noNote.body.code).toBe('NOTE_REQUIRED');

  const approved = await api(admin).post(`/${id}/decide`, { decision: 'APPROVED' });
  expect(approved.status).toBe(200);
  expect(approved.body.data.export).toBeNull();

  const row = await prisma.visitor.findUnique({ where: { id: visitor.id } });
  expect(row).toMatchObject({ fullName: 'Anonim ziyaretçi', email: null, phone: null });
  expect(row.anonymizedAt).not.toBeNull();
  expect(await prisma.visit.count({ where: { visitorId: visitor.id } })).toBe(1);

  const audit = await prisma.auditLog.findFirst({ where: { entityId: id, action: 'DATA_REQUEST_DECIDED' } });
  expect(audit.metadata).toMatchObject({ subjectType: 'VISITOR', anonymized: true, exported: false });

  // Anonim ziyaretçiye yeni talep açılamaz, aramada da görünmez.
  const after = await api(reception).post('/', {
    type: 'ACCESS', subjectType: 'VISITOR', visitorId: visitor.id, description: 'Yeniden erişim talebi açılıyor.',
  });
  expect(after.body.code).toBe('VISITOR_ANONYMIZED');
  expect((await api(reception).get('/visitors?search=deneme')).body.data).toEqual([]);
});

test('Açık ziyareti olan ziyaretçi ve aktif çalışan silinemez; pasif çalışan anonimleşir', async () => {
  const visitor = await createVisitor({ status: 'PLANNED' });
  const vReq = await api(admin).post('/', {
    type: 'ERASURE', subjectType: 'VISITOR', visitorId: visitor.id, description: 'Planlı ziyareti olan kişinin silinmesi.',
  });
  const blocked = await api(admin).post(`/${vReq.body.data.id}/decide`, { decision: 'APPROVED' });
  expect(blocked.status).toBe(409);
  expect(blocked.body.code).toBe('VISITOR_HAS_OPEN_VISIT');
  expect((await prisma.dataRequest.findUnique({ where: { id: vReq.body.data.id } })).status).toBe('PENDING');

  const leaving = await createUser();
  await prisma.session.create({ data: { userId: leaving.id, refreshTokenHash: `int-kvkk-${leaving.id}`, expiresAt: new Date(Date.now() + DAY) } });
  const eReq = await api(leaving).post('/', { type: 'ERASURE', description: 'İşten ayrıldım, verilerimin silinmesini istiyorum.' });
  const active = await api(admin).post(`/${eReq.body.data.id}/decide`, { decision: 'APPROVED' });
  expect(active.body.code).toBe('USER_STILL_ACTIVE');

  await prisma.user.update({ where: { id: leaving.id }, data: { status: 'INACTIVE' } });
  const ok = await api(admin).post(`/${eReq.body.data.id}/decide`, { decision: 'APPROVED' });
  expect(ok.status).toBe(200);

  const user = await prisma.user.findUnique({ where: { id: leaving.id } });
  expect(user).toMatchObject({ firstName: 'Anonim', lastName: 'Çalışan', phone: null, email: `anonim-${leaving.id}@anonim.invalid` });
  expect(await prisma.session.count({ where: { userId: leaving.id } })).toBe(0);
  expect(await prisma.auditLog.count({ where: { entityId: eReq.body.data.id } })).toBe(2);
});

test('Düzeltme onayında not zorunlu; liste filtrelenmeli ve geciken talepler sayılmalı', async () => {
  const rect = await api(employee).post('/', { type: 'RECTIFICATION', description: 'Telefon numaram yanlış kayıtlı.' });
  const noNote = await api(admin).post(`/${rect.body.data.id}/decide`, { decision: 'APPROVED' });
  expect(noNote.body.code).toBe('NOTE_REQUIRED');

  const late = await api(other).post('/', { type: 'ACCESS', description: 'Verilerimin kopyasını istiyorum lütfen.' });
  await prisma.dataRequest.update({ where: { id: late.body.data.id }, data: { dueAt: new Date(Date.now() - DAY) } });

  const pending = await api(admin).get('/?status=PENDING');
  expect(pending.body.pagination.total).toBe(2);
  expect(pending.body.overdue).toBe(1);
  expect(pending.body.data[0]).toMatchObject({ id: late.body.data.id, overdue: true });

  const fixed = await api(admin).post(`/${rect.body.data.id}/decide`, { decision: 'APPROVED', note: 'Telefon güncellendi.' });
  expect(fixed.status).toBe(200);
  expect((await api(admin).get('/?type=RECTIFICATION&status=APPROVED')).body.data).toHaveLength(1);

  // Erişim dökümü yalnızca onaylanmış erişim talebinde.
  expect((await api(admin).get(`/${rect.body.data.id}/export`)).body.code).toBe('EXPORT_NOT_AVAILABLE');
});

test('Eşzamanlı iki karardan yalnızca biri geçmeli; doğrulama hataları 400 dönmeli', async () => {
  const req = await api(employee).post('/', { type: 'ACCESS', description: 'Eşzamanlı karar denemesi için talep.' });
  const results = await Promise.all([
    api(admin).post(`/${req.body.data.id}/decide`, { decision: 'APPROVED' }),
    api(admin).post(`/${req.body.data.id}/decide`, { decision: 'REJECTED', note: 'Ret' }),
  ]);
  expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  expect(await prisma.auditLog.count({ where: { entityId: req.body.data.id, action: 'DATA_REQUEST_DECIDED' } })).toBe(1);

  expect((await api(employee).post('/', { type: 'ACCESS', description: 'kısa' })).status).toBe(400);
  expect((await api(employee).post('/', { type: 'BASKA', description: 'Geçersiz tür ile talep.' })).status).toBe(400);
  expect((await api(reception).post('/', { type: 'ACCESS', subjectType: 'VISITOR', description: 'Ziyaretçi seçilmedi.' })).status).toBe(400);
  expect((await api(admin).get('/abc')).status).toBe(404);
  expect((await api(admin).post(`/${crypto.randomUUID()}/decide`, { decision: 'APPROVED' })).status).toBe(404);
});

test('Aynı kişi ve türde eşzamanlı iki talepten yalnızca biri açılmalı (güvenlik taraması M7)', async () => {
  const body = { type: 'ERASURE', description: 'Eşzamanlı aynı talep denemesi.' };
  const results = await Promise.all(Array.from({ length: 5 }, () => api(other).post('/', body)));
  expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409, 409, 409]);
  expect(results.filter((r) => r.status === 409).every((r) => r.body.code === 'DATA_REQUEST_DUPLICATE')).toBe(true);
  expect(await prisma.dataRequest.count({ where: { userId: other.id, type: 'ERASURE', status: 'PENDING' } })).toBe(1);
  const createdId = results.find((r) => r.status === 201).body.data.id;
  expect(await prisma.auditLog.count({ where: { entityId: createdId, action: 'DATA_REQUEST_CREATED' } })).toBe(1);
});

test('Ziyaretçi silmesi aynı e-posta ya da telefonla açılmış öteki kayıtları da anonimleştirmeli (güvenlik taraması M2)', async () => {
  const visitor = await createVisitor();
  const sameEmail = await prisma.visitor.create({
    data: { fullName: 'Deneme Ziyaretçi', email: 'INT-KVKK-ZIYARETCI@example.com', company: 'Örnek Ltd.' },
  });
  const samePhone = await prisma.visitor.create({
    data: { fullName: 'D. Ziyaretçi', email: 'baska-adres@example.com', phone: '05551112233' },
  });
  const stranger = await prisma.visitor.create({
    data: { fullName: 'Başka Kişi', email: 'baska-kisi@example.com', phone: '05559998877' },
  });

  // Eşleşen kayıtlardan birinin planlı ziyareti varken silme yapılmaz; hiçbiri anonimleşmez.
  const planned = await prisma.visit.create({
    data: {
      visitorId: samePhone.id,
      hostId: employee.id,
      purpose: 'Planlı',
      scheduledStart: new Date(Date.now() + DAY),
      scheduledEnd: new Date(Date.now() + DAY + 60 * 60 * 1000),
      status: 'PLANNED',
    },
  });
  const created = await api(reception).post('/', {
    type: 'ERASURE', subjectType: 'VISITOR', visitorId: visitor.id, description: 'Ziyaretçi bütün kayıtlarının silinmesini istiyor.',
  });
  const id = created.body.data.id;
  const blocked = await api(admin).post(`/${id}/decide`, { decision: 'APPROVED' });
  expect(blocked.status).toBe(409);
  expect(blocked.body.code).toBe('VISITOR_HAS_OPEN_VISIT');
  expect(await prisma.visitor.count({ where: { anonymizedAt: { not: null } } })).toBe(0);

  await prisma.visit.update({ where: { id: planned.id }, data: { status: 'CANCELLED' } });
  const approved = await api(admin).post(`/${id}/decide`, { decision: 'APPROVED' });
  expect(approved.status).toBe(200);

  for (const record of [visitor, sameEmail, samePhone]) {
    const row = await prisma.visitor.findUnique({ where: { id: record.id } });
    expect(row).toMatchObject({ fullName: 'Anonim ziyaretçi', email: null, phone: null });
  }
  const untouched = await prisma.visitor.findUnique({ where: { id: stranger.id } });
  expect(untouched).toMatchObject({ fullName: 'Başka Kişi', anonymizedAt: null });

  const audit = await prisma.auditLog.findFirst({ where: { entityId: id, action: 'DATA_REQUEST_DECIDED' } });
  expect(audit.metadata).toMatchObject({ anonymized: true, anonymizedVisitorRecords: 3 });
});
