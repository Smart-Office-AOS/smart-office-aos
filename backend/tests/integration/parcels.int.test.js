// #118 — Kargo API'si (PRC-01, PRC-03, PRC-04, PRC-05)
const request = require('supertest');
const app = require('../../src/app');
const { prisma, resetTransactionalData, createUser, authHeaders, flushBackground } = require('./helpers');

let reception;
let recipient;
let other;

const register = (body = {}, user = reception) =>
  request(app)
    .post('/api/parcels')
    .set(authHeaders(user))
    .send({ recipientId: recipient.id, carrier: 'Test Kargo', trackingNumber: 'TK-1', description: 'Küçük paket', ...body });

describe('Kargo API (#118)', () => {
  beforeEach(async () => {
    await resetTransactionalData();
    reception = await createUser({ roles: ['RECEPTION'] });
    recipient = await createUser();
    other = await createUser();
  });
  afterAll(() => prisma.$disconnect());

  test('resepsiyon kaydeder, listeler; audit yazılır', async () => {
    const res = await register();
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      status: 'WAITING',
      carrier: 'Test Kargo',
      recipient: { id: recipient.id },
      registeredBy: { id: reception.id },
    });

    const list = await request(app).get('/api/parcels?status=WAITING').set(authHeaders(reception));
    expect(list.body.data.map((parcel) => parcel.id)).toEqual([res.body.data.id]);

    const search = await request(app).get('/api/parcels?search=tk-1').set(authHeaders(reception));
    expect(search.body.data).toHaveLength(1);

    expect(await prisma.auditLog.count({ where: { action: 'PARCEL_REGISTERED', entityId: res.body.data.id } })).toBe(1);
  });

  test('çalışan kargo kaydedemez ve resepsiyon listesini göremez', async () => {
    expect((await register({}, recipient)).status).toBe(403);
    expect((await request(app).get('/api/parcels').set(authHeaders(recipient))).status).toBe(403);
  });

  test('pasif kullanıcıya ya da ileri tarihli kargo kaydedilmez', async () => {
    const passive = await createUser({ status: 'INACTIVE' });
    expect((await register({ recipientId: passive.id })).body.code).toBe('INVALID_RECIPIENT');

    const future = new Date(Date.now() + 3600 * 1000).toISOString();
    expect((await register({ arrivedAt: future })).body.code).toBe('FUTURE_ARRIVAL');
  });

  test('PRC-05: çalışan yalnızca kendi kargolarını görür', async () => {
    await register();
    await register({ recipientId: other.id });

    const mine = await request(app).get('/api/parcels/me').set(authHeaders(recipient));
    expect(mine.status).toBe(200);
    expect(mine.body.data).toHaveLength(1);
    // Alıcıya resepsiyonun iç notu ve kayıt eden kişi gösterilmez
    expect(mine.body.data[0]).not.toHaveProperty('note');
    expect(mine.body.data[0]).not.toHaveProperty('registeredBy');
  });

  test('PRC-04: teslimde teslim alan ve zaman kaydedilir; ikinci teslim 409', async () => {
    const { body } = await register();
    const res = await request(app)
      .post(`/api/parcels/${body.data.id}/deliver`)
      .set(authHeaders(reception))
      .send({ deliveredToName: 'Alıcının kendisi' });

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ status: 'DELIVERED', deliveredToName: 'Alıcının kendisi', handedOverBy: { id: reception.id } });
    expect(res.body.data.deliveredAt).toBeTruthy();

    const again = await request(app).post(`/api/parcels/${body.data.id}/return`).set(authHeaders(reception)).send({});
    expect(again.status).toBe(409);
    expect(again.body.code).toBe('PARCEL_NOT_WAITING');
    expect(await prisma.auditLog.count({ where: { action: 'PARCEL_DELIVERED' } })).toBe(1);
  });

  test('teslim alan adı zorunlu', async () => {
    const { body } = await register();
    const res = await request(app).post(`/api/parcels/${body.data.id}/deliver`).set(authHeaders(reception)).send({});
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  test('iade ve iptal notla kaydedilir', async () => {
    const first = await register();
    const second = await register();

    const returned = await request(app).post(`/api/parcels/${first.body.data.id}/return`).set(authHeaders(reception)).send({ note: 'Alıcı kabul etmedi' });
    expect(returned.body.data).toMatchObject({ status: 'RETURNED', note: 'Alıcı kabul etmedi' });

    const cancelled = await request(app).post(`/api/parcels/${second.body.data.id}/cancel`).set(authHeaders(reception)).send();
    expect(cancelled.body.data.status).toBe('CANCELLED');
  });

  test('eşzamanlı iki teslimden yalnızca biri başarılı olur', async () => {
    const { body } = await register();
    const deliver = () =>
      request(app).post(`/api/parcels/${body.data.id}/deliver`).set(authHeaders(reception)).send({ deliveredToName: 'Kişi' });

    const statuses = (await Promise.all([deliver(), deliver(), deliver()])).map((res) => res.status).sort();
    expect(statuses).toEqual([200, 409, 409]);
    expect(await prisma.auditLog.count({ where: { action: 'PARCEL_DELIVERED' } })).toBe(1);
  });

  test('olmayan ya da geçersiz kimlikli kargo 404', async () => {
    const missing = await request(app).post('/api/parcels/11111111-1111-4111-8111-111111111111/cancel').set(authHeaders(reception)).send();
    expect(missing.status).toBe(404);
    const invalid = await request(app).post('/api/parcels/abc/cancel').set(authHeaders(reception)).send();
    expect(invalid.body.code).toBe('PARCEL_NOT_FOUND');
  });

  test('PRC-02 (#122): kayıt anında alıcıya uygulama içi bildirim gider', async () => {
    await register();
    await flushBackground();
    const notes = await prisma.notification.findMany({ where: { userId: recipient.id, type: 'PARCEL_ARRIVED' } });
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ title: 'Kargonuz resepsiyonda', link: '/portal/packages' });
    expect(notes[0].body).toContain('Test Kargo');
    expect(await prisma.notification.count({ where: { userId: other.id } })).toBe(0);
  });

  test('NTF-04 (#122): bildirim yazılamasa da kargo kaydı oluşur', async () => {
    const original = prisma.notification.createMany;
    prisma.notification.createMany = jest.fn().mockRejectedValue(new Error('db kapalı'));
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const res = await register();
      expect(res.status).toBe(201);
      await flushBackground(1500);
      expect(await prisma.parcel.count({ where: { id: res.body.data.id } })).toBe(1);
      expect(prisma.notification.createMany).toHaveBeenCalled();
    } finally {
      prisma.notification.createMany = original;
      errorSpy.mockRestore();
    }
  });

  test('teslim zamanı geliş zamanından önce olamaz (elle inceleme)', async () => {
    const arrivedAt = new Date(Date.now() - 60 * 60 * 1000);
    const { body } = await register({ arrivedAt: arrivedAt.toISOString() });
    const early = await request(app)
      .post(`/api/parcels/${body.data.id}/deliver`)
      .set(authHeaders(reception))
      .send({ deliveredToName: 'Alıcı', deliveredAt: new Date(arrivedAt.getTime() - 60 * 1000).toISOString() });
    expect(early.status).toBe(400);
    expect(early.body.code).toBe('DELIVERY_BEFORE_ARRIVAL');

    const ok = await request(app)
      .post(`/api/parcels/${body.data.id}/deliver`)
      .set(authHeaders(reception))
      .send({ deliveredToName: 'Alıcı', deliveredAt: new Date(arrivedAt.getTime() + 60 * 1000).toISOString() });
    expect(ok.status).toBe(200);
  });
});
