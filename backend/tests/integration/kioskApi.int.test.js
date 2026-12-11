// #98, #99 — Kiosk API: metinler, ev sahibi araması, davetsiz kayıt, davet sorgusu
const request = require('supertest');
const app = require('../../src/app');
const mailService = require('../../src/services/mailService');
const qrTokenService = require('../../src/services/qrTokenService');
const { prisma, resetTransactionalData, createUser, createKiosk, authHeaders, flushBackground } = require('./helpers');

let kiosk;
let host;
const kioskGet = (path) => request(app).get(`/api/kiosk${path}`).set('X-Kiosk-Key', kiosk.key);
const kioskPost = (path, body) => request(app).post(`/api/kiosk${path}`).set('X-Kiosk-Key', kiosk.key).send(body);

async function consents() {
  const res = await kioskGet('/notices');
  return { kvkkVersionId: res.body.data.kvkk.id, isgVersionId: res.body.data.isg.id };
}

describe('Kiosk API (#98, #99)', () => {
  beforeAll(() => {
    jest.spyOn(mailService, 'queueInvitationDelivery').mockImplementation(() => {});
  });
  beforeEach(async () => {
    await resetTransactionalData();
    kiosk = await createKiosk();
    host = await createUser();
    await prisma.user.update({ where: { id: host.id }, data: { firstName: 'Ayşe', lastName: 'Kiosktest', phone: '05550000000' } });
  });
  afterAll(() => prisma.$disconnect());

  describe('GET /notices', () => {
    test('güncel KVKK ve İSG metnini sürümüyle döner', async () => {
      const res = await kioskGet('/notices');
      expect(res.status).toBe(200);
      expect(res.body.data.kvkk).toMatchObject({ type: 'KVKK', version: expect.any(String), body: expect.any(String) });
      expect(res.body.data.isg.type).toBe('ISG');
    });
  });

  describe('GET /hosts', () => {
    test('yalnızca kimlik, ad ve departman döner; e-posta / telefon yok', async () => {
      const res = await kioskGet('/hosts?search=kiosktest');
      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(1);
      expect(Object.keys(res.body.data[0]).sort()).toEqual(['department', 'id', 'name']);
      expect(res.body.data[0].name).toBe('Ayşe Kiosktest');
      expect(JSON.stringify(res.body)).not.toMatch(/@|0555/);
    });

    test('2 harften kısa arama boş liste döner (tüm çalışanlar listelenemez)', async () => {
      const res = await kioskGet('/hosts?search=a');
      expect(res.body.data).toEqual([]);
      expect((await kioskGet('/hosts')).body.data).toEqual([]);
    });

    test('pasif kullanıcı listelenmez, en fazla 10 sonuç', async () => {
      await prisma.user.update({ where: { id: host.id }, data: { status: 'INACTIVE' } });
      expect((await kioskGet('/hosts?search=kiosktest')).body.data).toEqual([]);
      expect((await kioskGet('/hosts?search=Entegrasyon')).body.data.length).toBeLessThanOrEqual(10);
    });
  });

  describe('POST /walk-ins', () => {
    const body = async (overrides = {}) => ({
      visitorName: 'Mehmet Kaya',
      visitorCompany: 'Örnek A.Ş.',
      visitorPhone: '0555 111 2233',
      hostId: host.id,
      purpose: 'Toplantı',
      consents: await consents(),
      ...overrides,
    });

    test('kayıt PLANNED açılır, giriş yapılmaz; onaylar sürümle, audit ve bildirim yazılır', async () => {
      const res = await kioskPost('/walk-ins', await body());

      expect(res.status).toBe(201);
      expect(res.body.data).toEqual({ hostName: 'Ayşe K.', createdAt: expect.any(String) });

      const visit = await prisma.visit.findFirst({ where: { hostId: host.id }, include: { consents: { include: { noticeVersion: true } } } });
      expect(visit).toMatchObject({ status: 'PLANNED', source: 'WALK_IN', checkedInAt: null });
      expect(visit.consents.map((c) => c.noticeVersion.type).sort()).toEqual(['ISG', 'KVKK']);
      expect(visit.consents.every((c) => c.source === 'KIOSK' && c.kioskDeviceId === kiosk.device.id)).toBe(true);

      const audit = await prisma.auditLog.findFirst({ where: { action: 'KIOSK_WALK_IN_CREATED', entityId: visit.id } });
      expect(audit).toMatchObject({ actorId: null });
      expect(audit.metadata.kioskDeviceId).toBe(kiosk.device.id);

      await flushBackground();
      const notes = await prisma.notification.findMany({ where: { userId: host.id } });
      expect(notes).toHaveLength(1);
      expect(notes[0].type).toBe('WALK_IN_ARRIVED');
      // Ev sahibi çalışanın açabildiği sayfa (resepsiyon ekranı değil)
      expect(notes[0].link).toBe('/portal/invitations');
    });

    test('onaysız kayıt 400 CONSENT_REQUIRED, hiçbir şey yazılmaz', async () => {
      const res = await kioskPost('/walk-ins', await body({ consents: undefined }));
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('CONSENT_REQUIRED');
      expect(await prisma.visit.count()).toBe(0);
    });

    test('eski metin sürümüne verilen onay 409 NOTICE_OUTDATED', async () => {
      const old = await consents();
      const newer = await prisma.noticeVersion.create({
        data: { type: 'KVKK', version: 'int-yeni', title: 'Yeni', body: 'Yeni metin', publishedAt: new Date(Date.now() + 1000) },
      });
      try {
        const res = await kioskPost('/walk-ins', await body({ consents: old }));
        expect(res.status).toBe(409);
        expect(res.body.code).toBe('NOTICE_OUTDATED');
      } finally {
        await prisma.noticeVersion.delete({ where: { id: newer.id } });
      }
    });

    test('geçersiz ev sahibi 400, eksik ad 400', async () => {
      const pasif = await createUser({ status: 'INACTIVE' });
      expect((await kioskPost('/walk-ins', await body({ hostId: pasif.id }))).body.code).toBe('INVALID_HOST');
      expect((await kioskPost('/walk-ins', await body({ visitorName: '' }))).body.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('POST /invitations/lookup', () => {
    async function invitedVisit({ start = -60000, end = 3600000 } = {}) {
      const visitor = await prisma.visitor.create({ data: { fullName: 'Zeynep Yılmaz', email: 'int-k@example.com' } });
      const now = Date.now();
      const visit = await prisma.visit.create({
        data: { visitorId: visitor.id, hostId: host.id, purpose: 'Sorgu', scheduledStart: new Date(now + start), scheduledEnd: new Date(now + end) },
      });
      const qr = await qrTokenService.generateForVisit({ visitId: visit.id, scheduledStart: visit.scheduledStart, scheduledEnd: visit.scheduledEnd });
      return { visit, qr };
    }

    test('kısaltılmış adlar ve saat döner; e-posta ve kimlik yok', async () => {
      const { qr } = await invitedVisit();
      const res = await kioskPost('/invitations/lookup', { qr: qr.checkIn.qr });

      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ visitorName: 'Zeynep Y.', hostName: 'Ayşe K.', tooEarly: false });
      expect(JSON.stringify(res.body)).not.toMatch(/@|"id"/);
    });

    test('sorgu QR tüketmez: aynı QR resepsiyonda girişte kullanılabilir', async () => {
      const { visit, qr } = await invitedVisit();
      await kioskPost('/invitations/lookup', { qr: qr.checkIn.qr });
      await kioskPost('/invitations/lookup', { qr: qr.checkIn.qr });

      expect(await prisma.qrScanLog.count()).toBe(0);
      expect((await prisma.visit.findUnique({ where: { id: visit.id } })).status).toBe('PLANNED');

      const reception = await createUser({ roles: ['RECEPTION'] });
      const scan = await request(app)
        .post('/api/reception/scan')
        .set(authHeaders(reception, ['RECEPTION']))
        .send({ qr: qr.checkIn.qr, scanType: 'CHECK_IN' });
      expect(scan.status).toBe(200);
    });

    test.each([
      ['sahte QR', () => 'aos1.00000000-0000-4000-8000-000000000000.c2FodGU'],
      ['bozuk biçim', () => 'merhaba'],
    ])('%s için tek tip 404', async (_, makeQr) => {
      const res = await kioskPost('/invitations/lookup', { qr: makeQr() });
      expect(res.status).toBe(404);
      expect(res.body.code).toBe('INVITATION_NOT_FOUND');
    });

    test('çıkış QR, iptal edilmiş ve kullanılmış davet için de aynı 404', async () => {
      const { visit, qr } = await invitedVisit();
      expect((await kioskPost('/invitations/lookup', { qr: qr.checkOut.qr })).status).toBe(404);

      await prisma.visit.update({ where: { id: visit.id }, data: { status: 'CANCELLED' } });
      const cancelled = await kioskPost('/invitations/lookup', { qr: qr.checkIn.qr });
      expect(cancelled.status).toBe(404);
      expect(cancelled.body.message).toBe('Davet bulunamadı. Lütfen resepsiyona başvurun.');
    });

    test('anahtarsız sorgu 401', async () => {
      const res = await request(app).post('/api/kiosk/invitations/lookup').send({ qr: 'x' });
      expect(res.status).toBe(401);
    });
  });
});
