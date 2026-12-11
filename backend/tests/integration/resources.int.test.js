// #119 — Oda ve masa yönetimi (RES-01)
const crypto = require('crypto');
const request = require('supertest');
const app = require('../../src/app');
const { prisma, resetTransactionalData, createUser, authHeaders } = require('./helpers');

let admin;
let employee;

const name = () => `int-oda-${crypto.randomUUID().slice(0, 8)}`;
const create = (body = {}, user = admin) =>
  request(app)
    .post('/api/resources')
    .set(authHeaders(user))
    .send({ name: name(), type: 'ROOM', capacity: 6, location: '3. kat', equipment: ['Ekran', ' ekran ', 'Projeksiyon'], ...body });

describe('Oda ve masalar (#119)', () => {
  beforeEach(async () => {
    await resetTransactionalData();
    admin = await createUser({ roles: ['ADMIN'] });
    employee = await createUser();
  });
  afterAll(() => prisma.$disconnect());

  test('ADMIN oluşturur; ekipman sadeleşir; audit yazılır', async () => {
    const res = await create();
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ type: 'ROOM', capacity: 6, status: 'AVAILABLE', equipment: ['Ekran', 'Projeksiyon'] });
    expect(await prisma.auditLog.count({ where: { action: 'RESOURCE_CREATED', entityId: res.body.data.id } })).toBe(1);
  });

  test('ADMIN dışı rol oluşturamaz ve değiştiremez, ama listeleyebilir', async () => {
    expect((await create({}, employee)).status).toBe(403);
    const { body } = await create();
    const patch = await request(app).patch(`/api/resources/${body.data.id}`).set(authHeaders(employee)).send({ capacity: 2 });
    expect(patch.status).toBe(403);

    const list = await request(app).get('/api/resources?type=ROOM&minCapacity=5').set(authHeaders(employee));
    expect(list.status).toBe(200);
    expect(list.body.data.map((item) => item.id)).toContain(body.data.id);
  });

  test('aynı ad 409; geçersiz kapasite 400', async () => {
    const fixed = name();
    await create({ name: fixed });
    expect((await create({ name: fixed })).body.code).toBe('RESOURCE_NAME_TAKEN');
    expect((await create({ capacity: 0 })).status).toBe(400);
  });

  test('bakıma alınca ileri tarihli aktif rezervasyon sayısı döner, rezervasyonlar iptal edilmez', async () => {
    const { body } = await create();
    const start = new Date(Date.now() + 2 * 86400000);
    await prisma.reservation.create({
      data: { resourceId: body.data.id, userId: employee.id, startAt: start, endAt: new Date(start.getTime() + 3600000) },
    });

    const res = await request(app).patch(`/api/resources/${body.data.id}`).set(authHeaders(admin)).send({ status: 'MAINTENANCE' });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('MAINTENANCE');
    expect(res.body.meta.upcomingReservations).toBe(1);
    expect(await prisma.reservation.count({ where: { resourceId: body.data.id, status: 'ACTIVE' } })).toBe(1);

    const log = await prisma.auditLog.findFirst({ where: { action: 'RESOURCE_UPDATED', entityId: body.data.id } });
    expect(log.metadata.changes.status).toEqual({ from: 'AVAILABLE', to: 'MAINTENANCE' });
  });

  test('olmayan kaynak 404', async () => {
    const res = await request(app).get('/api/resources/11111111-1111-4111-8111-111111111111').set(authHeaders(employee));
    expect(res.body.code).toBe('RESOURCE_NOT_FOUND');
  });
});
