// H8-6 (#157): IP başına hız sınırları, gerçek uygulama ve veritabanıyla. Sınırlar test için
// düşürülür; limiter modül yüklenirken değeri okuduğu için değişkenler require'dan önce verilir.
// Parola sıfırlama isteği (forgot-password) passwordReset.int, kiosk kioskDevice.int içinde sınanır.
process.env.LOGIN_RATE_LIMIT = '3';
process.env.ACCOUNT_TOKEN_RATE_LIMIT = '3';

const request = require('supertest');
const { prisma, resetTransactionalData, createUser, TEST_PASSWORD } = require('./helpers');
const app = require('../../src/app');

beforeAll(async () => {
  await resetTransactionalData();
});

afterAll(async () => {
  await resetTransactionalData();
  await prisma.$disconnect();
});

test('giriş: 3 başarısız denemeden sonra aynı IP 429 alır; başarılı giriş sayılmaz', async () => {
  const user = await createUser();
  // Başarılı girişler sınıra eklenmez (aynı IP'yi paylaşan ofis).
  for (let i = 0; i < 4; i += 1) {
    expect((await request(app).post('/api/auth/login').send({ email: user.email, password: TEST_PASSWORD })).status).toBe(200);
  }
  // Hesap kilidine (5 hatalı deneme / hesap) takılmamak için her denemede başka adres.
  for (let i = 0; i < 3; i += 1) {
    const res = await request(app).post('/api/auth/login').send({ email: `int-yok-${i}@smartoffice.test`, password: 'yanlis-parola' });
    expect(res.status).toBe(401);
  }
  const limited = await request(app).post('/api/auth/login').send({ email: user.email, password: TEST_PASSWORD });
  expect(limited.status).toBe(429);
  expect(await prisma.session.count({ where: { userId: user.id, revokedAt: null } })).toBe(4);
});

test('doğrulama ve sıfırlama bağlantısı ucu: ortak sınır aşılınca 429 RATE_LIMITED ve Retry-After', async () => {
  const statuses = [];
  for (let i = 0; i < 3; i += 1) {
    statuses.push((await request(app).post('/api/auth/verify-email').send({ token: `uydurma-${i}` })).status);
  }
  expect(statuses).toEqual([400, 400, 400]);

  const limited = await request(app).post('/api/auth/reset-password').send({ token: 'uydurma', password: 'YeniParola-2026!' });
  expect(limited.status).toBe(429);
  expect(limited.body.code).toBe('RATE_LIMITED');
  expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
});
