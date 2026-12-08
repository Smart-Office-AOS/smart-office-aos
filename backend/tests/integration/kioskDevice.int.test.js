// #97 — Kiosk cihaz anahtarı ve hız sınırı (KSK-05, K8)
const request = require('supertest');
const jwt = require('jsonwebtoken');
const app = require('../../src/app');
const { prisma, resetTransactionalData, createUser, createKiosk } = require('./helpers');
const { KIOSK_RATE_LIMIT_PER_MINUTE } = require('../../src/config/kiosk');

describe('Kiosk cihaz anahtarı (#97)', () => {
  beforeEach(resetTransactionalData);
  afterAll(() => prisma.$disconnect());

  test('geçerli anahtarla istek geçer, cihaz adı döner ve lastSeenAt yazılır', async () => {
    const { device, key } = await createKiosk();

    const response = await request(app).get('/api/kiosk/ping').set('X-Kiosk-Key', key);

    expect(response.status).toBe(200);
    expect(response.body.data.device.name).toBe(device.name);
    const stored = await prisma.kioskDevice.findUnique({ where: { id: device.id } });
    expect(stored.lastSeenAt).not.toBeNull();
  });

  test('anahtar veritabanında düz metin olarak tutulmaz', async () => {
    const { device, key } = await createKiosk();
    const stored = await prisma.kioskDevice.findUnique({ where: { id: device.id } });
    expect(stored.keyHash).not.toContain(key);
    expect(stored.keyHash).toMatch(/^[0-9a-f]{64}$/);
  });

  test.each([
    ['anahtarsız', undefined],
    ['yanlış anahtar', 'ksk_bu-anahtar-hicbir-cihaza-ait-degil'],
  ])('%s istek 401 KIOSK_UNAUTHORIZED', async (_, key) => {
    const req = request(app).get('/api/kiosk/ping');
    if (key) req.set('X-Kiosk-Key', key);
    const response = await req;

    expect(response.status).toBe(401);
    expect(response.body.code).toBe('KIOSK_UNAUTHORIZED');
  });

  test('pasif cihazın anahtarı reddedilir', async () => {
    const { key } = await createKiosk({ isActive: false });
    const response = await request(app).get('/api/kiosk/ping').set('X-Kiosk-Key', key);
    expect(response.status).toBe(401);
  });

  test('kullanıcı oturumu (JWT) kiosk anahtarı yerine geçmez', async () => {
    const admin = await createUser({ roles: ['ADMIN'] });
    const token = jwt.sign({ sub: admin.id, email: admin.email, roles: ['ADMIN'] }, process.env.JWT_SECRET);

    const response = await request(app).get('/api/kiosk/ping').set('Authorization', `Bearer ${token}`);
    expect(response.status).toBe(401);
  });

  test('cihaz başına hız sınırı aşılınca 429 ve Retry-After; başka cihaz etkilenmez', async () => {
    const first = await createKiosk();
    const second = await createKiosk();

    for (let i = 0; i < KIOSK_RATE_LIMIT_PER_MINUTE; i += 1) {
      const ok = await request(app).get('/api/kiosk/ping').set('X-Kiosk-Key', first.key);
      expect(ok.status).toBe(200);
    }
    const limited = await request(app).get('/api/kiosk/ping').set('X-Kiosk-Key', first.key);
    expect(limited.status).toBe(429);
    expect(limited.body.code).toBe('RATE_LIMITED');
    expect(limited.headers['retry-after']).toBeDefined();

    const other = await request(app).get('/api/kiosk/ping').set('X-Kiosk-Key', second.key);
    expect(other.status).toBe(200);
  });
});
