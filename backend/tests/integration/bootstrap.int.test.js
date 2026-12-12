// H9-1 (#165): üretim kurulum betiğinin veritabanı adımları (scripts/bootstrap.js).
// Seed'li test veritabanında yönetici zaten vardır; "yönetici yok" durumu, değişikliği
// geri alınan bir işlem içinde ADMIN rol atamaları silinerek sınanır.
const bcrypt = require('bcryptjs');
const { ZodError } = require('zod');
const { prisma, resetTransactionalData } = require('./helpers');
const { ensureRoles, ensureNotices, createFirstAdmin } = require('../../src/services/bootstrapService');

class Rollback extends Error {}

// fn işlemin içinde çalışır; sonunda işlem her durumda geri alınır.
async function inRolledBackTransaction(fn) {
  let result;
  await prisma
    .$transaction(async (tx) => {
      result = await fn(tx);
      throw new Rollback();
    }, { timeout: 20000 })
    .catch((error) => {
      if (!(error instanceof Rollback)) throw error;
    });
  return result;
}

const ADMIN_INPUT = {
  email: 'int-ilk-yonetici@smartoffice.test',
  firstName: 'İlk',
  lastName: 'Yönetici',
  password: 'UzunBirParola!2026',
};

describe('üretim kurulum adımları (#165)', () => {
  beforeEach(resetTransactionalData);
  afterAll(() => prisma.$disconnect());

  test('roller tekrar çalıştırmada çoğalmaz', async () => {
    await ensureRoles(prisma);
    await ensureRoles(prisma);
    const names = (await prisma.role.findMany({ select: { name: true } })).map((r) => r.name).sort();
    expect(names).toEqual(['ADMIN', 'DEPT_MANAGER', 'EMPLOYEE', 'RECEPTION']);
  });

  test('var olan bilgilendirme metnine dokunulmaz', async () => {
    const before = await prisma.noticeVersion.count();
    const result = await ensureNotices(prisma);
    expect(result.created).toEqual([]);
    expect(result.kept).toHaveLength(2);
    expect(await prisma.noticeVersion.count()).toBe(before);
  });

  test('metin yoksa verilen metin eklenir', async () => {
    const result = await inRolledBackTransaction(async (tx) => {
      await tx.visitorConsent.deleteMany({});
      await tx.noticeVersion.deleteMany({});
      const created = await ensureNotices(tx, [
        { type: 'KVKK', version: 'int-1', title: 'KVKK başlık', body: 'KVKK metni' },
        { type: 'ISG', version: 'int-1', title: 'İSG başlık', body: 'İSG metni' },
      ]);
      return { created, rows: await tx.noticeVersion.findMany({ select: { type: true, version: true } }) };
    });
    expect(result.created.created).toEqual(['KVKK int-1', 'ISG int-1']);
    expect(result.rows).toHaveLength(2);
  });

  test('onaylı metin dosyası yeni sürümü ekler; aynı sürüm ikinci kez eklenmez ve eskisi kalır', async () => {
    const result = await inRolledBackTransaction(async (tx) => {
      const before = await tx.noticeVersion.count();
      const file = [{ type: 'KVKK', version: 'int-onayli', title: 'KVKK onaylı', body: 'Onaylı metin' }];
      const first = await ensureNotices(tx, file, { onlyIfEmpty: false });
      const second = await ensureNotices(tx, file, { onlyIfEmpty: false });
      const { currentNotices } = require('../../src/services/kioskService');
      const current = await currentNotices(tx);
      return { before, after: await tx.noticeVersion.count(), first, second, current };
    });
    expect(result.first.created).toEqual(['KVKK int-onayli']);
    expect(result.second).toEqual({ created: [], kept: ['KVKK int-onayli'] });
    expect(result.after).toBe(result.before + 1);
    expect(result.current.kvkk.version).toBe('int-onayli');
  });

  test('eksik ya da geçersiz metin dosyası reddedilir', async () => {
    await expect(ensureNotices(prisma, [{ type: 'KVKK', version: '1', title: '', body: 'x' }])).rejects.toBeInstanceOf(ZodError);
  });

  test('yönetici varken yeni yönetici açılmaz', async () => {
    const result = await createFirstAdmin(prisma, ADMIN_INPUT);
    expect(result).toEqual({ created: false, reason: 'ADMIN_EXISTS' });
    expect(await prisma.user.findUnique({ where: { email: ADMIN_INPUT.email } })).toBeNull();
  });

  test('yönetici yoksa doğrulanmış ilk yönetici açılır ve denetim kaydı yazılır', async () => {
    const result = await inRolledBackTransaction(async (tx) => {
      await tx.userRole.deleteMany({ where: { role: { name: 'ADMIN' } } });
      const created = await createFirstAdmin(tx, { ...ADMIN_INPUT, email: '  INT-Ilk-Yonetici@SmartOffice.test ' });
      const user = await tx.user.findUnique({
        where: { email: ADMIN_INPUT.email },
        include: { roles: { include: { role: true } } },
      });
      const audit = await tx.auditLog.findFirst({ where: { entityId: user.id, action: 'USER_CREATED' } });
      const again = await createFirstAdmin(tx, { ...ADMIN_INPUT, email: 'int-ikinci@smartoffice.test' });
      return { created, user, audit, again };
    });

    expect(result.created.created).toBe(true);
    expect(result.user.emailVerifiedAt).not.toBeNull();
    expect(result.user.roles.map((r) => r.role.name)).toEqual(['ADMIN']);
    expect(result.user.passwordHash).not.toContain(ADMIN_INPUT.password);
    expect(await bcrypt.compare(ADMIN_INPUT.password, result.user.passwordHash)).toBe(true);
    expect(result.audit.actorId).toBeNull();
    expect(result.audit.metadata).toEqual({ roles: ['ADMIN'], source: 'bootstrap' });
    expect(result.again).toEqual({ created: false, reason: 'ADMIN_EXISTS' });
    // İşlem geri alındı: seed yöneticisi duruyor, yeni hesap kalmadı.
    expect(await prisma.user.findUnique({ where: { email: ADMIN_INPUT.email } })).toBeNull();
    expect(await prisma.userRole.count({ where: { role: { name: 'ADMIN' } } })).toBeGreaterThan(0);
  });

  test('kısa parola ve geçersiz e-posta reddedilir', async () => {
    await inRolledBackTransaction(async (tx) => {
      await tx.userRole.deleteMany({ where: { role: { name: 'ADMIN' } } });
      await expect(createFirstAdmin(tx, { ...ADMIN_INPUT, password: 'kisa' })).rejects.toBeInstanceOf(ZodError);
      await expect(createFirstAdmin(tx, { ...ADMIN_INPUT, email: 'eposta-degil' })).rejects.toBeInstanceOf(ZodError);
    });
  });
});
