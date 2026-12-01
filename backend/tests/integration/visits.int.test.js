
const {
  prisma,
  resetTransactionalData,
  createUser,
  tally,
} = require('./helpers');

const qrTokenService = require('../../src/services/qrTokenService');

describe('Ziyaret ve QR, gerçek veritabanı', () => {
  let host;
  let visitor;
  let visit;

  beforeEach(async () => {
    await resetTransactionalData();

    host = await createUser({ roles: ['EMPLOYEE'] });

    visitor = await prisma.visitor.create({
      data: {
        fullName: 'QR Test Visitor',
        email: 'qr-test@example.com',
      },
    });

    visit = await prisma.visit.create({
      data: {
        visitorId: visitor.id,
        hostId: host.id,
        purpose: 'Integration test',
        scheduledStart: new Date(Date.now() - 60_000),
        scheduledEnd: new Date(Date.now() + 60 * 60_000),
      },
    });
  });

  afterAll(async () => {
    await resetTransactionalData();
    await prisma.$disconnect();
  });

  async function generateQr(validFrom, validUntil) {
    return qrTokenService.generateForVisit({
      visitId: visit.id,
      validFrom,
      validUntil,
    });
  }

  test('Aynı QR 10 paralel taramada tam olarak 1 kez kabul edilmeli', async () => {
    const now = new Date();

    const tokens = await generateQr(
      new Date(now.getTime() - 60_000),
      new Date(now.getTime() + 60 * 60_000)
    );

    const results = await Promise.allSettled(
      Array.from({ length: 10 }, () =>
        qrTokenService.verifyAndConsume({
          qr: tokens.checkIn.qr,
          scanType: 'CHECK_IN',
          scannedById: host.id,
          ipAddress: '127.0.0.1',
        })
      )
    );

    const { fulfilled, rejected, reasons } = tally(results);

    expect(fulfilled).toBe(1);
    expect(rejected).toBe(9);

    for (const reason of reasons) {
      expect(reason.code).toBe('QR_USED');
      expect(reason.statusCode).toBe(409);
    }

    const token = await prisma.qrToken.findUnique({
      where: { id: tokens.checkIn.id },
    });

    expect(token.status).toBe('USED');
    expect(token.usedAt).toBeInstanceOf(Date);

    const logs = await prisma.qrScanLog.findMany({
      where: { qrTokenId: tokens.checkIn.id },
    });

    expect(logs).toHaveLength(10);
    expect(logs.filter((log) => log.result === 'SUCCESS')).toHaveLength(1);
    expect(logs.filter((log) => log.result === 'REJECTED_USED')).toHaveLength(9);
  });

  test('Süresi dolmuş QR QR_EXPIRED vermeli ve loglanmalı', async () => {
    const now = Date.now();

    const tokens = await generateQr(
      new Date(now - 120_000),
      new Date(now - 60_000)
    );

    await expect(
      qrTokenService.verifyAndConsume({
        qr: tokens.checkIn.qr,
        scanType: 'CHECK_IN',
        scannedById: host.id,
      })
    ).rejects.toMatchObject({
      code: 'QR_EXPIRED',
      statusCode: 422,
    });

    const token = await prisma.qrToken.findUnique({
      where: { id: tokens.checkIn.id },
    });

    expect(token.status).toBe('ACTIVE');

    const log = await prisma.qrScanLog.findFirst({
      where: { qrTokenId: tokens.checkIn.id },
    });

    expect(log.result).toBe('REJECTED_EXPIRED');
  });

  test('Henüz geçerli olmayan QR QR_NOT_YET_VALID vermeli', async () => {
    const now = Date.now();

    const tokens = await generateQr(
      new Date(now + 60_000),
      new Date(now + 120_000)
    );

    await expect(
      qrTokenService.verifyAndConsume({
        qr: tokens.checkIn.qr,
        scanType: 'CHECK_IN',
        scannedById: host.id,
      })
    ).rejects.toMatchObject({
      code: 'QR_NOT_YET_VALID',
      statusCode: 422,
    });

    const log = await prisma.qrScanLog.findFirst({
      where: { qrTokenId: tokens.checkIn.id },
    });

    expect(log.result).toBe('REJECTED_NOT_YET_VALID');
  });

  test('İptal edilmiş QR QR_REVOKED vermeli', async () => {
    const now = Date.now();

    const tokens = await generateQr(
      new Date(now - 60_000),
      new Date(now + 60 * 60_000)
    );

    const revoked = await qrTokenService.revokeForVisit(visit.id);

    expect(revoked.count).toBe(2);

    await expect(
      qrTokenService.verifyAndConsume({
        qr: tokens.checkIn.qr,
        scanType: 'CHECK_IN',
        scannedById: host.id,
      })
    ).rejects.toMatchObject({
      code: 'QR_REVOKED',
      statusCode: 422,
    });

    const log = await prisma.qrScanLog.findFirst({
      where: { qrTokenId: tokens.checkIn.id },
    });

    expect(log.result).toBe('REJECTED_REVOKED');
  });

  test('Değiştirilmiş QR QR_INVALID vermeli ve loglanmalı', async () => {
    const now = Date.now();

    const tokens = await generateQr(
      new Date(now - 60_000),
      new Date(now + 60 * 60_000)
    );

    const parts = tokens.checkIn.qr.split('.');
    const secret = parts[2];

    const modifiedSecret =
      secret.slice(0, -1) + (secret.endsWith('A') ? 'B' : 'A');

    const modifiedQr = `${parts[0]}.${parts[1]}.${modifiedSecret}`;

    await expect(
      qrTokenService.verifyAndConsume({
        qr: modifiedQr,
        scanType: 'CHECK_IN',
        scannedById: host.id,
      })
    ).rejects.toMatchObject({
      code: 'QR_INVALID',
      statusCode: 422,
    });

    const log = await prisma.qrScanLog.findFirst({
      where: { qrTokenId: tokens.checkIn.id },
    });

    expect(log.result).toBe('REJECTED_INVALID');
    expect(log.reason).toBe('QR_INVALID');
  });

  test('QR sırrı veritabanında açık metin olarak saklanmamalı', async () => {
    const now = Date.now();

    const tokens = await generateQr(
      new Date(now - 60_000),
      new Date(now + 60 * 60_000)
    );

    const secret = tokens.checkIn.qr.split('.')[2];

    const token = await prisma.qrToken.findUnique({
      where: { id: tokens.checkIn.id },
    });

    expect(token.tokenHash).not.toBe(secret);
    expect(token.tokenHash).toHaveLength(64);
    expect(JSON.stringify(token)).not.toContain(secret);

    const logs = await prisma.qrScanLog.findMany({
      where: { qrTokenId: tokens.checkIn.id },
    });

    expect(JSON.stringify(logs)).not.toContain(secret);
  });
});
