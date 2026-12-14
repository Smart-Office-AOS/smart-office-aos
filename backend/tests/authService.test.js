
jest.mock('../src/config/prisma', () => ({
  user: {
    findUnique: jest.fn(),
  },
  loginAttempt: {
    create: jest.fn(),
    findFirst: jest.fn(),
    findMany: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  },
  auditLog: {
    findFirst: jest.fn(),
  },
  session: {
    create: jest.fn(),
    findUnique: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
  },
  $transaction: jest.fn(),
}));

jest.mock('../src/config/jwt', () => ({
  jwt: {
    sign: jest.fn(() => 'test-access-token'),
  },
  JWT_SECRET: 'test-secret-only-for-unit-tests',
  ACCESS_TOKEN_EXPIRES_IN: '15m',
}));

const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const prisma = require('../src/config/prisma');

const {
  login,
  refreshSession,
  logout,
} = require('../src/services/authService');

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

describe('Authentication Service Tests', () => {
  beforeEach(() => {
    jest.clearAllMocks();

    prisma.loginAttempt.create.mockImplementation(async ({ data }) => ({
      id: 'attempt-1',
      createdAt: new Date(),
      ...data,
    }));
    prisma.loginAttempt.findFirst.mockResolvedValue(null);
    prisma.loginAttempt.findMany.mockResolvedValue([]);
    prisma.loginAttempt.update.mockResolvedValue({});
    prisma.loginAttempt.delete.mockResolvedValue({});
    prisma.auditLog.findFirst.mockResolvedValue(null);
    prisma.session.create.mockResolvedValue({});
    prisma.session.update.mockResolvedValue({});
    prisma.session.updateMany.mockResolvedValue({ count: 1 });
    prisma.$transaction.mockImplementation((callback) => callback(prisma));
  });

  test('Doğru bilgilerle giriş başarılı olmalı', async () => {
    const passwordHash = await bcrypt.hash('Test123!', 10);

    prisma.user.findUnique.mockResolvedValue({
      id: 'user-123',
      email: 'admin@smartoffice.test',
      passwordHash,
      status: 'ACTIVE',
      emailVerifiedAt: new Date('2026-01-01T00:00:00Z'),
      firstName: 'Test',
      lastName: 'Admin',
      roles: [{ role: { name: 'ADMIN' } }],
      department: { name: 'Genel' },
    });

    const result = await login({
      email: 'admin@smartoffice.test',
      password: 'Test123!',
      ipAddress: '127.0.0.1',
      userAgent: 'jest',
    });

    expect(result.accessToken).toBe('test-access-token');
    expect(result.refreshToken).toBeDefined();
    expect(result.user.roles).toEqual(['ADMIN']);

    expect(prisma.session.create).toHaveBeenCalledTimes(1);

    // Deneme önce hatalı olarak kaydedilir, parola doğrulanınca başarılıya çevrilir.
    expect(prisma.loginAttempt.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        success: false,
      }),
    });
    expect(prisma.loginAttempt.update).toHaveBeenCalledWith({
      where: { id: 'attempt-1' },
      data: { success: true },
    });
  });

  test('Yanlış şifreyle giriş reddedilmeli', async () => {
    const passwordHash = await bcrypt.hash('Correct123!', 10);

    prisma.user.findUnique.mockResolvedValue({
      id: 'user-123',
      passwordHash,
      status: 'ACTIVE',
      emailVerifiedAt: new Date('2026-01-01T00:00:00Z'),
    });

    await expect(
      login({
        email: 'admin@smartoffice.test',
        password: 'Wrong123!',
      })
    ).rejects.toThrow('E-posta veya şifre hatalı.');

    expect(prisma.session.create).not.toHaveBeenCalled();

    expect(prisma.loginAttempt.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        success: false,
      }),
    });
  });

  test('Olmayan kullanıcı giriş yapamamalı', async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    await expect(
      login({
        email: 'unknown@smartoffice.test',
        password: 'Test123!',
      })
    ).rejects.toThrow('E-posta veya şifre hatalı.');

    expect(prisma.session.create).not.toHaveBeenCalled();
  });

  test('Pasif kullanıcı giriş yapamamalı', async () => {
    const passwordHash = await bcrypt.hash('Test123!', 10);

    prisma.user.findUnique.mockResolvedValue({
      id: 'user-456',
      passwordHash,
      status: 'INACTIVE',
    });

    await expect(
      login({
        email: 'inactive@smartoffice.test',
        password: 'Test123!',
      })
    ).rejects.toThrow('E-posta veya şifre hatalı.');

    expect(prisma.session.create).not.toHaveBeenCalled();
  });

  test('Refresh token ile yeni access ve refresh token üretilmeli', async () => {
    const oldToken = 'old-refresh-token';

    prisma.session.findUnique.mockResolvedValue({
      id: 'session-123',
      userId: 'user-123',
      refreshTokenHash: hashToken(oldToken),
      userAgent: 'jest',
      ipAddress: '127.0.0.1',
      revokedAt: null,
      expiresAt: new Date(Date.now() + 86400000),
      user: {
        id: 'user-123',
        email: 'admin@smartoffice.test',
        status: 'ACTIVE',
        emailVerifiedAt: new Date('2026-01-01T00:00:00Z'),
        roles: [{ role: { name: 'ADMIN' } }],
      },
    });

    const result = await refreshSession({
      refreshToken: oldToken,
    });

    expect(result.accessToken).toBe('test-access-token');
    expect(result.refreshToken).toBeDefined();
    expect(result.refreshToken).not.toBe(oldToken);

    // Eski oturum iptal edilmeli
    expect(prisma.session.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'session-123',
        revokedAt: null,
        expiresAt: {
          gt: expect.any(Date),
        },
      },
      data: {
        revokedAt: expect.any(Date),
      },
    });

    // Yeni token için yeni oturum açılmalı
    expect(prisma.session.create).toHaveBeenCalledWith({
      data: {
        userId: 'user-123',
        refreshTokenHash: hashToken(result.refreshToken),
        userAgent: 'jest',
        ipAddress: '127.0.0.1',
        expiresAt: expect.any(Date),
      },
    });

    expect(prisma.session.updateMany).toHaveReturnedTimes(1);
  });

  test('Eş zamanlı refresh isteğinde eski token ikinci kez kullanılamamalı', async () => {
    const oldToken = 'old-refresh-token';

    prisma.session.findUnique.mockResolvedValue({
      id: 'session-123',
      refreshTokenHash: hashToken(oldToken),
      revokedAt: null,
      expiresAt: new Date(Date.now() + 86400000),
      user: {
        id: 'user-123',
        email: 'admin@smartoffice.test',
        status: 'ACTIVE',
        emailVerifiedAt: new Date('2026-01-01T00:00:00Z'),
        roles: [{ role: { name: 'ADMIN' } }],
      },
    });

    prisma.session.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      refreshSession({ refreshToken: oldToken })
    ).rejects.toThrow('Geçersiz veya süresi dolmuş oturum.');

    expect(prisma.session.updateMany).toHaveBeenCalledTimes(1);
    expect(prisma.session.create).not.toHaveBeenCalled();
  });

  test('Geçersiz refresh token reddedilmeli', async () => {
    prisma.session.findUnique.mockResolvedValue(null);

    await expect(
      refreshSession({ refreshToken: 'invalid-token' })
    ).rejects.toThrow('Geçersiz veya süresi dolmuş oturum.');

    expect(prisma.session.updateMany).not.toHaveBeenCalled();
  });

  test('İptal edilmiş token tekrar gelirse tüm oturumlar kapanmalı', async () => {
    prisma.session.findUnique.mockResolvedValue({
      id: 'session-123',
      userId: 'user-123',
      revokedAt: new Date(Date.now() - 60 * 1000),
      expiresAt: new Date(Date.now() + 86400000),
      user: {
        status: 'ACTIVE',
        emailVerifiedAt: new Date('2026-01-01T00:00:00Z'),
        roles: [],
      },
    });

    await expect(
      refreshSession({ refreshToken: 'revoked-token' })
    ).rejects.toThrow('Geçersiz veya süresi dolmuş oturum.');

    expect(prisma.session.updateMany).toHaveBeenCalledWith({
      where: {
        userId: 'user-123',
        revokedAt: null,
      },
      data: {
        revokedAt: expect.any(Date),
      },
    });

    expect(prisma.session.create).not.toHaveBeenCalled();
  });

  test('Az önce döndürülmüş token eşzamanlı gelirse yalnızca bu istek reddedilir', async () => {
    prisma.session.findUnique.mockResolvedValue({
      id: 'session-123',
      userId: 'user-123',
      revokedAt: new Date(Date.now() - 2 * 1000),
      expiresAt: new Date(Date.now() + 86400000),
      user: {
        status: 'ACTIVE',
        emailVerifiedAt: new Date('2026-01-01T00:00:00Z'),
        roles: [],
      },
    });

    await expect(
      refreshSession({ refreshToken: 'just-rotated-token' })
    ).rejects.toMatchObject({ code: 'REFRESH_RACE' });

    expect(prisma.session.updateMany).not.toHaveBeenCalled();
    expect(prisma.session.create).not.toHaveBeenCalled();
  });

  test('Süresi dolmuş oturum yenilenememeli', async () => {
    prisma.session.findUnique.mockResolvedValue({
      id: 'session-123',
      userId: 'user-123',
      revokedAt: null,
      expiresAt: new Date(Date.now() - 1000),
      user: {
        status: 'ACTIVE',
        emailVerifiedAt: new Date('2026-01-01T00:00:00Z'),
        roles: [],
      },
    });

    await expect(
      refreshSession({ refreshToken: 'expired-token' })
    ).rejects.toThrow('Geçersiz veya süresi dolmuş oturum.');

    expect(prisma.session.updateMany).not.toHaveBeenCalled();
    expect(prisma.session.create).not.toHaveBeenCalled();
  });

  test('Logout oturumu iptal etmeli', async () => {
    await logout({
      refreshToken: 'logout-token',
    });

    expect(prisma.session.updateMany).toHaveBeenCalledWith({
      where: {
        refreshTokenHash: hashToken('logout-token'),
        revokedAt: null,
      },
      data: {
        revokedAt: expect.any(Date),
      },
    });
  });

  describe('Hesap kilidi (#36, güvenlik taraması F1/F2)', () => {
    const MINUTE = 60 * 1000;
    const EMAIL = 'admin@smartoffice.test';
    const IP = '127.0.0.1';
    const credentials = { email: 'Admin@SmartOffice.test', password: 'Yanlis123!', ipAddress: IP };

    // Bellekte basit bir giriş denemesi tablosu: sorgular gerçek veritabanı gibi süzülür.
    let rows;
    let nextId;

    function seed(count, { latestAgoMs = 0, gapMs = MINUTE, ipAddress = IP, success = false } = {}) {
      for (let index = 0; index < count; index++) {
        rows.push({
          id: `seed-${nextId++}`,
          email: EMAIL,
          ipAddress,
          success,
          createdAt: new Date(Date.now() - latestAgoMs - index * gapMs),
        });
      }
    }

    function matches(row, where) {
      if (row.email !== where.email || row.success !== where.success) return false;
      if ('ipAddress' in where && row.ipAddress !== where.ipAddress) return false;
      const { gt } = where.createdAt || {};
      if (gt && !(row.createdAt > gt)) return false;
      if (where.OR) {
        const [before, tie] = where.OR;
        const earlier = row.createdAt < before.createdAt.lt;
        const sameTimeNotAfter =
          row.createdAt.getTime() === tie.createdAt.getTime() && row.id <= tie.id.lte;
        if (!earlier && !sameTimeNotAfter) return false;
      }
      return true;
    }

    const newestFirst = (a, b) => b.createdAt - a.createdAt;

    beforeEach(() => {
      rows = [];
      nextId = 1;
      prisma.loginAttempt.findMany.mockImplementation(async ({ where, take }) =>
        rows.filter((row) => matches(row, where)).sort(newestFirst).slice(0, take)
      );
      prisma.loginAttempt.findFirst.mockImplementation(async ({ where }) =>
        rows.filter((row) => matches(row, where)).sort(newestFirst)[0] ?? null
      );
      prisma.loginAttempt.create.mockImplementation(async ({ data }) => {
        const row = { id: `attempt-${nextId++}`, createdAt: new Date(), ...data };
        rows.push(row);
        return row;
      });
      prisma.loginAttempt.update.mockImplementation(async ({ where, data }) => {
        Object.assign(rows.find((row) => row.id === where.id), data);
      });
      prisma.loginAttempt.delete.mockImplementation(async ({ where }) => {
        rows = rows.filter((row) => row.id !== where.id);
      });
    });

    async function activeUser(password = 'Dogru123!') {
      return {
        id: 'user-1',
        email: EMAIL,
        passwordHash: await bcrypt.hash(password, 4),
        status: 'ACTIVE',
        emailVerifiedAt: new Date('2026-01-01T00:00:00Z'),
        firstName: 'Test',
        lastName: 'Admin',
        roles: [{ role: { name: 'ADMIN' } }],
        department: null,
      };
    }

    test('Kilitli hesapta parola denenmemeli, deneme kaydedilmemeli ve 429 dönmeli', async () => {
      prisma.user.findUnique.mockResolvedValue(await activeUser());
      seed(5, { latestAgoMs: 2 * MINUTE });

      const error = await login({ ...credentials, password: 'Dogru123!' }).catch((e) => e);

      expect(error).toMatchObject({ name: 'AccountLockedError', statusCode: 429 });
      // Son hatalı deneme 2 dk önce: yaklaşık 13 dk (780 sn) kaldı.
      expect(error.retryAfterSeconds).toBeGreaterThan(770);
      expect(error.retryAfterSeconds).toBeLessThanOrEqual(780);
      expect(error.message).toContain('13 dakika');
      expect(prisma.loginAttempt.create).not.toHaveBeenCalled();
      expect(prisma.session.create).not.toHaveBeenCalled();
    });

    test('5. hatalı deneme hesabı kilitlemeli ve 429 dönmeli', async () => {
      prisma.user.findUnique.mockResolvedValue(await activeUser());
      seed(4, { latestAgoMs: MINUTE });

      const error = await login(credentials).catch((e) => e);

      expect(prisma.loginAttempt.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ email: EMAIL, success: false }),
      });
      expect(error).toMatchObject({ statusCode: 429 });
      expect(error.retryAfterSeconds).toBeGreaterThan(890);
      expect(error.retryAfterSeconds).toBeLessThanOrEqual(900);
    });

    test('4 hatalı denemede kilit olmamalı, genel hata dönmeli', async () => {
      prisma.user.findUnique.mockResolvedValue(await activeUser());
      seed(3);

      await expect(login(credentials)).rejects.toThrow('E-posta veya şifre hatalı.');
    });

    test('15 dakikadan uzun aralığa yayılmış 5 hata kilitlememeli', async () => {
      prisma.user.findUnique.mockResolvedValue(await activeUser('Dogru123!'));
      seed(5, { gapMs: 4 * MINUTE }); // 16 dk'ya yayılmış

      const result = await login({ ...credentials, password: 'Dogru123!' });

      expect(result.accessToken).toBe('test-access-token');
    });

    test('Kilit süresi dolunca doğru parolayla giriş yapılabilmeli', async () => {
      prisma.user.findUnique.mockResolvedValue(await activeUser('Dogru123!'));
      seed(5, { latestAgoMs: 16 * MINUTE });

      const result = await login({ ...credentials, password: 'Dogru123!' });

      expect(result.accessToken).toBe('test-access-token');
      expect(prisma.loginAttempt.update).toHaveBeenCalledWith({
        where: { id: expect.any(String) },
        data: { success: true },
      });
    });

    test('Başarılı giriş sayacı sıfırlamalı: yalnızca son başarılı girişten sonraki hatalar sayılmalı', async () => {
      prisma.user.findUnique.mockResolvedValue(await activeUser());
      seed(4, { latestAgoMs: 6 * MINUTE });
      seed(1, { latestAgoMs: 5 * MINUTE, success: true });

      // Başarılı girişten önceki 4 hata sayılmaz: 5. hata kilit açmaz.
      await expect(login(credentials)).rejects.toThrow('E-posta veya şifre hatalı.');
    });

    test('Parola sıfırlama sayacı sıfırlamalı (F1)', async () => {
      prisma.user.findUnique.mockResolvedValue(await activeUser('Dogru123!'));
      seed(5, { latestAgoMs: 2 * MINUTE });
      prisma.auditLog.findFirst.mockResolvedValue({ createdAt: new Date(Date.now() - MINUTE) });

      const result = await login({ ...credentials, password: 'Dogru123!' });

      expect(result.accessToken).toBe('test-access-token');
      expect(prisma.auditLog.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ action: 'PASSWORD_RESET', entityId: 'user-1' }),
        })
      );
    });

    test('Başka IP adresinden gelen hatalar bu cihazı kilitlememeli (F1)', async () => {
      prisma.user.findUnique.mockResolvedValue(await activeUser('Dogru123!'));
      seed(5, { latestAgoMs: MINUTE, ipAddress: '10.9.9.9' });

      const result = await login({ ...credentials, password: 'Dogru123!' });

      expect(result.accessToken).toBe('test-access-token');
    });

    test('Hesap genelindeki hata sınırı aşılınca her IP için kilit olmalı', async () => {
      const { ACCOUNT_MAX_FAILED_ATTEMPTS } = require('../src/services/authService');
      prisma.user.findUnique.mockResolvedValue(await activeUser('Dogru123!'));
      for (let index = 0; index < ACCOUNT_MAX_FAILED_ATTEMPTS; index++) {
        seed(1, { latestAgoMs: index * 1000, ipAddress: `10.0.${Math.floor(index / 250)}.${index % 250}` });
      }

      await expect(login({ ...credentials, password: 'Dogru123!' })).rejects.toMatchObject({
        statusCode: 429,
      });
    });

    test('Kayıtlı olmayan e-posta da aynı şekilde kilitlenmeli (hesap varlığı sızdırılmaz)', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      rows.push(
        ...Array.from({ length: 4 }, (_, index) => ({
          id: `x-${index}`,
          email: 'yok@smartoffice.test',
          ipAddress: IP,
          success: false,
          createdAt: new Date(Date.now() - MINUTE - index * MINUTE),
        }))
      );

      await expect(
        login({ ...credentials, email: 'yok@smartoffice.test' })
      ).rejects.toMatchObject({ statusCode: 429 });
    });
  });
});
