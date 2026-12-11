const { prisma, resetTransactionalData, createUser, TEST_PASSWORD, tally } = require('./helpers');
const authService = require('../../src/services/authService');

const client = { ipAddress: '127.0.0.1', userAgent: 'jest-integration' };

describe('Hesap kilidi ve oturum yenileme, gerçek veritabanı', () => {
  beforeEach(async () => {
    await resetTransactionalData();
  });

  afterAll(async () => {
    await resetTransactionalData();
    await prisma.$disconnect();
  });

  test('5. hatalı denemede hesap kilitlenmeli, sonra doğru parola da kilit hatası almalı', async () => {
    const user = await createUser();

    for (let i = 1; i < authService.MAX_FAILED_ATTEMPTS; i++) {
      await expect(
        authService.login({ email: user.email, password: 'yanlis-parola', ...client })
      ).rejects.toThrow('E-posta veya şifre hatalı.');
    }

    await expect(
      authService.login({ email: user.email, password: 'yanlis-parola', ...client })
    ).rejects.toBeInstanceOf(authService.AccountLockedError);

    await expect(
      authService.login({ email: user.email, password: TEST_PASSWORD, ...client })
    ).rejects.toBeInstanceOf(authService.AccountLockedError);

    // Kilitliyken deneme kaydedilmez: kilit saldırganca uzatılamaz.
    expect(await prisma.loginAttempt.count({ where: { email: user.email } })).toBe(
      authService.MAX_FAILED_ATTEMPTS
    );
  });

  test('Aynı anda gelen 20 hatalı deneme sonrası hesap kilitli olmalı', async () => {
    const user = await createUser();

    const results = await Promise.allSettled(
      Array.from({ length: 20 }, () =>
        authService.login({ email: user.email, password: 'yanlis-parola', ...client })
      )
    );

    expect(tally(results).fulfilled).toBe(0);
    await expect(
      authService.login({ email: user.email, password: TEST_PASSWORD, ...client })
    ).rejects.toBeInstanceOf(authService.AccountLockedError);
  });

  test('Kilitlenmemiş hesap doğru parolayla giriş yapabilmeli ve oturum oluşmalı', async () => {
    const user = await createUser();

    await expect(
      authService.login({ email: user.email, password: 'yanlis-parola', ...client })
    ).rejects.toThrow('E-posta veya şifre hatalı.');

    const result = await authService.login({ email: user.email, password: TEST_PASSWORD, ...client });

    expect(result.user.email).toBe(user.email);
    expect(await prisma.session.count({ where: { userId: user.id, revokedAt: null } })).toBe(1);
  });

  test('İki sekme aynı çerezle eşzamanlı yenilerse oturumlar kapanmaz, çerez silinmez', async () => {
    const request = require('supertest');
    const app = require('../../src/app');
    const user = await createUser();
    const origin = 'http://localhost:5173';

    const login = await request(app).post('/api/auth/login').send({ email: user.email, password: TEST_PASSWORD });
    expect(login.status).toBe(200);
    const cookie = login.headers['set-cookie'].find((value) => value.startsWith('refreshToken='));

    const refresh = () => request(app).post('/api/auth/refresh').set('Origin', origin).set('Cookie', cookie.split(';')[0]);
    const first = await refresh();
    const second = await refresh();

    expect(first.status).toBe(200);
    expect(second.status).toBe(401);
    // İkinci yanıt öbür sekmenin yeni çerezini silmemeli
    expect(second.headers['set-cookie']).toBeUndefined();
    // Hırsızlık sayılmadı: ilk yenilemenin açtığı oturum açık kalır
    expect(await prisma.session.count({ where: { userId: user.id, revokedAt: null } })).toBe(1);
  });
});
