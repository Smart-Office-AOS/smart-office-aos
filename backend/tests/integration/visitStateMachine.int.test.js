
const {
  prisma,
  resetTransactionalData,
  createUser,
} = require('./helpers');

const qrTokenService = require('../../src/services/qrTokenService');
const visitService = require('../../src/services/visitService');

describe('Visit State Machine - PostgreSQL Integration', () => {
  let host;
  let visitor;
  let visit;

  beforeEach(async () => {
    await resetTransactionalData();

    host = await createUser({ roles: ['EMPLOYEE'] });

    visitor = await prisma.visitor.create({
      data: {
        fullName: 'State Machine Visitor',
        email: 'state-machine@example.com',
      },
    });

    visit = await prisma.visit.create({
      data: {
        visitorId: visitor.id,
        hostId: host.id,
        purpose: 'State machine integration test',
        scheduledStart: new Date(Date.now() - 60_000),
        scheduledEnd: new Date(Date.now() + 60 * 60_000),
      },
    });
  });

  afterAll(async () => {
    await resetTransactionalData();
    await prisma.$disconnect();
  });

  async function generateQr() {
    const now = Date.now();

    return qrTokenService.generateForVisit({
      visitId: visit.id,
      validFrom: new Date(now - 60_000),
      validUntil: new Date(now + 60 * 60_000),
    });
  }

  test('PLANNED ziyaret QR ile CHECKED_IN olmalı', async () => {
    const tokens = await generateQr();

    const result = await visitService.checkIn({
      qr: tokens.checkIn.qr,
      scannedById: host.id,
      ipAddress: '127.0.0.1',
    });

    expect(result.status).toBe('CHECKED_IN');
    expect(result.checkedInAt).toBeInstanceOf(Date);

    const token = await prisma.qrToken.findUnique({
      where: { id: tokens.checkIn.id },
    });

    expect(token.status).toBe('USED');

    const logs = await prisma.qrScanLog.findMany({
      where: { qrTokenId: tokens.checkIn.id },
    });

    expect(logs).toHaveLength(1);
    expect(logs[0].result).toBe('SUCCESS');
  });

  test('CHECKED_IN ziyaret QR ile CHECKED_OUT olmalı', async () => {
    const tokens = await generateQr();

    await visitService.checkIn({
      qr: tokens.checkIn.qr,
      scannedById: host.id,
    });

    const result = await visitService.checkOut({
      qr: tokens.checkOut.qr,
      scannedById: host.id,
    });

    expect(result.status).toBe('CHECKED_OUT');
    expect(result.checkedInAt).toBeInstanceOf(Date);
    expect(result.checkedOutAt).toBeInstanceOf(Date);

    const token = await prisma.qrToken.findUnique({
      where: { id: tokens.checkOut.id },
    });

    expect(token.status).toBe('USED');
  });

  test('PLANNED ziyarette CHECK_OUT reddedilmeli ve QR tüketilmemeli', async () => {
    const tokens = await generateQr();

    await expect(
      visitService.checkOut({
        qr: tokens.checkOut.qr,
        scannedById: host.id,
      })
    ).rejects.toMatchObject({
      code: 'INVALID_STATE',
      statusCode: 409,
    });

    const currentVisit = await prisma.visit.findUnique({
      where: { id: visit.id },
    });

    expect(currentVisit.status).toBe('PLANNED');
    expect(currentVisit.checkedOutAt).toBeNull();

    const token = await prisma.qrToken.findUnique({
      where: { id: tokens.checkOut.id },
    });

    expect(token.status).toBe('ACTIVE');

    const logs = await prisma.qrScanLog.findMany({
      where: { qrTokenId: tokens.checkOut.id },
    });

    expect(logs).toHaveLength(1);
    expect(logs[0].result).toBe('REJECTED_INVALID_STATE');
  });

  test('İkinci giriş denemesinde geçersiz durum dönmeli ve yeni QR tüketilmemeli', async () => {
    const firstTokens = await generateQr();

    await visitService.checkIn({
      qr: firstTokens.checkIn.qr,
      scannedById: host.id,
    });

    const secondTokens = await generateQr();

    await expect(
      visitService.checkIn({
        qr: secondTokens.checkIn.qr,
        scannedById: host.id,
      })
    ).rejects.toMatchObject({
      code: 'INVALID_STATE',
      statusCode: 409,
    });

    const token = await prisma.qrToken.findUnique({
      where: { id: secondTokens.checkIn.id },
    });

    expect(token.status).toBe('ACTIVE');

    const currentVisit = await prisma.visit.findUnique({
      where: { id: visit.id },
    });

    expect(currentVisit.status).toBe('CHECKED_IN');
  });

  test('PLANNED ziyaret iptal edilmeli ve aktif QR tokenları REVOKED olmalı', async () => {
    const tokens = await generateQr();

    const result = await visitService.cancelVisit(visit.id);

    expect(result.status).toBe('CANCELLED');

    const currentVisit = await prisma.visit.findUnique({
      where: { id: visit.id },
    });

    expect(currentVisit.status).toBe('CANCELLED');

    const qrTokens = await prisma.qrToken.findMany({
      where: { visitId: visit.id },
    });

    expect(qrTokens).toHaveLength(2);
    expect(qrTokens.every((token) => token.status === 'REVOKED')).toBe(true);
  });

  test('İptal edilmiş ziyaret tekrar girişe izin vermemeli', async () => {
    const tokens = await generateQr();

    await visitService.cancelVisit(visit.id);

    await expect(
      visitService.checkIn({
        qr: tokens.checkIn.qr,
        scannedById: host.id,
      })
    ).rejects.toMatchObject({
      code: 'QR_REVOKED',
      statusCode: 422,
    });

    const currentVisit = await prisma.visit.findUnique({
      where: { id: visit.id },
    });

    expect(currentVisit.status).toBe('CANCELLED');
  });
});
