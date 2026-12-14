// #103 — Uygulama içi bildirimler: liste, okundu, yetki ve ev sahibine ziyaretçi bildirimi
const request = require('supertest');
const app = require('../../src/app');
const mailService = require('../../src/services/mailService');
const qrTokenService = require('../../src/services/qrTokenService');
const notificationService = require('../../src/services/notificationService');
const { prisma, resetTransactionalData, createUser, authHeaders, flushBackground } = require('./helpers');

const NOTE = { type: 'LEAVE_DECIDED', title: 'İzin talebiniz onaylandı', body: 'Örnek', link: '/portal/leave' };

describe('Bildirimler (#103)', () => {
  let alice;
  let bob;

  beforeAll(() => {
    jest.spyOn(mailService, 'queueInvitationDelivery').mockImplementation(() => {});
  });
  beforeEach(async () => {
    await resetTransactionalData();
    [alice, bob] = await Promise.all([createUser(), createUser()]);
  });
  afterAll(() => prisma.$disconnect());

  test('kullanıcı yalnızca kendi bildirimlerini görür; okunmamış sayısı döner', async () => {
    await notificationService.notify([alice.id, bob.id], NOTE);
    await notificationService.notify(alice.id, { ...NOTE, title: 'İkinci' });

    const response = await request(app).get('/api/notifications').set(authHeaders(alice));

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(2);
    expect(response.body.data[0].title).toBe('İkinci'); // en yeni önce
    expect(response.body.unreadCount).toBe(2);

    const count = await request(app).get('/api/notifications/unread-count').set(authHeaders(bob));
    expect(count.body.data.count).toBe(1);
  });

  test('okundu işaretleme; başkasının bildirimi 404', async () => {
    await notificationService.notify([alice.id, bob.id], NOTE);
    const [bobs] = await prisma.notification.findMany({ where: { userId: bob.id } });
    const [alices] = await prisma.notification.findMany({ where: { userId: alice.id } });

    const foreign = await request(app).post(`/api/notifications/${bobs.id}/read`).set(authHeaders(alice));
    expect(foreign.status).toBe(404);
    expect(foreign.body.code).toBe('NOTIFICATION_NOT_FOUND');

    const own = await request(app).post(`/api/notifications/${alices.id}/read`).set(authHeaders(alice));
    expect(own.status).toBe(200);
    expect(own.body.data.readAt).not.toBeNull();

    const unread = await request(app).get('/api/notifications?unread=true').set(authHeaders(alice));
    expect(unread.body.data).toHaveLength(0);
    expect((await prisma.notification.findUnique({ where: { id: bobs.id } })).readAt).toBeNull();
  });

  test('tümünü okundu işaretle yalnızca kendi bildirimlerini etkiler', async () => {
    await notificationService.notify([alice.id, bob.id], NOTE);
    await notificationService.notify(alice.id, NOTE);

    const response = await request(app).post('/api/notifications/read-all').set(authHeaders(alice));

    expect(response.body.data.updated).toBe(2);
    expect(await notificationService.unreadCount(bob.id)).toBe(1);
  });

  test('oturumsuz istek 401', async () => {
    expect((await request(app).get('/api/notifications')).status).toBe(401);
  });

  test('ziyaretçi QR ile girince ev sahibine bildirim düşer', async () => {
    const reception = await createUser({ roles: ['RECEPTION'] });
    const visitor = await prisma.visitor.create({ data: { fullName: 'Deniz Ziyaretçi', email: 'int-n@example.com' } });
    const now = Date.now();
    const visit = await prisma.visit.create({
      data: {
        visitorId: visitor.id,
        hostId: alice.id,
        purpose: 'Bildirim testi',
        scheduledStart: new Date(now - 60000),
        scheduledEnd: new Date(now + 3600000),
      },
    });
    const qr = await qrTokenService.generateForVisit({
      visitId: visit.id,
      validFrom: new Date(now - 60000),
      validUntil: new Date(now + 3600000),
    });

    const scan = await request(app)
      .post('/api/reception/scan')
      .set(authHeaders(reception, ['RECEPTION']))
      .send({ qr: qr.checkIn.qr, scanType: 'CHECK_IN' });
    expect(scan.status).toBe(200);
    await flushBackground();

    const notes = await prisma.notification.findMany({ where: { userId: alice.id } });
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ type: 'VISITOR_CHECKED_IN', title: 'Ziyaretçiniz geldi' });
    // Ziyaretçinin adı bildirime yazılmaz (güvenlik taraması M3).
    expect(notes[0].body).not.toContain('Deniz Ziyaretçi');
    expect(notes[0].body).toMatch(/^Saat \d{2}:\d{2} için davet ettiğiniz ziyaretçi giriş yaptı\.$/);
  });

  test('bildirim yazılamasa da giriş işlemi başarılı olur (NTF-04)', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const spy = jest.spyOn(notificationService, 'notifyLater').mockImplementation(() => {
      throw new Error('bildirim servisi yok');
    });
    const reception = await createUser({ roles: ['RECEPTION'] });
    try {
      const response = await request(app)
        .post('/api/reception/walk-ins')
        .set(authHeaders(reception, ['RECEPTION']))
        .send({ visitorName: 'Kesinti Testi', hostId: alice.id, purpose: 'Test', immediateCheckIn: true });
      // notifyLater senkron hata fırlatırsa bile işlem tamamlanmış olmalı
      expect([200, 201]).toContain(response.status);
    } finally {
      spy.mockRestore();
    }
  });
});
