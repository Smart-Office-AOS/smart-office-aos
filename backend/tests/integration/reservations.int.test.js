// #120 — Rezervasyon API'si (RES-02, RES-03, RES-05)
const crypto = require('crypto');
const request = require('supertest');
const app = require('../../src/app');
const { prisma, resetTransactionalData, createUser, authHeaders, flushBackground } = require('./helpers');
const { istanbulDateString } = require('../../src/utils/istanbulTime');

let admin;
let alice;
let bob;
let room;

// İstanbul saatiyle gün ve saat: day(2) -> 2 gün sonra
const day = (offset) => istanbulDateString(new Date(Date.now() + offset * 86400000));
const at = (offset, time) => new Date(`${day(offset)}T${time}:00+03:00`).toISOString();

const reserve = (user, body = {}) =>
  request(app)
    .post('/api/reservations')
    .set(authHeaders(user))
    .send({ resourceId: room.id, startAt: at(2, '10:00'), endAt: at(2, '11:00'), title: 'Sprint planlama', ...body });

describe('Rezervasyon API (#120)', () => {
  beforeEach(async () => {
    await resetTransactionalData();
    admin = await createUser({ roles: ['ADMIN'] });
    alice = await createUser();
    bob = await createUser();
    room = await prisma.resource.create({
      data: { name: `int-oda-${crypto.randomUUID()}`, type: 'ROOM', capacity: 6, location: '2. kat' },
    });
  });
  afterAll(() => prisma.$disconnect());

  test('çalışan rezervasyon yapar ve Rezervasyonlarım\'da görür', async () => {
    const res = await reserve(alice);
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ status: 'ACTIVE', title: 'Sprint planlama', resource: { id: room.id } });

    const mine = await request(app).get('/api/reservations/me').set(authHeaders(alice));
    expect(mine.body.data.map((item) => item.id)).toEqual([res.body.data.id]);
    const others = await request(app).get('/api/reservations/me').set(authHeaders(bob));
    expect(others.body.data).toHaveLength(0);
  });

  test('RES-03: çakışan rezervasyon 409; ardışık olan kabul edilir', async () => {
    await reserve(alice);
    const clash = await reserve(bob, { startAt: at(2, '10:30'), endAt: at(2, '11:30') });
    expect(clash.status).toBe(409);
    expect(clash.body.code).toBe('RESERVATION_CONFLICT');

    const next = await reserve(bob, { startAt: at(2, '11:00'), endAt: at(2, '12:00') });
    expect(next.status).toBe(201);
  });

  test('RES-03: eşzamanlı çakışan isteklerden yalnızca biri 201, diğerleri 409', async () => {
    const users = [alice, bob, await createUser(), await createUser()];
    const responses = await Promise.all(users.map((user) => reserve(user)));
    const statuses = responses.map((res) => res.status).sort();
    expect(statuses).toEqual([201, 409, 409, 409]);
    expect(responses.filter((res) => res.status === 409).every((res) => res.body.code === 'RESERVATION_CONFLICT')).toBe(true);
    expect(await prisma.reservation.count({ where: { resourceId: room.id, status: 'ACTIVE' } })).toBe(1);
  });

  test('zaman kuralları: geçmiş, ters aralık, çok uzun, çok ileri', async () => {
    expect((await reserve(alice, { startAt: at(-1, '10:00'), endAt: at(-1, '11:00') })).body.code).toBe('PAST_TIME');
    expect((await reserve(alice, { endAt: at(2, '09:00') })).body.code).toBe('INVALID_RANGE');
    expect((await reserve(alice, { endAt: at(2, '10:10') })).body.code).toBe('DURATION_TOO_SHORT');
    expect((await reserve(alice, { startAt: at(2, '08:00'), endAt: at(2, '17:00') })).body.code).toBe('DURATION_TOO_LONG');
    expect((await reserve(alice, { startAt: at(40, '10:00'), endAt: at(40, '11:00') })).body.code).toBe('TOO_FAR_AHEAD');
  });

  test('K15: bakımdaki kaynağa rezervasyon alınmaz', async () => {
    await prisma.resource.update({ where: { id: room.id }, data: { status: 'MAINTENANCE' } });
    const res = await reserve(alice);
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('RESOURCE_UNAVAILABLE');
  });

  test('takvim: başkasının rezervasyonunda kişi ve konu gizli, ADMIN görür', async () => {
    await reserve(alice);
    const asBob = await request(app).get(`/api/reservations/calendar?date=${day(2)}&type=ROOM`).set(authHeaders(bob));
    expect(asBob.status).toBe(200);
    const slot = asBob.body.data.resources.find((item) => item.id === room.id).slots[0];
    expect(slot).toMatchObject({ isMine: false });
    expect(slot).not.toHaveProperty('title');
    expect(slot).not.toHaveProperty('user');

    const asAlice = await request(app).get(`/api/resources/${room.id}/availability?date=${day(2)}`).set(authHeaders(alice));
    expect(asAlice.body.data.slots[0]).toMatchObject({ isMine: true, title: 'Sprint planlama' });

    const asAdmin = await request(app).get(`/api/reservations/calendar?date=${day(2)}`).set(authHeaders(admin));
    const adminSlot = asAdmin.body.data.resources.find((item) => item.id === room.id).slots[0];
    expect(adminSlot.user.id).toBe(alice.id);

    const otherDay = await request(app).get(`/api/reservations/calendar?date=${day(3)}`).set(authHeaders(bob));
    expect(otherDay.body.data.resources.find((item) => item.id === room.id).slots).toHaveLength(0);

    expect((await request(app).get('/api/reservations/calendar?date=2026-13-45').set(authHeaders(bob))).status).toBe(400);
  });

  test('iptal: sahibi iptal eder, saat yeniden alınabilir; başkası 404 (IDOR)', async () => {
    const { body } = await reserve(alice);
    const foreign = await request(app).post(`/api/reservations/${body.data.id}/cancel`).set(authHeaders(bob)).send({});
    expect(foreign.status).toBe(404);

    const own = await request(app).post(`/api/reservations/${body.data.id}/cancel`).set(authHeaders(alice)).send({});
    expect(own.status).toBe(200);
    expect(own.body.data.status).toBe('CANCELLED');
    expect((await request(app).post(`/api/reservations/${body.data.id}/cancel`).set(authHeaders(alice)).send({})).body.code).toBe('NOT_CANCELLABLE');

    expect((await reserve(bob)).status).toBe(201);
    expect(await prisma.auditLog.count({ where: { action: 'RESERVATION_CANCELLED', entityId: body.data.id } })).toBe(1);
  });

  test('ADMIN başkasının rezervasyonunu iptal eder; sahibine bildirim gider', async () => {
    const { body } = await reserve(alice);
    const res = await request(app)
      .post(`/api/reservations/${body.data.id}/cancel`)
      .set(authHeaders(admin))
      .send({ reason: 'Oda bakıma alınacak' });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ status: 'CANCELLED', cancelReason: 'Oda bakıma alınacak', cancelledBy: { id: admin.id } });

    await flushBackground();
    const note = await prisma.notification.findFirst({ where: { userId: alice.id, type: 'RESERVATION_CANCELLED' } });
    expect(note.body).toContain('Oda bakıma alınacak');

    const mine = await request(app).get('/api/reservations/me?scope=past').set(authHeaders(alice));
    expect(mine.body.data[0]).toMatchObject({ status: 'CANCELLED', cancelledByOther: true });
  });

  test('ADMIN listesi; çalışan erişemez', async () => {
    await reserve(alice);
    expect((await request(app).get('/api/reservations').set(authHeaders(alice))).status).toBe(403);
    const list = await request(app).get(`/api/reservations?resourceId=${room.id}`).set(authHeaders(admin));
    expect(list.body.data[0].user.id).toBe(alice.id);
  });

  test('kullanım onayı yalnızca başlangıçtan 15 dk önce açılır', async () => {
    const early = await reserve(alice);
    const tooEarly = await request(app).post(`/api/reservations/${early.body.data.id}/check-in`).set(authHeaders(alice));
    expect(tooEarly.body.code).toBe('CHECK_IN_NOT_OPEN');

    const start = new Date(Date.now() + 5 * 60000);
    const soon = await prisma.reservation.create({
      data: { resourceId: room.id, userId: alice.id, startAt: start, endAt: new Date(start.getTime() + 3600000) },
    });
    const foreign = await request(app).post(`/api/reservations/${soon.id}/check-in`).set(authHeaders(bob));
    expect(foreign.status).toBe(404);
    const ok = await request(app).post(`/api/reservations/${soon.id}/check-in`).set(authHeaders(alice));
    expect(ok.status).toBe(200);
    expect(ok.body.data.checkedInAt).toBeTruthy();
    const again = await request(app).post(`/api/reservations/${soon.id}/check-in`).set(authHeaders(alice));
    expect(again.body.data.checkedInAt).toBe(ok.body.data.checkedInAt);
  });

  test('RES-05: .ics dosyası sahibine iner, başkasına 404', async () => {
    const { body } = await reserve(alice, { title: 'Müşteri, görüşme; ön hazırlık' });
    const res = await request(app).get(`/api/reservations/${body.data.id}/ics`).set(authHeaders(alice));
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/calendar/);
    expect(res.headers['content-disposition']).toMatch(/attachment; filename="rezervasyon-.*\.ics"/);
    expect(res.text).toContain('BEGIN:VEVENT');
    expect(res.text).toContain(`UID:${body.data.id}@smart-office-aos`);
    expect(res.text).toContain('SUMMARY:Müşteri\\, görüşme\\; ön hazırlık');
    expect(res.text).toMatch(/DTSTART:\d{8}T\d{6}Z\r\n/);

    expect((await request(app).get(`/api/reservations/${body.data.id}/ics`).set(authHeaders(bob))).status).toBe(404);
  });
});
