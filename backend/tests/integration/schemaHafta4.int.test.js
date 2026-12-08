// #96 — Hafta 4 şemasının veritabanı seviyesindeki kuralları
const { prisma, resetTransactionalData, createUser } = require('./helpers');

describe('Hafta 4 şeması (#96)', () => {
  beforeEach(resetTransactionalData);
  afterAll(() => prisma.$disconnect());

  test('bir çalışanın aynı anda yalnızca bir açık devam kaydı olabilir', async () => {
    const user = await createUser();
    const open = {
      userId: user.id,
      workDate: new Date('2026-12-14'),
      checkInAt: new Date('2026-12-14T06:00:00Z'),
      checkInMethod: 'QR_LOCATION',
    };

    await prisma.attendanceRecord.create({ data: open });
    await expect(prisma.attendanceRecord.create({ data: open })).rejects.toMatchObject({ code: 'P2002' });

    // Kapalı kayıtlar sınırsız
    await prisma.attendanceRecord.updateMany({ where: { userId: user.id }, data: { checkOutAt: new Date('2026-12-14T14:00:00Z') } });
    await prisma.attendanceRecord.create({ data: open });
    expect(await prisma.attendanceRecord.count({ where: { userId: user.id } })).toBe(2);
  });

  test('izin bitişi başlangıçtan önce olamaz', async () => {
    const user = await createUser();
    await expect(
      prisma.leaveRequest.create({
        data: { userId: user.id, type: 'ANNUAL', startDate: new Date('2026-12-20'), endDate: new Date('2026-12-18') },
      })
    ).rejects.toThrow(/leave_requests_date_order/);
  });

  test('seed kiosku ve KVKK/İSG metinleri yüklü', async () => {
    expect(await prisma.kioskDevice.count({ where: { isActive: true } })).toBeGreaterThan(0);
    const types = (await prisma.noticeVersion.findMany({ select: { type: true } })).map((n) => n.type);
    expect(types).toEqual(expect.arrayContaining(['KVKK', 'ISG']));
  });
});
