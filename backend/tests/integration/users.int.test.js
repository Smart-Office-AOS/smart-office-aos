const {
  prisma,
  resetTransactionalData,
  createUser,
  countActiveAdmins,
  tally,
} = require('./helpers');
const userService = require('../../src/services/userService');

// İşlemi yapan kişi: audit_logs.actorId gerçek bir kullanıcıya bağlı olmalı. Sayımı
// etkilememesi için ADMIN rolü verilmez (servis rol kontrolünü route katmanına bırakır).
let actor;

describe('Kullanıcı yönetimi, gerçek veritabanı', () => {
  let seedAdminIds;

  beforeAll(async () => {
    const admins = await prisma.user.findMany({
      where: { roles: { some: { role: { name: 'ADMIN' } } }, email: { not: { startsWith: 'int-' } } },
      select: { id: true },
    });
    seedAdminIds = admins.map((admin) => admin.id);
  });

  beforeEach(async () => {
    await resetTransactionalData();
    await prisma.user.updateMany({ where: { id: { in: seedAdminIds } }, data: { status: 'ACTIVE' } });
    const actorUser = await createUser({ roles: ['EMPLOYEE'] });
    actor = { id: actorUser.id, ipAddress: '127.0.0.1' };
  });

  afterAll(async () => {
    await resetTransactionalData();
    await prisma.user.updateMany({ where: { id: { in: seedAdminIds } }, data: { status: 'ACTIVE' } });
    await prisma.$disconnect();
  });

  describe('Sayfalama, aynı adı taşıyan kullanıcılar', () => {
    // Sıralama yalnızca ad-soyada göreyken eşit adlı kayıtların sırası sayfadan sayfaya
    // değişebiliyordu: bir kullanıcı iki sayfada görünüyor, bir başkası hiç görünmüyordu.
    test('bütün sayfalar dolaşılınca her kullanıcı tam bir kez gelir', async () => {
      await Promise.all(Array.from({ length: 40 }, () => createUser({ roles: ['EMPLOYEE'] })));
      const limit = 7;
      const first = await userService.listUsers({ page: 1, limit, search: 'Entegrasyon' });
      const ids = [...first.data.map((user) => user.id)];
      for (let page = 2; page <= first.pagination.totalPages; page += 1) {
        const body = await userService.listUsers({ page, limit, search: 'Entegrasyon' });
        ids.push(...body.data.map((user) => user.id));
      }

      expect(first.pagination.total).toBeGreaterThanOrEqual(41);
      expect(ids).toHaveLength(first.pagination.total);
      expect(new Set(ids).size).toBe(first.pagination.total);
    });
  });

  describe('Son aktif ADMIN koruması (Serializable transaction)', () => {
    // Mock'lu testler bunu kanıtlayamaz: iki istek aynı anda "başka aktif admin var"
    // görürse ikisi de geçer ve sistemde hiç admin kalmaz.
    test('Bütün adminler aynı anda pasife alınmaya çalışılsa da en az biri aktif kalmalı', async () => {
      const extraAdmins = await Promise.all([
        createUser({ roles: ['ADMIN'] }),
        createUser({ roles: ['ADMIN'] }),
      ]);
      const adminIds = [...seedAdminIds, ...extraAdmins.map((admin) => admin.id)];
      expect(await countActiveAdmins()).toBe(adminIds.length);

      const results = await Promise.allSettled(
        adminIds.map((id) => userService.setUserStatus(id, 'INACTIVE', actor))
      );
      const { fulfilled, reasons } = tally(results);
      const remaining = await countActiveAdmins();

      // Kaç isteğin geçeceği zamanlamaya bağlı (çakışanlar yeniden denenir, 3 denemede
      // sonuçlanmazsa 409 döner); değişmeyen kural: en az bir admin kalır.
      expect(remaining).toBeGreaterThanOrEqual(1);
      expect(fulfilled).toBe(adminIds.length - remaining);
      for (const reason of reasons) {
        expect(reason.statusCode).toBe(409);
      }
    });

    test('Aynı yarış 10 tur tekrarlandığında hiçbir turda admin sayısı sıfıra düşmemeli', async () => {
      const extraAdmins = await Promise.all([
        createUser({ roles: ['ADMIN'] }),
        createUser({ roles: ['ADMIN'] }),
      ]);
      const adminIds = [...seedAdminIds, ...extraAdmins.map((admin) => admin.id)];

      for (let round = 0; round < 10; round++) {
        await prisma.user.updateMany({ where: { id: { in: adminIds } }, data: { status: 'ACTIVE' } });

        await Promise.allSettled(
          adminIds.map((id) => userService.setUserStatus(id, 'INACTIVE', actor))
        );

        expect(await countActiveAdmins()).toBeGreaterThanOrEqual(1);
      }
    });

    test('Rol kaldırma ve pasife alma aynı anda yapılsa da admin kalmalı', async () => {
      const other = await createUser({ roles: ['ADMIN'] });
      await prisma.user.updateMany({
        where: { id: { in: seedAdminIds } },
        data: { status: 'INACTIVE' },
      });
      expect(await countActiveAdmins()).toBe(1);

      const second = await createUser({ roles: ['ADMIN'] });

      await Promise.allSettled([
        userService.setUserRoles(other.id, ['EMPLOYEE'], actor),
        userService.setUserStatus(second.id, 'INACTIVE', actor),
      ]);

      expect(await countActiveAdmins()).toBeGreaterThanOrEqual(1);
    });
  });

  describe('Denetim kaydı ana işlemle aynı transaction içinde', () => {
    test('Başarılı işlem tam olarak bir audit satırı yazmalı', async () => {
      const user = await createUser({ roles: ['EMPLOYEE'] });

      await userService.updateUser(user.id, { firstName: 'Yeni' }, actor);

      const logs = await prisma.auditLog.findMany({ where: { entityId: user.id } });
      expect(logs).toHaveLength(1);
      expect(logs[0]).toMatchObject({ action: 'USER_UPDATED', entityType: 'USER' });
    });

    test('Geri alınan işlem audit satırı bırakmamalı', async () => {
      const first = await createUser({ roles: ['EMPLOYEE'] });
      const second = await createUser({ roles: ['EMPLOYEE'] });

      // E-posta benzersizliği ihlali: güncelleme ve audit birlikte geri alınır.
      await expect(
        userService.updateUser(second.id, { email: first.email }, actor)
      ).rejects.toMatchObject({ statusCode: 409 });

      expect(await prisma.auditLog.count({ where: { entityId: second.id } })).toBe(0);
    });
  });
});
