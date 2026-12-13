// H8-6 (#157): belirteç, istek kaynağı ve girdi kenar durumları, gerçek route ve veritabanıyla.
// Birim testlerdeki (authMiddleware.test.js, allowedOrigins.test.js) mock'lu vakaları tekrar etmez;
// gerçek uygulamada eksik kalanları kapsar.
const crypto = require('crypto');
const request = require('supertest');
const { prisma, resetTransactionalData, createUser, authHeaders, TEST_PASSWORD } = require('./helpers');
const { jwt, JWT_SECRET } = require('../../src/config/jwt');
const qrTokenService = require('../../src/services/qrTokenService');
const app = require('../../src/app');

const ORIGIN = 'http://localhost:5173';
const PROTECTED = '/api/notifications';

const bearer = (token) => ({ Authorization: `Bearer ${token}` });
const sign = (user, options = {}, secret = JWT_SECRET) =>
  jwt.sign({ sub: user.id, email: user.email, roles: ['EMPLOYEE'] }, secret, { expiresIn: '15m', ...options });

function base64url(value) {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

beforeEach(async () => {
  await resetTransactionalData();
});

afterAll(async () => {
  await resetTransactionalData();
  await prisma.$disconnect();
});

describe('erişim belirteci', () => {
  let user;
  beforeEach(async () => {
    user = await createUser();
  });

  test('geçerli belirteç kabul edilir (karşılaştırma için)', async () => {
    expect((await request(app).get(PROTECTED).set(bearer(sign(user)))).status).toBe(200);
  });

  test('süresi dolmuş belirteç 401', async () => {
    const expired = jwt.sign(
      { sub: user.id, email: user.email, roles: ['EMPLOYEE'], exp: Math.floor(Date.now() / 1000) - 60 },
      JWT_SECRET,
    );
    expect((await request(app).get(PROTECTED).set(bearer(expired))).status).toBe(401);
  });

  test('imzası bozulmuş belirteç 401', async () => {
    const token = sign(user);
    const [header, payload, signature] = token.split('.');
    const flipped = signature[0] === 'A' ? `B${signature.slice(1)}` : `A${signature.slice(1)}`;
    expect((await request(app).get(PROTECTED).set(bearer(`${header}.${payload}.${flipped}`))).status).toBe(401);
  });

  test('içeriği değiştirilmiş (rol yükseltilmiş) belirteç 401', async () => {
    const [header, , signature] = sign(user).split('.');
    const forged = base64url({ sub: user.id, email: user.email, roles: ['ADMIN'], exp: Math.floor(Date.now() / 1000) + 600 });
    expect((await request(app).get('/api/users').set(bearer(`${header}.${forged}.${signature}`))).status).toBe(401);
  });

  test('başka anahtarla imzalanmış belirteç 401', async () => {
    const foreign = sign(user, {}, crypto.randomBytes(48).toString('hex'));
    expect((await request(app).get(PROTECTED).set(bearer(foreign))).status).toBe(401);
  });

  test('imzasız (alg: none) belirteç 401', async () => {
    const unsigned = `${base64url({ alg: 'none', typ: 'JWT' })}.${base64url({
      sub: user.id, email: user.email, roles: ['ADMIN'], exp: Math.floor(Date.now() / 1000) + 600,
    })}.`;
    expect((await request(app).get(PROTECTED).set(bearer(unsigned))).status).toBe(401);
  });

  test('pasife alınan kullanıcının süresi dolmamış belirteci hemen reddedilir (AUTH-10)', async () => {
    const admin = await createUser({ roles: ['ADMIN'] });
    const token = sign(user);
    expect((await request(app).get(PROTECTED).set(bearer(token))).status).toBe(200);

    const deactivated = await request(app)
      .patch(`/api/users/${user.id}/status`)
      .set(authHeaders(admin))
      .send({ status: 'INACTIVE' });
    expect(deactivated.status).toBe(200);

    expect((await request(app).get(PROTECTED).set(bearer(token))).status).toBe(401);
  });

  // H9-8 (#172): roller her istekte veritabanından okunur; belirteçteki rol listesi yetki için kullanılmaz.
  test('rolü kaldırılan kullanıcının süresi dolmamış belirteci o role ait uca hemen 403 alır', async () => {
    const admin = await createUser({ roles: ['ADMIN'] });
    const receptionist = await createUser({ roles: ['RECEPTION', 'EMPLOYEE'] });
    const token = authHeaders(receptionist);
    expect((await request(app).get('/api/reception/today').set(token)).status).toBe(200);

    const changed = await request(app)
      .put(`/api/users/${receptionist.id}/roles`)
      .set(authHeaders(admin))
      .send({ roles: ['EMPLOYEE'] });
    expect(changed.status).toBe(200);

    expect((await request(app).get('/api/reception/today').set(token)).status).toBe(403);
    expect((await request(app).get(PROTECTED).set(token)).status).toBe(200);
  });

  test('rol eklenen kullanıcının eski belirteci yeni role ait uca hemen erişir', async () => {
    const admin = await createUser({ roles: ['ADMIN'] });
    const token = sign(user);
    expect((await request(app).get('/api/reception/today').set(bearer(token))).status).toBe(403);

    const changed = await request(app)
      .put(`/api/users/${user.id}/roles`)
      .set(authHeaders(admin))
      .send({ roles: ['EMPLOYEE', 'RECEPTION'] });
    expect(changed.status).toBe(200);

    expect((await request(app).get('/api/reception/today').set(bearer(token))).status).toBe(200);
  });

  test('belirteçte olup veritabanında olmayan rol yetki vermez', async () => {
    const forged = jwt.sign({ sub: user.id, email: user.email, roles: ['ADMIN'] }, JWT_SECRET, { expiresIn: '15m' });
    expect((await request(app).get('/api/users').set(bearer(forged))).status).toBe(403);
  });

  test('silinmiş (artık olmayan) kullanıcının belirteci 401', async () => {
    const ghost = { id: crypto.randomUUID(), email: 'int-yok@smartoffice.test' };
    expect((await request(app).get(PROTECTED).set(bearer(sign(ghost)))).status).toBe(401);
  });
});

describe('yenileme çerezi ve istek kaynağı', () => {
  async function login() {
    const user = await createUser();
    const res = await request(app).post('/api/auth/login').send({ email: user.email, password: TEST_PASSWORD });
    expect(res.status).toBe(200);
    const cookie = res.headers['set-cookie'].find((value) => value.startsWith('refreshToken=')).split(';')[0];
    return { user, cookie };
  }

  test('çıkıştan sonra aynı yenileme çerezi tekrar kullanılamaz', async () => {
    const { user, cookie } = await login();
    const logout = await request(app).post('/api/auth/logout').set('Origin', ORIGIN).set('Cookie', cookie);
    expect(logout.status).toBe(200);

    const refresh = await request(app).post('/api/auth/refresh').set('Origin', ORIGIN).set('Cookie', cookie);
    expect(refresh.status).toBe(401);
    expect(await prisma.session.count({ where: { userId: user.id, revokedAt: null } })).toBe(0);
  });

  test('listede olmayan Origin ile yenileme 403 ve oturum dönmez', async () => {
    const { user, cookie } = await login();
    const refresh = await request(app).post('/api/auth/refresh').set('Origin', 'https://saldirgan.example').set('Cookie', cookie);
    expect(refresh.status).toBe(403);
    expect(refresh.headers['set-cookie']).toBeUndefined();
    // Reddedilen istek çerezi tüketmez; doğru kaynaktan yenileme çalışır.
    expect((await request(app).post('/api/auth/refresh').set('Origin', ORIGIN).set('Cookie', cookie)).status).toBe(200);
    expect(await prisma.session.count({ where: { userId: user.id, revokedAt: null } })).toBe(1);
  });

  test('listede olmayan Origin ile çıkış 403 ve oturum açık kalır', async () => {
    const { user, cookie } = await login();
    const logout = await request(app).post('/api/auth/logout').set('Origin', 'https://saldirgan.example').set('Cookie', cookie);
    expect(logout.status).toBe(403);
    expect(await prisma.session.count({ where: { userId: user.id, revokedAt: null } })).toBe(1);
  });
});

describe('girdi sınırları', () => {
  let admin;
  beforeEach(async () => {
    admin = await createUser({ roles: ['ADMIN'] });
  });

  const LIST_ROUTES = ['/api/users', '/api/audit-logs', '/api/departments', '/api/emergencies', '/api/data-requests', '/api/notifications'];

  test.each(LIST_ROUTES)('%s: geçersiz sayfalama 400, aşırı büyük sayfa numarası 500 değil', async (route) => {
    for (const query of ['page=0', 'page=-1', 'limit=0', 'limit=-5', 'limit=100000', 'page=abc', 'limit=1.5']) {
      const res = await request(app).get(`${route}?${query}`).set(authHeaders(admin));
      expect({ query, status: res.status }).toEqual({ query, status: 400 });
    }
    const huge = await request(app).get(`${route}?page=9007199254740991`).set(authHeaders(admin));
    expect([200, 400]).toContain(huge.status);
  });

  test('aşırı uzun alanlar 400 ya da 413 döner, 500 dönmez', async () => {
    const long = 'a'.repeat(20_000);
    const responses = await Promise.all([
      request(app).post('/api/auth/login').send({ email: `${long}@smartoffice.test`, password: long }),
      request(app).post('/api/auth/forgot-password').send({ email: `${long}@smartoffice.test` }),
      request(app).post('/api/departments').set(authHeaders(admin)).send({ name: long }),
      request(app).post('/api/data-requests').set(authHeaders(admin)).send({ type: 'ACCESS', description: long }),
      // Adres satırı Node'un başlık sınırının (16 KB) altında kalsın diye arama daha kısa.
      request(app).get(`/api/users?search=${'a'.repeat(5000)}`).set(authHeaders(admin)),
    ]);
    for (const res of responses) {
      expect([400, 401, 413]).toContain(res.status);
    }
    // Gövde sınırı (express.json varsayılanı 100 KB) aşılınca 413
    const body = await request(app).post('/api/departments').set(authHeaders(admin)).send({ name: 'a'.repeat(200_000) });
    expect(body.status).toBe(413);
  });
});

describe('QR belirtecinde değiştirilmiş karakterler (gerçek tarama ucu)', () => {
  test('değiştirilmiş, kısaltılmış, uzatılmış ya da yabancı karakterli QR reddedilir, ziyaret değişmez', async () => {
    const host = await createUser();
    const reception = await createUser({ roles: ['RECEPTION'] });
    const visitor = await prisma.visitor.create({ data: { fullName: 'QR Kenar Ziyaretçi' } });
    const visit = await prisma.visit.create({
      data: {
        visitorId: visitor.id, hostId: host.id, purpose: 'Test',
        scheduledStart: new Date(Date.now() - 60_000), scheduledEnd: new Date(Date.now() + 3_600_000),
      },
    });
    const { checkIn } = await qrTokenService.generateForVisit({
      visitId: visit.id, validFrom: new Date(Date.now() - 60_000), validUntil: new Date(Date.now() + 3_600_000),
    });
    const qr = checkIn.qr;
    const swap = (index) => qr.slice(0, index) + (qr[index] === 'a' ? 'b' : 'a') + qr.slice(index + 1);
    const variants = [
      swap(qr.length - 1), swap(Math.floor(qr.length / 2)), swap(0),
      qr.slice(0, -1), `${qr}a`, `${qr}\u0000`, qr.replace(/.$/, 'ş'), qr.toUpperCase(), 'x'.repeat(5000),
    ].filter((value) => value !== qr);

    for (const variant of variants) {
      const res = await request(app).post('/api/reception/scan').set(authHeaders(reception)).send({ qr: variant, scanType: 'CHECK_IN' });
      expect(res.status).toBeGreaterThanOrEqual(400);
      expect(res.status).toBeLessThan(500);
    }
    expect((await prisma.visit.findUnique({ where: { id: visit.id } })).status).toBe('PLANNED');

    // Asıl kod hâlâ geçerli: denemeler onu tüketmedi.
    const ok = await request(app).post('/api/reception/scan').set(authHeaders(reception)).send({ qr, scanType: 'CHECK_IN' });
    expect(ok.status).toBe(200);
  });
});
