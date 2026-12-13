// #102 — İzin talepleri (LEA-01…03)
const request = require('supertest');
const app = require('../../src/app');
const { prisma, resetTransactionalData, createUser, createDepartment, authHeaders, flushBackground, tally } = require('./helpers');

let manager;
let employee;
let department;

const future = (days) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
const create = (user, body, roles) =>
  request(app).post('/api/leave-requests').set(authHeaders(user, roles)).send({ type: 'ANNUAL', startDate: future(10), endDate: future(12), ...body });
const decide = (user, roles, id, body) =>
  request(app).post(`/api/leave-requests/${id}/decision`).set(authHeaders(user, roles)).send(body);

describe('İzin talepleri (#102)', () => {
  beforeEach(async () => {
    await resetTransactionalData();
    manager = await createUser({ roles: ['DEPT_MANAGER'] });
    department = await createDepartment({ managerId: manager.id });
    await prisma.user.update({ where: { id: manager.id }, data: { departmentId: department.id } });
    employee = await createUser({ departmentId: department.id });
  });
  afterAll(() => prisma.$disconnect());

  test('çalışan talep açar, geçmişini görür; yöneticiye bildirim gider', async () => {
    const res = await create(employee, { description: 'Aile ziyareti' });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ status: 'PENDING', days: 3, type: 'ANNUAL' });

    const mine = await request(app).get('/api/leave-requests/me').set(authHeaders(employee));
    expect(mine.body.data).toHaveLength(1);

    await flushBackground();
    expect(await prisma.notification.count({ where: { userId: manager.id, type: 'LEAVE_REQUESTED' } })).toBe(1);
    const note = await prisma.notification.findFirst({ where: { userId: manager.id, type: 'LEAVE_REQUESTED' } });
    expect(note.link).toBe('/manager/approvals');
  });

  test('yöneticinin talebi ADMIN\'e admin onay ekranı bağlantısıyla bildirilir', async () => {
    const admin = await createUser({ roles: ['ADMIN'] });
    const res = await create(manager, {}, ['DEPT_MANAGER']);
    expect(res.status).toBe(201);

    await flushBackground();
    const note = await prisma.notification.findFirst({ where: { userId: admin.id, type: 'LEAVE_REQUESTED' } });
    expect(note.link).toBe('/admin/approvals');
    expect(await prisma.notification.count({ where: { userId: manager.id, type: 'LEAVE_REQUESTED' } })).toBe(0);
  });

  test('yönetici onaylar; audit ve çalışana bildirim yazılır', async () => {
    const { body } = await create(employee);
    const res = await decide(manager, ['DEPT_MANAGER'], body.data.id, { decision: 'APPROVED', note: 'İyi tatiller' });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ status: 'APPROVED', decisionNote: 'İyi tatiller' });

    expect(await prisma.auditLog.count({ where: { action: 'LEAVE_DECIDED', entityId: body.data.id } })).toBe(1);
    await flushBackground();
    expect(await prisma.notification.count({ where: { userId: employee.id, type: 'LEAVE_DECIDED' } })).toBe(1);

    const again = await decide(manager, ['DEPT_MANAGER'], body.data.id, { decision: 'REJECTED' });
    expect(again.body.code).toBe('ALREADY_DECIDED');
  });

  test('LEA-03: kendi talebine karar yok; yöneticinin talebine yalnızca ADMIN', async () => {
    const own = await create(manager, {}, ['DEPT_MANAGER']);
    const self = await decide(manager, ['DEPT_MANAGER'], own.body.data.id, { decision: 'APPROVED' });
    expect(self.body.code).toBe('SELF_APPROVAL_FORBIDDEN');

    const peer = await createUser({ roles: ['DEPT_MANAGER'], departmentId: department.id });
    await prisma.department.update({ where: { id: department.id }, data: { managerId: peer.id } });
    expect((await decide(peer, ['DEPT_MANAGER'], own.body.data.id, { decision: 'APPROVED' })).body.code).toBe('ADMIN_APPROVAL_REQUIRED');

    const admin = await createUser({ roles: ['ADMIN'] });
    expect((await decide(admin, ['ADMIN'], own.body.data.id, { decision: 'APPROVED' })).status).toBe(200);
  });

  test('yönetici başka departmanın talebini göremez ve karar veremez (404)', async () => {
    const outsider = await createUser();
    const { body } = await create(outsider);

    const list = await request(app).get('/api/leave-requests').set(authHeaders(manager, ['DEPT_MANAGER']));
    expect(list.body.data.map((l) => l.id)).not.toContain(body.data.id);
    expect((await decide(manager, ['DEPT_MANAGER'], body.data.id, { decision: 'APPROVED' })).status).toBe(404);
    expect((await request(app).get('/api/leave-requests').set(authHeaders(employee))).status).toBe(403);
  });

  test('çakışan talep 409; iptal edilen talep çakışma sayılmaz', async () => {
    const first = await create(employee);
    const overlap = await create(employee, { startDate: future(12), endDate: future(14) });
    expect(overlap.body.code).toBe('LEAVE_OVERLAP');

    const cancelled = await request(app).post(`/api/leave-requests/${first.body.data.id}/cancel`).set(authHeaders(employee));
    expect(cancelled.body.data.status).toBe('CANCELLED');
    expect((await create(employee, { startDate: future(12), endDate: future(14) })).status).toBe(201);
  });

  test('aynı anda gönderilen çakışan 4 talepten yalnızca biri kabul edilir', async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 4 }, () => create(employee).then((res) => (res.status === 201 ? res : Promise.reject(res.body.code))))
    );
    expect(tally(results).fulfilled).toBe(1);
    expect(await prisma.leaveRequest.count({ where: { userId: employee.id } })).toBe(1);
  });

  test('doğrulama: bitiş < başlangıç, geçmiş tarih, 60 günden uzun', async () => {
    expect((await create(employee, { startDate: future(5), endDate: future(3) })).body.code).toBe('INVALID_RANGE');
    expect((await create(employee, { startDate: future(-3), endDate: future(-1) })).body.code).toBe('PAST_DATE');
    expect((await create(employee, { type: 'SICK', startDate: future(-3), endDate: future(-1) })).status).toBe(201);
    expect((await create(employee, { startDate: future(70), endDate: future(140) })).body.code).toBe('RANGE_TOO_LONG');
  });

  test('başkasının talebini iptal edemez; onaylanmış talep iptal edilemez', async () => {
    const { body } = await create(employee);
    const other = await createUser({ departmentId: department.id });
    expect((await request(app).post(`/api/leave-requests/${body.data.id}/cancel`).set(authHeaders(other))).status).toBe(404);

    await decide(manager, ['DEPT_MANAGER'], body.data.id, { decision: 'APPROVED' });
    const res = await request(app).post(`/api/leave-requests/${body.data.id}/cancel`).set(authHeaders(employee));
    expect(res.body.code).toBe('NOT_CANCELLABLE');
  });
});

// H9-8 (#172): sayfalaması olmayan liste sınırı aşınca kesildiğini bildirir.
describe('sabit sınırlı liste (H9-8)', () => {
  beforeEach(async () => {
    await resetTransactionalData();
  });

  test('GET /leave-requests/me 200 kayda kadar truncated: false, 201. kayıtta truncated: true ve 200 kayıt döner', async () => {
    const employee = await createUser({ roles: ['EMPLOYEE'] });
    const day = (offset) => new Date(Date.UTC(2026, 0, 1) + offset * 86400000);
    const rows = (from, count) =>
      Array.from({ length: count }, (_, i) => ({
        userId: employee.id,
        type: 'ANNUAL',
        startDate: day(from + i),
        endDate: day(from + i),
      }));

    await prisma.leaveRequest.createMany({ data: rows(0, 200) });
    const atLimit = await request(app).get('/api/leave-requests/me').set(authHeaders(employee));
    expect(atLimit.status).toBe(200);
    expect(atLimit.body).toMatchObject({ success: true, truncated: false, limit: 200 });
    expect(atLimit.body.data).toHaveLength(200);

    await prisma.leaveRequest.createMany({ data: rows(200, 1) });
    const over = await request(app).get('/api/leave-requests/me').set(authHeaders(employee));
    expect(over.body).toMatchObject({ success: true, truncated: true, limit: 200 });
    expect(over.body.data).toHaveLength(200);
    // En yeni başlangıç önce sıralanır: kesilen kayıt en eskisidir.
    expect(over.body.data[0].startDate).toBe('2026-07-20');
  });
});
