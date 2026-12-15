const {
  prisma,
  resetTransactionalData,
  createUser,
} = require('./helpers');
const visitService = require('../../src/services/visitService');
const userService = require('../../src/services/userService');

// Güvenlik taraması F5: ziyaret penceresinin üst sınırı ve pasife alınan ev sahibinin
// planlanmış ziyaretlerinin iptali.
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

describe('Ziyaret penceresi ve pasif ev sahibi (güvenlik taraması F5)', () => {
  let host;
  let actor;

  beforeEach(async () => {
    await resetTransactionalData();
    host = await createUser({ roles: ['EMPLOYEE'] });
    const actorUser = await createUser({ roles: ['EMPLOYEE'] });
    actor = { id: actorUser.id, ipAddress: '127.0.0.1' };
  });

  afterAll(async () => {
    await resetTransactionalData();
    await prisma.$disconnect();
  });

  function invite(startOffsetMs, durationMs) {
    const start = new Date(Date.now() + startOffsetMs);
    return visitService.createVisit(
      {
        visitorName: 'Pencere Ziyaretçi',
        visitorEmail: 'pencere@ornek.test',
        hostId: host.id,
        purpose: 'Pencere testi',
        scheduledStart: start.toISOString(),
        scheduledEnd: new Date(start.getTime() + durationMs).toISOString(),
      },
      { id: host.id, ipAddress: '127.0.0.1' }
    );
  }

  test('30 günden ileri başlangıç reddedilir, sınırdaki kabul edilir', async () => {
    await expect(invite(31 * DAY, HOUR)).rejects.toMatchObject({
      statusCode: 400,
      code: 'VISIT_TOO_FAR_AHEAD',
    });
    await expect(invite(29 * DAY, HOUR)).resolves.toMatchObject({ status: 'PLANNED' });
  });

  test('24 saatten uzun ziyaret reddedilir, 24 saatlik kabul edilir', async () => {
    await expect(invite(HOUR, 24 * HOUR + 60_000)).rejects.toMatchObject({
      statusCode: 400,
      code: 'VISIT_TOO_LONG',
    });
    await expect(invite(HOUR, 24 * HOUR)).resolves.toMatchObject({ status: 'PLANNED' });
  });

  test('ev sahibi pasife alınınca planlı ziyaretleri iptal edilir ve QR kodları geçersiz olur', async () => {
    const planned = await invite(HOUR, 2 * HOUR);
    const other = await createUser({ roles: ['EMPLOYEE'] });
    const othersVisit = await visitService.createVisit(
      {
        visitorName: 'Başka Ziyaretçi',
        visitorEmail: 'baska@ornek.test',
        hostId: other.id,
        purpose: 'Etkilenmemeli',
        scheduledStart: new Date(Date.now() + HOUR).toISOString(),
        scheduledEnd: new Date(Date.now() + 2 * HOUR).toISOString(),
      },
      { id: other.id, ipAddress: '127.0.0.1' }
    );

    await userService.setUserStatus(host.id, 'INACTIVE', actor);

    const visit = await prisma.visit.findUnique({
      where: { id: planned.id },
      include: { qrTokens: true, invitation: true },
    });
    expect(visit.status).toBe('CANCELLED');
    expect(visit.qrTokens.length).toBeGreaterThan(0);
    expect(visit.qrTokens.every((token) => token.status === 'REVOKED')).toBe(true);
    expect(visit.invitation.status).toBe('CANCELLED');

    const audit = await prisma.auditLog.findFirst({
      where: { entityId: planned.id, action: 'VISIT_CANCELLED' },
    });
    expect(audit.metadata).toMatchObject({ reason: 'HOST_DEACTIVATED' });

    const untouched = await prisma.visit.findUnique({ where: { id: othersVisit.id } });
    expect(untouched.status).toBe('PLANNED');
  });
});
