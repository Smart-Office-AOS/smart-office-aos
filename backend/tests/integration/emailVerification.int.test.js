// Hafta 7 — E-posta doğrulama (K22, #142)
const crypto = require('crypto');
const request = require('supertest');
const app = require('../../src/app');
const mailService = require('../../src/services/mailService');
const accountTokenService = require('../../src/services/accountTokenService');
const { prisma, resetTransactionalData, createUser, authHeaders } = require('./helpers');

const PASSWORD = 'IlkParola-2026!';
let admin;
let mailSpy;

function lastMail() {
  return mailSpy.mock.calls.at(-1)[0];
}

function tokenOf(mail) {
  return new URL(mail.link).searchParams.get('token');
}

function login(email, password = PASSWORD) {
  return request(app).post('/api/auth/login').send({ email, password });
}

function verify(token) {
  return request(app).post('/api/auth/verify-email').send({ token });
}

async function createViaApi(suffix = crypto.randomUUID()) {
  const res = await request(app)
    .post('/api/users')
    .set(authHeaders(admin))
    .send({
      email: `int-dogrulama-${suffix}@smartoffice.test`,
      password: PASSWORD,
      firstName: 'Doğrulama',
      lastName: 'Deneme',
      roles: ['EMPLOYEE'],
    });
  expect(res.status).toBe(201);
  return res.body.data;
}

beforeAll(async () => {
  await resetTransactionalData();
  admin = await createUser({ roles: ['ADMIN'] });
});

beforeEach(() => {
  mailSpy = jest.spyOn(mailService, 'queueAccountEmail').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

afterAll(async () => {
  await resetTransactionalData();
  await prisma.$disconnect();
});

test('Yeni hesap doğrulanmadan giriş yapamamalı; bağlantı açılınca giriş yapabilmeli', async () => {
  const user = await createViaApi();
  expect(user.emailVerifiedAt).toBeNull();

  expect(mailSpy).toHaveBeenCalledTimes(1);
  const mail = lastMail();
  expect(mail).toMatchObject({ userId: user.id, purpose: 'EMAIL_VERIFICATION', recipientEmail: user.email });
  expect(mail.link).toMatch(/^http:\/\/localhost:5173\/verify-email\?token=/);

  const token = tokenOf(mail);
  const stored = await prisma.accountToken.findFirst({ where: { userId: user.id } });
  expect(stored.tokenHash).toBe(accountTokenService.hashToken(token));
  expect(stored.expiresAt - stored.createdAt).toBe(24 * 60 * 60 * 1000);

  const blocked = await login(user.email);
  expect(blocked.status).toBe(403);
  expect(blocked.body.code).toBe('EMAIL_NOT_VERIFIED');
  // Doğrulanmamış girişte deneme hatalı sayılmaz (kilide eklenmez).
  expect(await prisma.loginAttempt.count({ where: { email: user.email, success: false } })).toBe(0);

  // Yanlış parolada doğrulama durumu ele verilmez.
  const wrong = await login(user.email, 'yanlis-parola');
  expect(wrong.status).toBe(401);
  expect(wrong.body.code).toBeUndefined();

  const res = await verify(token);
  expect(res.status).toBe(200);
  expect((await login(user.email)).status).toBe(200);

  const again = await verify(token);
  expect(again.status).toBe(400);
  expect(again.body.code).toBe('TOKEN_INVALID');

  const actions = await prisma.auditLog.findMany({ where: { entityId: user.id }, orderBy: { createdAt: 'asc' } });
  expect(actions.map((log) => log.action)).toEqual(['USER_CREATED', 'VERIFICATION_SENT', 'EMAIL_VERIFIED']);
  expect(actions[1]).toMatchObject({ actorId: admin.id, metadata: { reason: 'USER_CREATED' } });
  expect(actions[2].actorId).toBe(user.id);
  expect(JSON.stringify(actions)).not.toContain(token);
});

test('ADMIN bağlantıyı yeniden gönderebilmeli; eski bağlantı geçersiz olmalı', async () => {
  const user = await createViaApi();
  const oldToken = tokenOf(lastMail());

  const res = await request(app).post(`/api/users/${user.id}/resend-verification`).set(authHeaders(admin));
  expect(res.status).toBe(200);
  expect(mailSpy).toHaveBeenCalledTimes(2);
  const newToken = tokenOf(lastMail());

  expect((await verify(oldToken)).body.code).toBe('TOKEN_INVALID');
  expect((await verify(newToken)).status).toBe(200);

  const verified = await request(app).post(`/api/users/${user.id}/resend-verification`).set(authHeaders(admin));
  expect(verified.status).toBe(409);
  expect(verified.body.code).toBe('EMAIL_ALREADY_VERIFIED');

  const missing = await request(app)
    .post(`/api/users/${crypto.randomUUID()}/resend-verification`)
    .set(authHeaders(admin));
  expect(missing.status).toBe(404);

  const employee = await createUser();
  const forbidden = await request(app).post(`/api/users/${user.id}/resend-verification`).set(authHeaders(employee));
  expect(forbidden.status).toBe(403);

  const audit = await prisma.auditLog.findFirst({
    where: { entityId: user.id, action: 'VERIFICATION_SENT', metadata: { path: ['reason'], equals: 'RESENT' } },
  });
  expect(audit).not.toBeNull();
});

test('E-posta değişince doğrulama sıfırlanmalı ve yeni adrese bağlantı gitmeli', async () => {
  const user = await createUser();
  const newEmail = `int-yeni-adres-${user.id}@smartoffice.test`;

  const nameOnly = await request(app).patch(`/api/users/${user.id}`).set(authHeaders(admin)).send({ firstName: 'Yeni' });
  expect(nameOnly.body.data.emailVerifiedAt).not.toBeNull();
  expect(mailSpy).not.toHaveBeenCalled();

  const sameEmail = await request(app).patch(`/api/users/${user.id}`).set(authHeaders(admin)).send({ email: user.email });
  expect(sameEmail.body.data.emailVerifiedAt).not.toBeNull();
  expect(mailSpy).not.toHaveBeenCalled();

  const changed = await request(app).patch(`/api/users/${user.id}`).set(authHeaders(admin)).send({ email: newEmail });
  expect(changed.status).toBe(200);
  expect(changed.body.data.emailVerifiedAt).toBeNull();
  expect(lastMail()).toMatchObject({ recipientEmail: newEmail, purpose: 'EMAIL_VERIFICATION' });

  const audit = await prisma.auditLog.findFirst({ where: { entityId: user.id, action: 'USER_UPDATED' }, orderBy: { createdAt: 'desc' } });
  expect(audit.metadata).toEqual({ fields: ['email'] });

  expect((await verify(tokenOf(lastMail()))).status).toBe(200);
});

test('Süresi dolmuş ya da uydurma bağlantı reddedilmeli; pasif hesaba yeniden gönderilmemeli', async () => {
  const user = await createViaApi();
  const token = tokenOf(lastMail());

  await expect(
    accountTokenService.verifyEmail({ token }, { now: new Date(Date.now() + 25 * 60 * 60 * 1000) })
  ).rejects.toMatchObject({ statusCode: 400, code: 'TOKEN_INVALID' });

  expect((await verify('uydurma')).body.code).toBe('TOKEN_INVALID');
  expect((await request(app).post('/api/auth/verify-email').send({})).status).toBe(400);

  await prisma.user.update({ where: { id: user.id }, data: { status: 'INACTIVE' } });
  const res = await request(app).post(`/api/users/${user.id}/resend-verification`).set(authHeaders(admin));
  expect(res.status).toBe(409);
  expect(res.body.code).toBe('USER_INACTIVE');
});

// H8-6 (#157): aynı bağlantının eşzamanlı kullanımı. Belirteç koşullu güncellemeyle tek kez tüketilir.
test('Aynı doğrulama bağlantısı eşzamanlı 5 kez açılırsa yalnızca biri başarılı olmalı, tek audit kaydı kalmalı', async () => {
  const user = await createViaApi();
  const token = tokenOf(lastMail());

  const results = await Promise.all(Array.from({ length: 5 }, () => verify(token)));
  const statuses = results.map((res) => res.status).sort();

  expect(statuses).toEqual([200, 400, 400, 400, 400]);
  expect(results.filter((res) => res.status === 400).every((res) => res.body.code === 'TOKEN_INVALID')).toBe(true);
  expect(await prisma.auditLog.count({ where: { entityId: user.id, action: 'EMAIL_VERIFIED' } })).toBe(1);
  const stored = await prisma.accountToken.findFirst({ where: { userId: user.id, purpose: 'EMAIL_VERIFICATION' } });
  expect(stored.usedAt).not.toBeNull();
});
