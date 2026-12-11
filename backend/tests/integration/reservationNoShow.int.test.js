// #121 — Kullanılmayan rezervasyonların otomatik iptali (RES-04, K14)
const crypto = require('crypto');
const { prisma, resetTransactionalData, createUser } = require('./helpers');
const { cancelNoShows, startReservationNoShowJob } = require('../../src/jobs/reservationNoShowJob');

const MINUTE = 60 * 1000;
const NOW = new Date('2026-12-21T07:30:00Z');

let user;
let room;

const newRoom = () => prisma.resource.create({ data: { name: `int-oda-${crypto.randomUUID()}`, type: 'ROOM' } });

// Varsayılan olarak her kayıt ayrı odada: zaman aralıkları çakışabilsin
const reservation = async (startOffsetMin, extra = {}, resourceId = null) =>
  prisma.reservation.create({
    data: {
      resourceId: resourceId ?? (await newRoom()).id,
      userId: user.id,
      startAt: new Date(NOW.getTime() + startOffsetMin * MINUTE),
      endAt: new Date(NOW.getTime() + (startOffsetMin + 60) * MINUTE),
      ...extra,
    },
  });

describe('Otomatik rezervasyon iptali (#121)', () => {
  beforeEach(async () => {
    await resetTransactionalData();
    user = await createUser();
    room = await newRoom();
  });
  afterAll(() => prisma.$disconnect());

  test('15 dk geçmiş ve onaysız olan iptal edilir; diğerlerine dokunulmaz', async () => {
    const noShow = await reservation(-20);
    const checkedIn = await reservation(-90, { checkedInAt: new Date(NOW.getTime() - 85 * MINUTE) });
    const justStarted = await reservation(-10);
    const future = await reservation(60);
    const alreadyCancelled = await reservation(-120, { status: 'CANCELLED' });

    expect(await cancelNoShows({ now: NOW, graceMinutes: 15 })).toEqual({ cancelled: 1 });

    const statuses = Object.fromEntries(
      (await prisma.reservation.findMany()).map((item) => [item.id, item.status])
    );
    expect(statuses).toEqual({
      [noShow.id]: 'AUTO_CANCELLED',
      [checkedIn.id]: 'ACTIVE',
      [justStarted.id]: 'ACTIVE',
      [future.id]: 'ACTIVE',
      [alreadyCancelled.id]: 'CANCELLED',
    });

    const row = await prisma.reservation.findUnique({ where: { id: noShow.id } });
    expect(row.cancelledAt).toEqual(NOW);
    expect(row.cancelledById).toBeNull();

    const log = await prisma.auditLog.findFirst({ where: { action: 'RESERVATION_AUTO_CANCELLED' } });
    expect(log).toMatchObject({ entityId: noShow.id, actorId: null });
    expect(await prisma.notification.count({ where: { userId: user.id, type: 'RESERVATION_CANCELLED' } })).toBe(1);
  });

  test('idempotent: iki kez (aynı anda) çalışsa da tek iptal, tek bildirim', async () => {
    await reservation(-30);
    const results = await Promise.all([cancelNoShows({ now: NOW }), cancelNoShows({ now: NOW })]);
    expect(results.reduce((sum, result) => sum + result.cancelled, 0)).toBe(1);
    expect((await cancelNoShows({ now: NOW })).cancelled).toBe(0);
    expect(await prisma.auditLog.count({ where: { action: 'RESERVATION_AUTO_CANCELLED' } })).toBe(1);
    expect(await prisma.notification.count({ where: { type: 'RESERVATION_CANCELLED' } })).toBe(1);
  });

  test('iptal edilen saat yeniden rezerve edilebilir', async () => {
    const noShow = await reservation(-20, {}, room.id);
    await cancelNoShows({ now: NOW });
    await prisma.reservation.create({
      data: { resourceId: room.id, userId: user.id, startAt: noShow.startAt, endAt: noShow.endAt },
    });
    expect(await prisma.reservation.count({ where: { status: 'ACTIVE' } })).toBe(1);
  });

  test('zamanlayıcı hata yutar ve yalnızca iptal olunca log yazar', async () => {
    const logger = { info: jest.fn(), error: jest.fn() };
    const failing = startReservationNoShowJob({ logger, run: () => Promise.reject(Object.assign(new Error('x'), { code: 'P1001' })) });
    await failing.firstRun;
    failing.stop();
    expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('P1001'));

    const quiet = startReservationNoShowJob({ logger, run: async () => ({ cancelled: 0 }) });
    await quiet.firstRun;
    quiet.stop();
    expect(logger.info).not.toHaveBeenCalled();
  });
});
