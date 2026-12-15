// Güvenlik taraması M5 (kalan kısım) ve M6: davet başına yeniden gönderme, kullanıcı başına
// günlük davet ve kullanıcı başına etkin rezervasyon sınırları. Varsayılan değerlerle denenir.
const crypto = require('crypto');
const request = require('supertest');
const app = require('../../src/app');
const { prisma, resetTransactionalData, createUser, authHeaders } = require('./helpers');
const visitService = require('../../src/services/visitService');
const { istanbulDateString } = require('../../src/utils/istanbulTime');
const { INVITATION_MAX_RESENDS, INVITATION_DAILY_LIMIT } = require('../../src/config/visits');
const { RESERVATION_MAX_ACTIVE_PER_USER } = require('../../src/config/reservations');

const HOUR = 60 * 60 * 1000;

describe('Kötüye kullanım sınırları (güvenlik taraması M5, M6)', () => {
  let host;

  beforeEach(async () => {
    await resetTransactionalData();
    host = await createUser({ roles: ['EMPLOYEE'] });
  });

  afterAll(async () => {
    await resetTransactionalData();
    await prisma.$disconnect();
  });

  function invite() {
    const start = new Date(Date.now() + HOUR);
    return visitService.createVisit(
      {
        visitorName: 'Sınır Ziyaretçi',
        visitorEmail: 'sinir@ornek.test',
        hostId: host.id,
        purpose: 'Sınır testi',
        scheduledStart: start.toISOString(),
        scheduledEnd: new Date(start.getTime() + HOUR).toISOString(),
      },
      { id: host.id, ipAddress: '127.0.0.1' }
    );
  }

  test(`bir davet en fazla ${INVITATION_MAX_RESENDS} kez yeniden gönderilir`, async () => {
    const visit = await invite();
    const viewer = { id: host.id, roles: ['EMPLOYEE'] };
    const actor = { id: host.id, ipAddress: '127.0.0.1' };

    for (let i = 0; i < INVITATION_MAX_RESENDS; i += 1) {
      await visitService.resendInvitation(visit.id, actor, viewer);
    }
    await expect(visitService.resendInvitation(visit.id, actor, viewer)).rejects.toMatchObject({
      statusCode: 409,
      code: 'RESEND_LIMIT_REACHED',
    });
    const invitation = await prisma.invitation.findUnique({ where: { visitId: visit.id } });
    expect(invitation.resendCount).toBe(INVITATION_MAX_RESENDS);
  });

  test(`son 24 saatte en fazla ${INVITATION_DAILY_LIMIT} davet oluşturulur; daha eskiler sayılmaz`, async () => {
    const visitor = await prisma.visitor.create({ data: { fullName: 'Eski', email: 'eski@ornek.test' } });
    const base = { visitorId: visitor.id, hostId: host.id, purpose: 'Sayım', source: 'INVITED' };
    const start = new Date(Date.now() + HOUR);
    await prisma.visit.createMany({
      data: Array.from({ length: INVITATION_DAILY_LIMIT }, (_, index) => ({
        ...base,
        scheduledStart: start,
        scheduledEnd: new Date(start.getTime() + HOUR),
        // Biri 25 saat önce oluşturulmuş: sınıra sayılmaz.
        createdAt: index === 0 ? new Date(Date.now() - 25 * HOUR) : new Date(),
      })),
    });

    await expect(invite()).resolves.toMatchObject({ status: 'PLANNED' });
    await expect(invite()).rejects.toMatchObject({ statusCode: 429, code: 'DAILY_INVITATION_LIMIT' });

    const other = await createUser({ roles: ['EMPLOYEE'] });
    host = other;
    await expect(invite()).resolves.toMatchObject({ status: 'PLANNED' });
  });

  test(`bir kullanıcının en fazla ${RESERVATION_MAX_ACTIVE_PER_USER} etkin rezervasyonu olabilir`, async () => {
    const room = await prisma.resource.create({
      data: { name: `int-oda-${crypto.randomUUID()}`, type: 'ROOM', capacity: 6, location: '2. kat' },
    });
    const at = (offset, time) =>
      new Date(`${istanbulDateString(new Date(Date.now() + offset * 86400000))}T${time}:00+03:00`).toISOString();
    const reserve = (user, offset) =>
      request(app)
        .post('/api/reservations')
        .set(authHeaders(user))
        .send({ resourceId: room.id, startAt: at(offset, '10:00'), endAt: at(offset, '11:00') });

    for (let offset = 1; offset <= RESERVATION_MAX_ACTIVE_PER_USER; offset += 1) {
      expect((await reserve(host, offset)).status).toBe(201);
    }
    const blocked = await reserve(host, RESERVATION_MAX_ACTIVE_PER_USER + 1);
    expect(blocked.status).toBe(409);
    expect(blocked.body.code).toBe('RESERVATION_LIMIT_REACHED');

    // İptal edilen rezervasyon sınırdan düşer.
    const first = await prisma.reservation.findFirst({ where: { userId: host.id }, orderBy: { startAt: 'asc' } });
    await prisma.reservation.update({ where: { id: first.id }, data: { status: 'CANCELLED' } });
    expect((await reserve(host, RESERVATION_MAX_ACTIVE_PER_USER + 1)).status).toBe(201);

    // Başka bir kullanıcı etkilenmez.
    const other = await createUser();
    expect((await reserve(other, RESERVATION_MAX_ACTIVE_PER_USER + 2)).status).toBe(201);
  });
});
