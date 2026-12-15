// Güvenlik taraması M9: çalışan silmesinde kendi kayıtlarındaki serbest metin alanları boşaltılır;
// tarih, süre ve durum alanları kalır. Başka çalışanın kayıtlarına dokunulmaz.
const crypto = require('crypto');
const { prisma, resetTransactionalData, createUser } = require('./helpers');
const retentionService = require('../../src/services/retentionService');

const DAY = 24 * 60 * 60 * 1000;

describe('Çalışan silmesinde serbest metin (güvenlik taraması M9)', () => {
  beforeEach(() => resetTransactionalData());
  afterAll(async () => {
    await resetTransactionalData();
    await prisma.$disconnect();
  });

  async function seedRecords(user) {
    const room = await prisma.resource.create({ data: { name: `int-oda-${crypto.randomUUID()}`, type: 'ROOM' } });
    const start = new Date(Date.now() + DAY);
    await prisma.leaveRequest.create({
      data: {
        userId: user.id,
        type: 'SICK',
        startDate: new Date('2026-11-02'),
        endDate: new Date('2026-11-05'),
        description: 'Ali Kaya, ameliyat sonrası istirahat',
        decisionNote: 'Geçmiş olsun Ali',
      },
    });
    await prisma.reservation.create({
      data: { resourceId: room.id, userId: user.id, startAt: start, endAt: new Date(start.getTime() + 3600000), title: 'Ali ile birebir' },
    });
    await prisma.parcel.create({
      data: {
        recipientId: user.id,
        arrivedAt: new Date(),
        status: 'DELIVERED',
        deliveredAt: new Date(),
        deliveredToName: 'Ali Kaya',
        description: 'İlaç kutusu',
        note: 'Ali Kaya adına',
        trackingNumber: 'TRK-123',
      },
    });
    await prisma.dataRequest.create({
      data: { userId: user.id, subjectType: 'EMPLOYEE', type: 'ERASURE', dueAt: new Date(Date.now() + 30 * DAY), description: 'Ben Ali Kaya, verilerimin silinmesini istiyorum.' },
    });
  }

  test('silinen çalışanın serbest metinleri boşalır, ötekininki kalır', async () => {
    const leaving = await createUser({ status: 'INACTIVE' });
    const staying = await createUser();
    await seedRecords(leaving);
    await seedRecords(staying);

    await prisma.$transaction((tx) => retentionService.anonymizeUser(tx, leaving.id));

    const leave = await prisma.leaveRequest.findFirst({ where: { userId: leaving.id } });
    expect(leave).toMatchObject({ description: null, decisionNote: null, type: 'SICK' });
    const reservation = await prisma.reservation.findFirst({ where: { userId: leaving.id } });
    expect(reservation).toMatchObject({ title: null, status: 'ACTIVE' });
    const parcel = await prisma.parcel.findFirst({ where: { recipientId: leaving.id } });
    expect(parcel).toMatchObject({
      description: null,
      note: null,
      trackingNumber: null,
      deliveredToName: retentionService.ERASED_TEXT,
      status: 'DELIVERED',
    });
    const request = await prisma.dataRequest.findFirst({ where: { userId: leaving.id } });
    expect(request.description).toBe(retentionService.ERASED_TEXT);

    const kept = await prisma.leaveRequest.findFirst({ where: { userId: staying.id } });
    expect(kept.description).toBe('Ali Kaya, ameliyat sonrası istirahat');
    const keptParcel = await prisma.parcel.findFirst({ where: { recipientId: staying.id } });
    expect(keptParcel.deliveredToName).toBe('Ali Kaya');
  });
});
