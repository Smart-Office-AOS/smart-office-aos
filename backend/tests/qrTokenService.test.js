
jest.mock('../src/config/prisma', () => ({
  qrToken: {
    create: jest.fn(),
    findUnique: jest.fn(),
    updateMany: jest.fn(),
  },
  qrScanLog: {
    create: jest.fn(),
  },
}));

const crypto = require('crypto');
const prisma = require('../src/config/prisma');

const {
  generateForVisit,
  validityWindows,
  verifyAndConsume,
  revokeForVisit,
} = require('../src/services/qrTokenService');

describe('QR Token Service', () => {
  const visitId = 'visit-123';
  const validFrom = new Date(Date.now() - 60000);
  const validUntil = new Date(Date.now() + 60000);

  beforeEach(() => {
    jest.resetAllMocks();
    prisma.qrScanLog.create.mockResolvedValue({});
  });

  test('CHECK_IN ve CHECK_OUT QR token üretmeli', async () => {
    prisma.qrToken.create
      .mockImplementationOnce(({ data }) => Promise.resolve({
        id: 'token-in',
        type: data.type,
        validFrom: data.validFrom,
        validUntil: data.validUntil,
      }))
      .mockImplementationOnce(({ data }) => Promise.resolve({
        id: 'token-out',
        type: data.type,
        validFrom: data.validFrom,
        validUntil: data.validUntil,
      }));

    const result = await generateForVisit({
      visitId,
      validFrom,
      validUntil,
    });

    expect(result.checkIn.type).toBe('CHECK_IN');
    expect(result.checkOut.type).toBe('CHECK_OUT');
    expect(result.checkIn.qr).toMatch(/^aos1\.token-in\./);
    expect(result.checkOut.qr).toMatch(/^aos1\.token-out\./);
    expect(prisma.qrToken.create).toHaveBeenCalledTimes(2);

    for (const call of prisma.qrToken.create.mock.calls) {
      expect(call[0].data.tokenHash).toMatch(/^[a-f0-9]{64}$/);
    }
  });

  test('Geçersiz tarih aralığını reddetmeli', async () => {
    await expect(
      generateForVisit({
        visitId,
        validFrom: validUntil,
        validUntil: validFrom,
      }),
    ).rejects.toMatchObject({
      code: 'QR_INVALID',
      statusCode: 422,
    });

    expect(prisma.qrToken.create).not.toHaveBeenCalled();
  });

  test('Geçerli QR kodunu tek kullanımlık tüketmeli', async () => {
    const secret = crypto.randomBytes(32).toString('base64url');
    const tokenId = 'token-valid';
    const tokenHash = crypto.createHash('sha256')
      .update(secret)
      .digest('hex');

    prisma.qrToken.findUnique.mockResolvedValue({
      id: tokenId,
      visitId,
      type: 'CHECK_IN',
      tokenHash,
      validFrom,
      validUntil,
      status: 'ACTIVE',
      usedAt: null,
    });

    prisma.qrToken.updateMany.mockResolvedValue({ count: 1 });

    const result = await verifyAndConsume({
      qr: `aos1.${tokenId}.${secret}`,
      scanType: 'CHECK_IN',
      scannedById: 'user-1',
      ipAddress: '127.0.0.1',
    });

    expect(result.success).toBe(true);
    expect(result.visitId).toBe(visitId);
    expect(prisma.qrToken.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: tokenId,
          status: 'ACTIVE',
          usedAt: null,
        }),
      }),
    );

    expect(prisma.qrScanLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        result: 'SUCCESS',
        scanType: 'CHECK_IN',
      }),
    });
  });

  test('Değiştirilmiş QR kodunu reddetmeli ve loglamalı', async () => {
    const secret = crypto.randomBytes(32).toString('base64url');

    prisma.qrToken.findUnique.mockResolvedValue({
      id: 'token-invalid',
      visitId,
      type: 'CHECK_IN',
      tokenHash: 'a'.repeat(64),
      validFrom,
      validUntil,
      status: 'ACTIVE',
      usedAt: null,
    });

    await expect(
      verifyAndConsume({
        qr: `aos1.token-invalid.${secret}`,
        scanType: 'CHECK_IN',
      }),
    ).rejects.toMatchObject({
      code: 'QR_INVALID',
      statusCode: 422,
    });

    expect(prisma.qrToken.updateMany).not.toHaveBeenCalled();
    expect(prisma.qrScanLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        result: 'REJECTED_INVALID',
        reason: 'QR_INVALID',
      }),
    });
  });

  test('Daha önce kullanılmış QR kodunu reddetmeli', async () => {
    const secret = crypto.randomBytes(32).toString('base64url');
    const tokenHash = crypto.createHash('sha256')
      .update(secret)
      .digest('hex');

    prisma.qrToken.findUnique.mockResolvedValue({
      id: 'token-used',
      visitId,
      type: 'CHECK_IN',
      tokenHash,
      validFrom,
      validUntil,
      status: 'USED',
      usedAt: new Date(),
    });

    await expect(
      verifyAndConsume({
        qr: `aos1.token-used.${secret}`,
        scanType: 'CHECK_IN',
      }),
    ).rejects.toMatchObject({
      code: 'QR_USED',
      statusCode: 409,
    });

    expect(prisma.qrToken.updateMany).not.toHaveBeenCalled();
  });

  test('İptal edilmiş QR kodunu reddetmeli', async () => {
    const secret = crypto.randomBytes(32).toString('base64url');
    const tokenHash = crypto.createHash('sha256')
      .update(secret)
      .digest('hex');

    prisma.qrToken.findUnique.mockResolvedValue({
      id: 'token-revoked',
      visitId,
      type: 'CHECK_IN',
      tokenHash,
      validFrom,
      validUntil,
      status: 'REVOKED',
      usedAt: null,
    });

    await expect(
      verifyAndConsume({
        qr: `aos1.token-revoked.${secret}`,
        scanType: 'CHECK_IN',
      }),
    ).rejects.toMatchObject({
      code: 'QR_REVOKED',
      statusCode: 422,
    });
  });

  test('Ziyaretin aktif QR tokenlarını iptal etmeli', async () => {
    prisma.qrToken.updateMany.mockResolvedValue({ count: 2 });

    const result = await revokeForVisit(visitId);

    expect(result.count).toBe(2);
    expect(prisma.qrToken.updateMany).toHaveBeenCalledWith({
      where: {
        visitId,
        status: 'ACTIVE',
      },
      data: expect.objectContaining({
        status: 'REVOKED',
        revokedAt: expect.any(Date),
      }),
    });
  });

  test('Süresi dolmuş QR kodunu reddetmeli', async () => {
    const secret = crypto.randomBytes(32).toString('base64url');
    const tokenId = 'token-expired';
    const tokenHash = crypto.createHash('sha256')
      .update(secret)
      .digest('hex');

    prisma.qrToken.findUnique.mockResolvedValue({
      id: tokenId,
      visitId,
      type: 'CHECK_IN',
      tokenHash,
      validFrom: new Date(Date.now() - 120000),
      validUntil: new Date(Date.now() - 60000),
      status: 'ACTIVE',
      usedAt: null,
    });

    await expect(
      verifyAndConsume({
        qr: `aos1.${tokenId}.${secret}`,
        scanType: 'CHECK_IN',
      }),
    ).rejects.toMatchObject({
      code: 'QR_EXPIRED',
      statusCode: 422,
    });

    expect(prisma.qrToken.updateMany).not.toHaveBeenCalled();
  });

  test('Henüz geçerli olmayan QR kodunu reddetmeli', async () => {
    const secret = crypto.randomBytes(32).toString('base64url');
    const tokenId = 'token-future';
    const tokenHash = crypto.createHash('sha256')
      .update(secret)
      .digest('hex');

    prisma.qrToken.findUnique.mockResolvedValue({
      id: tokenId,
      visitId,
      type: 'CHECK_IN',
      tokenHash,
      validFrom: new Date(Date.now() + 60000),
      validUntil: new Date(Date.now() + 120000),
      status: 'ACTIVE',
      usedAt: null,
    });

    await expect(
      verifyAndConsume({
        qr: `aos1.${tokenId}.${secret}`,
        scanType: 'CHECK_IN',
      }),
    ).rejects.toMatchObject({
      code: 'QR_NOT_YET_VALID',
      statusCode: 422,
    });
    expect(prisma.qrToken.updateMany).not.toHaveBeenCalled();
  });

  describe('K2 geçerlilik pencereleri', () => {
    const start = new Date('2026-12-10T07:00:00.000Z');
    const end = new Date('2026-12-10T09:00:00.000Z');

    test('Giriş başlangıç-30 dk … bitiş+30 dk, çıkış başlangıç-30 dk … bitiş+4 sa (#85)', () => {
      const windows = validityWindows(start, end);

      expect(windows.CHECK_IN.validFrom.toISOString()).toBe('2026-12-10T06:30:00.000Z');
      expect(windows.CHECK_IN.validUntil.toISOString()).toBe('2026-12-10T09:30:00.000Z');
      expect(windows.CHECK_OUT.validFrom.toISOString()).toBe('2026-12-10T06:30:00.000Z');
      expect(windows.CHECK_OUT.validUntil.toISOString()).toBe('2026-12-10T13:00:00.000Z');
    });

    test('Ziyaret saatleri verilince tokenlar K2 pencereleriyle oluşturulmalı', async () => {
      prisma.qrToken.create.mockImplementation(({ data }) =>
        Promise.resolve({ id: `token-${data.type}`, ...data })
      );

      const result = await generateForVisit({ visitId, scheduledStart: start, scheduledEnd: end });

      expect(result.checkIn.validFrom.toISOString()).toBe('2026-12-10T06:30:00.000Z');
      expect(result.checkOut.validUntil.toISOString()).toBe('2026-12-10T13:00:00.000Z');
    });

    test('Bitişi başlangıçtan önce olan ziyaret reddedilmeli', async () => {
      await expect(
        generateForVisit({ visitId, scheduledStart: end, scheduledEnd: start })
      ).rejects.toMatchObject({ code: 'QR_INVALID' });
      expect(prisma.qrToken.create).not.toHaveBeenCalled();
    });
  });
});
