// Hafta 7 — Parola sıfırlama (K21, #141)
process.env.FORGOT_PASSWORD_RATE_LIMIT = '8';

const request = require('supertest');
const app = require('../../src/app');
const mailService = require('../../src/services/mailService');
const authService = require('../../src/services/authService');
const accountTokenService = require('../../src/services/accountTokenService');
const { prisma, resetTransactionalData, createUser, TEST_PASSWORD, tally } = require('./helpers');

const NEW_PASSWORD = 'YeniParola-2026!';
const client = { ipAddress: '127.0.0.1', userAgent: 'jest-integration' };
let mailSpy;

// Sıfırlama e-postasındaki bağlantıdan token'ı alır (e-posta gerçekte gönderilmez).
function lastMailedToken() {
  const call = mailSpy.mock.calls.at(-1);
  return new URL(call[0].link).searchParams.get('token');
}

function forgot(email) {
  return request(app).post('/api/auth/forgot-password').send({ email });
}

function reset(token, password = NEW_PASSWORD) {
  return request(app).post('/api/auth/reset-password').send({ token, password });
}

beforeAll(async () => {
  await resetTransactionalData();
});

beforeEach(async () => {
  mailSpy = jest.spyOn(mailService, 'queueAccountEmail').mockImplementation(() => {});
  await prisma.accountToken.deleteMany();
});

afterEach(() => {
  jest.restoreAllMocks();
});

afterAll(async () => {
  await resetTransactionalData();
  await prisma.$disconnect();
});

describe('Parola sıfırlama isteği', () => {
  test('Kayıtlı ve kayıtsız e-posta aynı yanıtı almalı; token yalnızca özet olarak saklanmalı', async () => {
    const user = await createUser();

    const started = Date.now();
    const known = await forgot(user.email.toUpperCase());
    const knownMs = Date.now() - started;
    const unknownStarted = Date.now();
    const unknown = await forgot('int-yok-boyle-biri@smartoffice.test');
    const unknownMs = Date.now() - unknownStarted;

    expect(known.status).toBe(200);
    expect(unknown.status).toBe(200);
    expect(unknown.body).toEqual(known.body);
    // Asgari yanıt süresi: iki yol da en az 300 ms sürer.
    expect(knownMs).toBeGreaterThanOrEqual(290);
    expect(unknownMs).toBeGreaterThanOrEqual(290);

    expect(mailSpy).toHaveBeenCalledTimes(1);
    const mail = mailSpy.mock.calls[0][0];
    expect(mail).toMatchObject({ userId: user.id, purpose: 'PASSWORD_RESET', recipientEmail: user.email });
    expect(mail.link).toMatch(/^http:\/\/localhost:5173\/reset-password\?token=/);

    const token = lastMailedToken();
    const rows = await prisma.accountToken.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0].tokenHash).toBe(accountTokenService.hashToken(token));
    expect(rows[0].tokenHash).not.toContain(token);
    const ttl = rows[0].expiresAt - rows[0].createdAt;
    expect(ttl).toBe(30 * 60 * 1000);
  });

  test('Pasif hesaba bağlantı gönderilmemeli; geçersiz e-posta biçimi 400 almalı', async () => {
    const inactive = await createUser({ status: 'INACTIVE' });

    const res = await forgot(inactive.email);
    expect(res.status).toBe(200);
    expect(mailSpy).not.toHaveBeenCalled();
    expect(await prisma.accountToken.count()).toBe(0);

    const bad = await forgot('e-posta-degil');
    expect(bad.status).toBe(400);
    expect(bad.body.code).toBe('VALIDATION_ERROR');
  });

  test('Yeni istek eski bağlantıyı geçersiz kılmalı; saatte en fazla 3 bağlantı üretilmeli', async () => {
    const user = await createUser();
    const opts = { minDurationMs: 0 };

    await accountTokenService.requestPasswordReset({ email: user.email }, opts);
    const first = lastMailedToken();
    await accountTokenService.requestPasswordReset({ email: user.email }, opts);
    const second = lastMailedToken();

    expect((await reset(first)).body.code).toBe('TOKEN_INVALID');

    await accountTokenService.requestPasswordReset({ email: user.email }, opts);
    const third = lastMailedToken();
    // Dördüncü istek sınıra takılır: bağlantı üretilmez, e-posta gitmez, üçüncü bağlantı geçerli kalır.
    await accountTokenService.requestPasswordReset({ email: user.email }, opts);
    expect(mailSpy).toHaveBeenCalledTimes(3);
    expect(await prisma.accountToken.count({ where: { userId: user.id } })).toBe(3);

    expect((await reset(second)).body.code).toBe('TOKEN_INVALID');
    expect((await reset(third)).status).toBe(200);
  });
});

describe('Yeni parola belirleme', () => {
  test('Parola değişmeli, oturumlar kapanmalı, denetim yazılmalı; bağlantı ikinci kez kullanılamamalı', async () => {
    const user = await createUser({ emailVerified: false });
    await prisma.user.update({ where: { id: user.id }, data: { emailVerifiedAt: null } });
    await prisma.session.createMany({
      data: [1, 2].map((i) => ({
        userId: user.id,
        refreshTokenHash: `int-oturum-${user.id}-${i}`,
        expiresAt: new Date(Date.now() + 86400000),
      })),
    });

    await forgot(user.email);
    const token = lastMailedToken();

    const res = await reset(token);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    expect(await prisma.session.count({ where: { userId: user.id, revokedAt: null } })).toBe(0);

    const updated = await prisma.user.findUnique({ where: { id: user.id } });
    expect(updated.emailVerifiedAt).not.toBeNull();

    await expect(
      authService.login({ email: user.email, password: TEST_PASSWORD, ...client })
    ).rejects.toThrow('E-posta veya şifre hatalı.');
    const login = await authService.login({ email: user.email, password: NEW_PASSWORD, ...client });
    expect(login.user.id).toBe(user.id);

    const audit = await prisma.auditLog.findFirst({ where: { action: 'PASSWORD_RESET', entityId: user.id } });
    expect(audit).toMatchObject({ actorId: user.id, entityType: 'USER', metadata: { revokedSessions: 2 } });
    expect(JSON.stringify(audit)).not.toContain(token);

    const again = await reset(token, 'BaskaParola-2026!');
    expect(again.status).toBe(400);
    expect(again.body.code).toBe('TOKEN_INVALID');
  });

  test('Başarılı sıfırlama hesap kilidini açmalı: yeni parolayla hemen giriş yapılabilmeli (F1)', async () => {
    const user = await createUser();
    for (let i = 0; i < authService.MAX_FAILED_ATTEMPTS; i++) {
      await authService.login({ email: user.email, password: 'yanlis-parola', ...client }).catch(() => {});
    }
    await expect(
      authService.login({ email: user.email, password: TEST_PASSWORD, ...client })
    ).rejects.toBeInstanceOf(authService.AccountLockedError);

    await forgot(user.email);
    expect((await reset(lastMailedToken())).status).toBe(200);

    const result = await authService.login({ email: user.email, password: NEW_PASSWORD, ...client });
    expect(result.user.email).toBe(user.email);
  });

  test('Süresi dolmuş, uydurma ya da e-postası değişmiş hesaba ait bağlantı reddedilmeli', async () => {
    const user = await createUser();
    const opts = { minDurationMs: 0 };

    await accountTokenService.requestPasswordReset({ email: user.email }, opts);
    const token = lastMailedToken();
    const later = new Date(Date.now() + 31 * 60 * 1000);
    await expect(
      accountTokenService.resetPassword({ token, password: NEW_PASSWORD }, { now: later })
    ).rejects.toMatchObject({ statusCode: 400, code: 'TOKEN_INVALID' });

    expect((await reset('uydurma-token')).body.code).toBe('TOKEN_INVALID');

    await accountTokenService.requestPasswordReset({ email: user.email }, opts);
    const fresh = lastMailedToken();
    await prisma.user.update({ where: { id: user.id }, data: { email: `int-degisti-${user.id}@smartoffice.test` } });
    expect((await reset(fresh)).body.code).toBe('TOKEN_INVALID');
  });

  test('Aynı bağlantıyla eşzamanlı iki istekten yalnızca biri geçmeli', async () => {
    const user = await createUser();
    await accountTokenService.requestPasswordReset({ email: user.email }, { minDurationMs: 0 });
    const token = lastMailedToken();

    const results = await Promise.allSettled([
      accountTokenService.resetPassword({ token, password: NEW_PASSWORD }),
      accountTokenService.resetPassword({ token, password: 'BaskaParola-2026!' }),
    ]);

    expect(tally(results)).toMatchObject({ fulfilled: 1 });
    expect(await prisma.auditLog.count({ where: { action: 'PASSWORD_RESET', entityId: user.id } })).toBe(1);
  });

  test('Parola kuralı kullanıcı oluşturmadakiyle aynı olmalı', async () => {
    const short = await reset('herhangi', 'kisa');
    expect(short.status).toBe(400);
    expect(short.body.code).toBe('VALIDATION_ERROR');

    const long = await reset('herhangi', 'x'.repeat(129));
    expect(long.status).toBe(400);
  });
});

describe('IP başına istek sınırı', () => {
  test('Sınır aşılınca 429 RATE_LIMITED ve Retry-After dönmeli', async () => {
    // Bu dosyadaki önceki HTTP istekleri de sayılır; sınır 8.
    let last;
    for (let i = 0; i < 8; i++) {
      last = await forgot('int-sinir@smartoffice.test');
      if (last.status === 429) break;
    }

    expect(last.status).toBe(429);
    expect(last.body.code).toBe('RATE_LIMITED');
    expect(Number(last.headers['retry-after'])).toBeGreaterThan(0);
  });
});
