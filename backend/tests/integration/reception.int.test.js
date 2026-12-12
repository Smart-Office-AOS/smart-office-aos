const request = require('supertest');

const { prisma, resetTransactionalData, createUser } = require('./helpers');
const app = require('../../src/app');
const mailService = require('../../src/services/mailService');
const qrTokenService = require('../../src/services/qrTokenService');
const { jwt, JWT_SECRET } = require('../../src/config/jwt');

// H3-4 (#60) kabul ölçütleri: resepsiyon API'si HTTP'den gerçek veritabanına kadar.

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

let host;
let receptionist;
let headers;

function authHeaders(user, roles) {
  const token = jwt.sign({ sub: user.id, email: user.email, roles }, JWT_SECRET, { expiresIn: '15m' });
  return { Authorization: `Bearer ${token}` };
}

async function createVisit({ start = -MINUTE, end = HOUR, status = 'PLANNED' } = {}) {
  const visitor = await prisma.visitor.create({
    data: { fullName: 'Resepsiyon Ziyaretçi', email: 'int-resepsiyon@example.com' },
  });
  const now = Date.now();
  const visit = await prisma.visit.create({
    data: {
      visitorId: visitor.id,
      hostId: host.id,
      purpose: 'Resepsiyon testi',
      scheduledStart: new Date(now + start),
      scheduledEnd: new Date(now + end),
      status,
    },
  });
  const qr = await qrTokenService.generateForVisit({
    visitId: visit.id,
    validFrom: new Date(now + start),
    validUntil: new Date(now + end),
  });
  return { visit, qr };
}

const scan = (qr, scanType) =>
  request(app).post('/api/reception/scan').set(headers).send({ qr, scanType });

const manual = (body) => request(app).post('/api/reception/manual').set(headers).send(body);

describe('Resepsiyon API, gerçek veritabanı', () => {
  beforeAll(() => {
    jest.spyOn(mailService, 'queueInvitationDelivery').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  beforeEach(async () => {
    await resetTransactionalData();
    [host, receptionist] = await Promise.all([
      createUser({ roles: ['EMPLOYEE'] }),
      createUser({ roles: ['RECEPTION'] }),
    ]);
    headers = authHeaders(receptionist, ['RECEPTION']);
  });

  afterAll(async () => {
    jest.restoreAllMocks();
    await resetTransactionalData();
    await prisma.$disconnect();
  });

  describe('Altı red kodu HTTP durumu ve code ile', () => {
    test('QR_INVALID 422: değiştirilmiş QR', async () => {
      const { qr } = await createVisit();
      const tampered = qr.checkIn.qr.slice(0, -2) + (qr.checkIn.qr.endsWith('AA') ? 'BB' : 'AA');

      const res = await scan(tampered, 'CHECK_IN');

      expect([res.status, res.body.code]).toEqual([422, 'QR_INVALID']);
    });

    test('QR_INVALID 422: çıkış QR\'ı giriş olarak okutulursa', async () => {
      const { qr } = await createVisit();

      const res = await scan(qr.checkOut.qr, 'CHECK_IN');

      expect([res.status, res.body.code]).toEqual([422, 'QR_INVALID']);
    });

    test('QR_USED 409: aynı giriş QR\'ı ikinci kez', async () => {
      const { qr } = await createVisit();
      expect((await scan(qr.checkIn.qr, 'CHECK_IN')).status).toBe(200);

      const res = await scan(qr.checkIn.qr, 'CHECK_IN');

      expect([res.status, res.body.code]).toEqual([409, 'QR_USED']);
    });

    test('QR_EXPIRED 422', async () => {
      const { qr } = await createVisit({ start: -2 * HOUR, end: -HOUR });

      const res = await scan(qr.checkIn.qr, 'CHECK_IN');

      expect([res.status, res.body.code]).toEqual([422, 'QR_EXPIRED']);
    });

    test('QR_NOT_YET_VALID 422', async () => {
      const { qr } = await createVisit({ start: HOUR, end: 2 * HOUR });

      const res = await scan(qr.checkIn.qr, 'CHECK_IN');

      expect([res.status, res.body.code]).toEqual([422, 'QR_NOT_YET_VALID']);
    });

    test('QR_REVOKED 422: iptal edilmiş ziyaret', async () => {
      const { visit, qr } = await createVisit();
      const cancel = await request(app)
        .post(`/api/visits/${visit.id}/cancel`)
        .set(authHeaders(host, ['EMPLOYEE']));
      expect(cancel.status).toBe(200);

      const res = await scan(qr.checkIn.qr, 'CHECK_IN');

      expect([res.status, res.body.code]).toEqual([422, 'QR_REVOKED']);
    });

    test('INVALID_STATE 409: girişsiz çıkış', async () => {
      const { qr } = await createVisit();

      const res = await scan(qr.checkOut.qr, 'CHECK_OUT');

      expect([res.status, res.body.code]).toEqual([409, 'INVALID_STATE']);
    });

    test('Her red tarama geçmişine doğru sonuçla yazılır', async () => {
      const { qr } = await createVisit({ start: HOUR, end: 2 * HOUR });
      await scan(qr.checkIn.qr, 'CHECK_IN');
      await scan('aos1.olmayan.token', 'CHECK_IN');

      const results = (await prisma.qrScanLog.findMany({ select: { result: true } })).map((r) => r.result);

      expect(results.sort()).toEqual(['REJECTED_INVALID', 'REJECTED_NOT_YET_VALID']);
    });
  });

  test('Başarılı tarama ziyaret ve ziyaretçi özetini döner', async () => {
    const { visit, qr } = await createVisit();

    const res = await scan(qr.checkIn.qr, 'CHECK_IN');

    expect(res.status).toBe(200);
    expect(res.body.data.visit).toMatchObject({
      id: visit.id,
      status: 'CHECKED_IN',
      visitor: { fullName: 'Resepsiyon Ziyaretçi' },
      host: { id: host.id },
    });

    // QR ile giriş ve çıkış audit'e işlemi yapan resepsiyonistle yazılır (demo adım 8).
    expect((await scan(qr.checkOut.qr, 'CHECK_OUT')).status).toBe(200);
    const audits = await prisma.auditLog.findMany({
      where: { entityId: visit.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(audits.map((entry) => [entry.action, entry.actorId])).toEqual([
      ['CHECK_IN', receptionist.id],
      ['CHECK_OUT', receptionist.id],
    ]);
    expect(JSON.stringify(audits)).not.toContain(qr.checkIn.qr);
  });

  test('Reddedilen tarama audit kaydı bırakmaz', async () => {
    const { visit, qr } = await createVisit();

    expect((await scan(qr.checkOut.qr, 'CHECK_OUT')).status).toBe(409);

    expect(await prisma.auditLog.count({ where: { entityId: visit.id } })).toBe(0);
  });

  describe('Manuel işlem', () => {
    test('Gerekçesiz ya da kısa gerekçeli istek 400 verir ve hiçbir şey değişmez', async () => {
      const { visit } = await createVisit();

      for (const body of [
        { visitId: visit.id, action: 'CHECK_IN' },
        { visitId: visit.id, action: 'CHECK_IN', reason: '   kısa   ' },
      ]) {
        const res = await manual(body);
        expect(res.status).toBe(400);
      }

      expect((await prisma.visit.findUnique({ where: { id: visit.id } })).status).toBe('PLANNED');
      expect(await prisma.auditLog.count({ where: { action: 'MANUAL_OVERRIDE' } })).toBe(0);
    });

    test('Gerekçeli giriş: ziyaret içeride, tarama geçmişine MANUAL_OVERRIDE ve audit yazılır', async () => {
      const { visit } = await createVisit();
      const reason = 'Ziyaretçinin telefonu kapalı, kimlik kontrol edildi';

      const res = await manual({ visitId: visit.id, action: 'CHECK_IN', reason });

      expect(res.status).toBe(200);
      expect(res.body.data.visit.status).toBe('CHECKED_IN');

      const log = await prisma.qrScanLog.findFirst({ where: { result: 'MANUAL_OVERRIDE' } });
      expect(log).toMatchObject({ scanType: 'CHECK_IN', reason, scannedById: receptionist.id });

      const auditLog = await prisma.auditLog.findFirst({ where: { action: 'MANUAL_OVERRIDE', entityId: visit.id } });
      expect(auditLog.actorId).toBe(receptionist.id);
      expect(auditLog.metadata).toMatchObject({ reason, previousStatus: 'PLANNED', newStatus: 'CHECKED_IN' });

      // Ziyaret detayındaki tarama geçmişinde görünür.
      const detail = await request(app)
        .get(`/api/visits/${visit.id}`)
        .set(authHeaders(host, ['EMPLOYEE']));
      const history = detail.body.data.qrTokens.flatMap((token) => token.scanLogs);
      expect(history.map((entry) => entry.result)).toContain('MANUAL_OVERRIDE');
    });

    test('Geçersiz durumda manuel çıkış 409 INVALID_STATE verir', async () => {
      const { visit } = await createVisit();

      const res = await manual({ visitId: visit.id, action: 'CHECK_OUT', reason: 'Girişi olmayan çıkış denemesi' });

      expect([res.status, res.body.code]).toEqual([409, 'INVALID_STATE']);
    });

    test('UUID olmayan visitId 500 değil 400 verir', async () => {
      const res = await manual({ visitId: 'olmayan-id', action: 'CHECK_IN', reason: 'Biçimsiz kimlik denemesi' });

      expect(res.status).toBe(400);
    });

    test('Var olmayan ziyaret 404 verir', async () => {
      const res = await manual({
        visitId: '00000000-0000-4000-8000-000000000000',
        action: 'CHECK_IN',
        reason: 'Olmayan ziyaret denemesi',
      });

      expect([res.status, res.body.code]).toEqual([404, 'VISIT_NOT_FOUND']);
    });
  });

  describe('Davetsiz kayıt', () => {
    test('Doğrudan girişli kayıt ziyareti içeride oluşturur ve audit yazar', async () => {
      const res = await request(app).post('/api/reception/walk-ins').set(headers).send({
        visitorName: 'Davetsiz Ziyaretçi',
        hostId: host.id,
        purpose: 'Kargo teslimi',
        immediateCheckIn: true,
      });

      expect(res.status).toBe(201);
      expect(res.body.data.visit).toMatchObject({ source: 'WALK_IN', status: 'CHECKED_IN' });
      expect(
        await prisma.auditLog.count({ where: { action: 'WALK_IN_CREATED', entityId: res.body.data.visit.id } })
      ).toBe(1);
    });

    test('UUID olmayan hostId 500 değil 400 verir', async () => {
      const res = await request(app).post('/api/reception/walk-ins').set(headers).send({
        visitorName: 'Davetsiz Ziyaretçi',
        hostId: 'olmayan-id',
        purpose: 'Deneme',
      });

      expect(res.status).toBe(400);
      expect(await prisma.visit.count()).toBe(0);
    });
  });

  test('Bugünün ziyaretleri İstanbul gününe göre süzülür', async () => {
    const istanbulDay = (date) =>
      new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(date);
    const today = istanbulDay(new Date());

    const { visit: current } = await createVisit();
    const { visit: tomorrow } = await createVisit({ start: 26 * HOUR, end: 27 * HOUR });
    const { visit: yesterday } = await createVisit({ start: -26 * HOUR, end: -25 * HOUR });

    const res = await request(app).get('/api/reception/today').set(headers);
    const ids = res.body.data.visits.map((visit) => visit.id);

    expect(res.status).toBe(200);
    expect(istanbulDay(current.scheduledStart)).toBe(today);
    expect(ids).toContain(current.id);
    expect(ids).not.toContain(tomorrow.id);
    expect(ids).not.toContain(yesterday.id);
  });

  // H8-6 (#157): ev sahibi daveti iptal ederken resepsiyon aynı anda QR'ı okutur. Hangisinin
  // kazanacağı belirsizdir; her iki durumda da sonuç tutarlı olmalı: ikisi birden başarılı olmaz.
  describe('iptal ile okutmanın yarışı', () => {
    test('20 denemede her seferinde yalnızca biri başarılı, ziyaret, QR ve audit tutarlı', async () => {
      const hostHeaders = authHeaders(host, ['EMPLOYEE']);
      const outcomes = { cancelled: 0, checkedIn: 0 };

      for (let i = 0; i < 20; i += 1) {
        const { visit, qr } = await createVisit();
        const [cancel, checkIn] = await Promise.all([
          request(app).post(`/api/visits/${visit.id}/cancel`).set(hostHeaders).send(),
          scan(qr.checkIn.qr, 'CHECK_IN'),
        ]);

        const stored = await prisma.visit.findUnique({ where: { id: visit.id } });
        const token = await prisma.qrToken.findFirst({ where: { visitId: visit.id, type: 'CHECK_IN' } });
        const cancelledAudits = await prisma.auditLog.count({ where: { entityId: visit.id, action: 'VISIT_CANCELLED' } });

        expect([cancel.status, checkIn.status].filter((status) => status === 200)).toHaveLength(1);
        if (cancel.status === 200) {
          outcomes.cancelled += 1;
          expect(checkIn.status).toBeGreaterThanOrEqual(400);
          expect(stored).toMatchObject({ status: 'CANCELLED', checkedInAt: null });
          expect(token.status).toBe('REVOKED');
          expect(cancelledAudits).toBe(1);
        } else {
          outcomes.checkedIn += 1;
          expect(cancel.status).toBe(409);
          expect(stored.status).toBe('CHECKED_IN');
          expect(stored.checkedInAt).not.toBeNull();
          expect(token.status).toBe('USED');
          expect(cancelledAudits).toBe(0);
        }
      }

      expect(outcomes.cancelled + outcomes.checkedIn).toBe(20);
    });
  });
});
