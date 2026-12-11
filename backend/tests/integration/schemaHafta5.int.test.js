// Hafta 5 şemasının veritabanı seviyesindeki kuralları: kargo ve rezervasyon
const crypto = require('crypto');
const { prisma, resetTransactionalData, createUser } = require('./helpers');

function createResource(data = {}) {
  return prisma.resource.create({
    data: { name: `int-oda-${crypto.randomUUID()}`, type: 'ROOM', capacity: 6, ...data },
  });
}

function reservation(resourceId, userId, startAt, endAt, extra = {}) {
  return { resourceId, userId, startAt: new Date(startAt), endAt: new Date(endAt), ...extra };
}

describe('Hafta 5 şeması: rezervasyon (RES-03)', () => {
  beforeEach(resetTransactionalData);
  afterAll(() => prisma.$disconnect());

  test('aynı kaynakta çakışan iki aktif rezervasyon olamaz', async () => {
    const [user, room] = await Promise.all([createUser(), createResource()]);
    await prisma.reservation.create({
      data: reservation(room.id, user.id, '2026-12-21T07:00:00Z', '2026-12-21T08:00:00Z'),
    });

    await expect(
      prisma.reservation.create({
        data: reservation(room.id, user.id, '2026-12-21T07:30:00Z', '2026-12-21T08:30:00Z'),
      })
    ).rejects.toThrow(/reservations_no_overlap/);
  });

  test('ardışık rezervasyonlar ve başka kaynak çakışma sayılmaz', async () => {
    const [user, room, otherRoom] = await Promise.all([createUser(), createResource(), createResource()]);
    await prisma.reservation.create({
      data: reservation(room.id, user.id, '2026-12-21T07:00:00Z', '2026-12-21T08:00:00Z'),
    });

    // Biri 08:00'de biterken diğeri 08:00'de başlayabilir: [başlangıç, bitiş)
    await prisma.reservation.create({
      data: reservation(room.id, user.id, '2026-12-21T08:00:00Z', '2026-12-21T09:00:00Z'),
    });
    await prisma.reservation.create({
      data: reservation(otherRoom.id, user.id, '2026-12-21T07:00:00Z', '2026-12-21T08:00:00Z'),
    });

    expect(await prisma.reservation.count()).toBe(3);
  });

  test('iptal edilmiş rezervasyonun saati yeniden rezerve edilebilir', async () => {
    const [user, room] = await Promise.all([createUser(), createResource()]);
    const slot = ['2026-12-21T07:00:00Z', '2026-12-21T08:00:00Z'];
    await prisma.reservation.create({ data: reservation(room.id, user.id, ...slot, { status: 'CANCELLED' }) });
    await prisma.reservation.create({ data: reservation(room.id, user.id, ...slot, { status: 'AUTO_CANCELLED' }) });

    await prisma.reservation.create({ data: reservation(room.id, user.id, ...slot) });

    // İptal edilen kayıt yeniden etkinleştirilmek istenirse kısıt yine devrededir
    const cancelled = await prisma.reservation.findFirst({ where: { status: 'CANCELLED' } });
    await expect(
      prisma.reservation.update({ where: { id: cancelled.id }, data: { status: 'ACTIVE' } })
    ).rejects.toThrow(/reservations_no_overlap/);
  });

  test('eşzamanlı çakışan isteklerden yalnızca biri kaydedilir', async () => {
    const [user, room] = await Promise.all([createUser(), createResource()]);
    const attempts = Array.from({ length: 5 }, (_, i) =>
      prisma.reservation.create({
        data: reservation(room.id, user.id, `2026-12-22T07:0${i}:00Z`, '2026-12-22T08:00:00Z'),
      })
    );

    const results = await Promise.allSettled(attempts);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await prisma.reservation.count({ where: { resourceId: room.id, status: 'ACTIVE' } })).toBe(1);
  });

  test('bitiş başlangıçtan sonra olmalı', async () => {
    const [user, room] = await Promise.all([createUser(), createResource()]);
    await expect(
      prisma.reservation.create({
        data: reservation(room.id, user.id, '2026-12-21T08:00:00Z', '2026-12-21T08:00:00Z'),
      })
    ).rejects.toThrow(/reservations_time_order/);
  });

  test('kaynak kapasitesi en az 1 olmalı', async () => {
    await expect(createResource({ capacity: 0 })).rejects.toThrow(/resources_capacity_positive/);
  });
});

describe('Hafta 5 şeması: kargo (PRC-03, PRC-04)', () => {
  beforeEach(resetTransactionalData);
  afterAll(() => prisma.$disconnect());

  test('teslim edilen kargoda teslim zamanı ve teslim alan zorunlu', async () => {
    const recipient = await createUser();
    const parcel = await prisma.parcel.create({
      data: { recipientId: recipient.id, arrivedAt: new Date('2026-12-21T07:00:00Z'), carrier: 'Test Kargo' },
    });
    expect(parcel.status).toBe('WAITING');

    await expect(
      prisma.parcel.update({ where: { id: parcel.id }, data: { status: 'DELIVERED' } })
    ).rejects.toThrow(/parcels_delivery_recorded/);

    const delivered = await prisma.parcel.update({
      where: { id: parcel.id },
      data: { status: 'DELIVERED', deliveredAt: new Date('2026-12-21T09:00:00Z'), deliveredToName: 'Alıcının kendisi' },
    });
    expect(delivered.status).toBe('DELIVERED');
  });

  test('iade ya da iptalde teslim bilgisi gerekmez', async () => {
    const recipient = await createUser();
    const parcel = await prisma.parcel.create({
      data: { recipientId: recipient.id, arrivedAt: new Date('2026-12-21T07:00:00Z') },
    });

    const returned = await prisma.parcel.update({ where: { id: parcel.id }, data: { status: 'RETURNED' } });
    expect(returned.status).toBe('RETURNED');
  });
});
