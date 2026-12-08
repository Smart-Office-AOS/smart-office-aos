const { prisma, resetTransactionalData, createUser } = require('./helpers');
const visitService = require('../../src/services/visitService');
const mailService = require('../../src/services/mailService');

// K2: davetle üretilen QR'lar ziyaret saatlerinden türetilen pencerelerle geçerli olur.

const MINUTE = 60 * 1000;

describe('QR geçerlilik pencereleri (K2), gerçek veritabanı', () => {
  let host;
  let receptionist;

  beforeAll(() => {
    jest.spyOn(mailService, 'queueInvitationDelivery').mockImplementation(() => {});
  });

  beforeEach(async () => {
    await resetTransactionalData();
    [host, receptionist] = await Promise.all([
      createUser({ roles: ['EMPLOYEE'] }),
      createUser({ roles: ['RECEPTION'] }),
    ]);
  });

  afterAll(async () => {
    jest.restoreAllMocks();
    await resetTransactionalData();
    await prisma.$disconnect();
  });

  async function invite(startInMinutes, durationMinutes = 60) {
    const start = new Date(Date.now() + startInMinutes * MINUTE);
    return visitService.createVisit(
      {
        visitorName: 'Erken Gelen',
        visitorEmail: 'int-erken@example.com',
        hostId: host.id,
        purpose: 'K2 testi',
        scheduledStart: start.toISOString(),
        scheduledEnd: new Date(start.getTime() + durationMinutes * MINUTE).toISOString(),
      },
      { id: host.id, ipAddress: '127.0.0.1' }
    );
  }

  test('Başlangıçtan 20 dk önce gelen ziyaretçi giriş yapabilmeli', async () => {
    const visit = await invite(20);

    const checkedIn = await visitService.checkIn({ qr: visit.qrCodes.checkIn, scannedById: receptionist.id });

    expect(checkedIn.status).toBe('CHECKED_IN');
  });

  test('Erken giren ziyaretçi başlangıçtan önce QR ile çıkabilmeli (#85)', async () => {
    const visit = await invite(20);
    await visitService.checkIn({ qr: visit.qrCodes.checkIn, scannedById: receptionist.id });

    const checkedOut = await visitService.checkOut({ qr: visit.qrCodes.checkOut, scannedById: receptionist.id });

    expect(checkedOut.status).toBe('CHECKED_OUT');
  });

  test('Erken açılan çıkış QR\'ı girişsiz kullanılamamalı', async () => {
    const visit = await invite(20);

    await expect(
      visitService.checkOut({ qr: visit.qrCodes.checkOut, scannedById: receptionist.id })
    ).rejects.toMatchObject({ code: 'INVALID_STATE' });
  });

  test('Başlangıçtan 40 dk önce giriş QR\'ı henüz geçerli olmamalı', async () => {
    const visit = await invite(40);

    await expect(
      visitService.checkIn({ qr: visit.qrCodes.checkIn, scannedById: receptionist.id })
    ).rejects.toMatchObject({ code: 'QR_NOT_YET_VALID' });
  });

  test('Tokenlar K2 pencereleriyle saklanmalı', async () => {
    const visit = await invite(60, 120);
    const start = new Date(visit.scheduledStart).getTime();
    const end = new Date(visit.scheduledEnd).getTime();

    const tokens = await prisma.qrToken.findMany({ where: { visitId: visit.id } });
    const byType = Object.fromEntries(tokens.map((token) => [token.type, token]));

    expect(byType.CHECK_IN.validFrom.getTime()).toBe(start - 30 * MINUTE);
    expect(byType.CHECK_IN.validUntil.getTime()).toBe(end + 30 * MINUTE);
    expect(byType.CHECK_OUT.validFrom.getTime()).toBe(start - 30 * MINUTE);
    expect(byType.CHECK_OUT.validUntil.getTime()).toBe(end + 240 * MINUTE);
  });
});
