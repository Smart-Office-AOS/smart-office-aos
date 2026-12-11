
jest.mock('../src/config/prisma', () => ({
  user: {
    findUnique: jest.fn(),
  },
  loginAttempt: {
    create: jest.fn(),
    findFirst: jest.fn(),
    findMany: jest.fn(),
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

    prisma.loginAttempt.create.mockResolvedValue({});
    prisma.loginAttempt.findFirst.mockResolvedValue(null);
    prisma.loginAttempt.findMany.mockResolvedValue([]);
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

    expect(prisma.loginAttempt.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        success: true,
      }),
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

  describe('Hesap kilidi (#36)', () => {
    const MINUTE = 60 * 1000;
    const credentials = { email: 'Admin@SmartOffice.test', password: 'Yanlis123!', ipAddress: '127.0.0.1' };

    // Son hatalı deneme `latestAgoMs` önce, diğerleri birer dakika aralıkla daha eski.
    function failures(count, latestAgoMs = 0, gapMs = MINUTE) {
      return Array.from({ length: count }, (_, index) => ({
        createdAt: new Date(Date.now() - latestAgoMs - index * gapMs),
      }));
    }

    async function activeUser(password = 'Dogru123!') {
      return {
        id: 'user-1',
        email: 'admin@smartoffice.test',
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
      prisma.loginAttempt.findMany.mockResolvedValue(failures(5, 2 * MINUTE));

      const error = await login({ ...credentials, password: 'Dogru123!' }).catch((e) => e);

      expect(error).toMatchObject({ name: 'AccountLockedError', statusCode: 429 });
      // Son hatalı deneme 2 dk önce: yaklaşık 13 dk (780 sn) kaldı.
      expect(error.retryAfterSeconds).toBeGreaterThan(770);
      expect(error.retryAfterSeconds).toBeLessThanOrEqual(780);
      expect(error.message).toContain('13 dakika');
      expect(prisma.user.findUnique).not.toHaveBeenCalled();
      expect(prisma.loginAttempt.create).not.toHaveBeenCalled();
      expect(prisma.session.create).not.toHaveBeenCalled();
    });

    test('5. hatalı deneme hesabı kilitlemeli ve 429 dönmeli', async () => {
      prisma.user.findUnique.mockResolvedValue(await activeUser());
      prisma.loginAttempt.findMany
        .mockResolvedValueOnce(failures(4, MINUTE)) // denemeden önce: 4 hata
        .mockResolvedValueOnce(failures(5, 0)); // denemeden sonra: 5 hata

      const error = await login(credentials).catch((e) => e);

      expect(prisma.loginAttempt.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ email: 'admin@smartoffice.test', success: false }),
      });
      expect(error).toMatchObject({ statusCode: 429 });
      expect(error.retryAfterSeconds).toBeGreaterThan(890);
      expect(error.retryAfterSeconds).toBeLessThanOrEqual(900);
    });

    test('4 hatalı denemede kilit olmamalı, genel hata dönmeli', async () => {
      prisma.user.findUnique.mockResolvedValue(await activeUser());
      prisma.loginAttempt.findMany.mockResolvedValue(failures(4, 0));

      await expect(login(credentials)).rejects.toThrow('E-posta veya şifre hatalı.');
    });

    test('15 dakikadan uzun aralığa yayılmış 5 hata kilitlememeli', async () => {
      prisma.user.findUnique.mockResolvedValue(await activeUser('Dogru123!'));
      prisma.loginAttempt.findMany.mockResolvedValue(failures(5, 0, 4 * MINUTE)); // 16 dk'ya yayılmış

      const result = await login({ ...credentials, password: 'Dogru123!' });

      expect(result.accessToken).toBe('test-access-token');
    });

    test('Kilit süresi dolunca doğru parolayla giriş yapılabilmeli', async () => {
      prisma.user.findUnique.mockResolvedValue(await activeUser('Dogru123!'));
      prisma.loginAttempt.findMany.mockResolvedValue(failures(5, 16 * MINUTE));

      const result = await login({ ...credentials, password: 'Dogru123!' });

      expect(result.accessToken).toBe('test-access-token');
      expect(prisma.loginAttempt.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ success: true }),
      });
    });

    test('Başarılı giriş sayacı sıfırlamalı: yalnızca son başarılı girişten sonraki hatalar sayılmalı', async () => {
      const lastSuccessAt = new Date(Date.now() - 5 * MINUTE);
      prisma.loginAttempt.findFirst.mockResolvedValue({ createdAt: lastSuccessAt });
      prisma.user.findUnique.mockResolvedValue(await activeUser());

      await expect(login(credentials)).rejects.toThrow('E-posta veya şifre hatalı.');

      expect(prisma.loginAttempt.findMany).toHaveBeenCalledWith({
        where: { email: 'admin@smartoffice.test', success: false, createdAt: { gt: lastSuccessAt } },
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: { createdAt: true },
      });
    });

    test('Kayıtlı olmayan e-posta da aynı şekilde kilitlenmeli (hesap varlığı sızdırılmaz)', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.loginAttempt.findMany
        .mockResolvedValueOnce(failures(4, MINUTE))
        .mockResolvedValueOnce(failures(5, 0));

      await expect(
        login({ ...credentials, email: 'yok@smartoffice.test' })
      ).rejects.toMatchObject({ statusCode: 429 });
    });
  });
});
