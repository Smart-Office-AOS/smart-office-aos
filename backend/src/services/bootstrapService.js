// Üretim kurulumunun veritabanı adımları (scripts/bootstrap.js kullanır).
// Göçler tabloları oluşturur ama rolleri, kiosk bilgilendirme metinlerini ve ilk yöneticiyi
// oluşturmaz; geliştirmede bunları seed yapar, üretimde seed çalıştırılmaz.
// Her adım tekrar çalıştırılabilir ve var olan kayda dokunmaz.
const { z } = require('zod');
const passwordHasher = require('./passwordHasher');
const { record, AUDIT_ACTIONS, ENTITY_TYPES } = require('./auditService');
const { ROLES, NOTICES } = require('../../prisma/baseData');

const PASSWORD_HASH_ROUNDS = 12;

// Kullanıcı oluşturma uç noktasıyla aynı kurallar (routes/userRoutes.js createSchema).
const adminSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(8).max(128),
  firstName: z.string().trim().min(1).max(100),
  lastName: z.string().trim().min(1).max(100),
});

const noticeSchema = z.object({
  type: z.enum(['KVKK', 'ISG']),
  version: z.string().trim().min(1).max(50),
  title: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1),
});

async function ensureRoles(db) {
  for (const role of ROLES) {
    await db.role.upsert({ where: { name: role.name }, update: {}, create: role });
  }
  return ROLES.map((role) => role.name);
}

// Var olan metin hiçbir zaman değiştirilmez: ziyaretçi onayları metnin sürümüne bağlıdır.
// - Varsayılan (onlyIfEmpty): bir tür için hiç metin yoksa verilen metni ekler.
// - onlyIfEmpty: false (onaylı metin dosyası): listedeki her (tür, sürüm) yoksa eklenir ve
//   en son eklenen sürüm kioskta gösterilir; aynı sürüm ikinci kez eklenmez.
async function ensureNotices(db, notices = NOTICES, { onlyIfEmpty = true } = {}) {
  const parsed = z.array(noticeSchema).min(1).parse(notices);
  const result = { created: [], kept: [] };
  for (const type of ['KVKK', 'ISG']) {
    const ofType = parsed.filter((item) => item.type === type);
    if (onlyIfEmpty) {
      const existing = await db.noticeVersion.findFirst({ where: { type }, select: { version: true } });
      if (existing) {
        result.kept.push(`${type} ${existing.version}`);
        continue;
      }
      if (!ofType.length) throw new Error(`${type} metni verilmedi`);
    }
    for (const notice of onlyIfEmpty ? ofType.slice(0, 1) : ofType) {
      const found = await db.noticeVersion.findUnique({
        where: { type_version: { type, version: notice.version } },
        select: { id: true },
      });
      if (found) {
        result.kept.push(`${type} ${notice.version}`);
      } else {
        await db.noticeVersion.create({ data: notice });
        result.created.push(`${type} ${notice.version}`);
      }
    }
  }
  return result;
}

// ADMIN rolünde hiç kullanıcı yoksa ilk yöneticiyi açar. Hesap doğrulanmış başlar: ilk
// yönetici kurulumu yapan kişidir ve SMTP henüz ayarlanmamış olabilir.
async function createFirstAdmin(db, input) {
  const existing = await db.userRole.count({ where: { role: { name: 'ADMIN' } } });
  if (existing > 0) return { created: false, reason: 'ADMIN_EXISTS' };

  const data = adminSchema.parse(input);
  const email = data.email.toLowerCase();
  if (await db.user.findUnique({ where: { email }, select: { id: true } })) {
    return { created: false, reason: 'EMAIL_TAKEN' };
  }

  const role = await db.role.findUniqueOrThrow({ where: { name: 'ADMIN' } });
  const passwordHash = await passwordHasher.hash(data.password, PASSWORD_HASH_ROUNDS);
  const user = await db.user.create({
    data: {
      email,
      passwordHash,
      firstName: data.firstName,
      lastName: data.lastName,
      emailVerifiedAt: new Date(),
      roles: { create: [{ roleId: role.id }] },
    },
    select: { id: true, email: true },
  });
  await record(db, {
    actorId: null,
    action: AUDIT_ACTIONS.USER_CREATED,
    entityType: ENTITY_TYPES.USER,
    entityId: user.id,
    metadata: { roles: ['ADMIN'], source: 'bootstrap' },
  });
  return { created: true, user };
}

module.exports = { ensureRoles, ensureNotices, createFirstAdmin, adminSchema };
