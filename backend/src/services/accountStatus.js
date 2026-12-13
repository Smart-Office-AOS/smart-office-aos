// Erişim belirtecinin sahibi hâlâ aktif mi ve şu anki rolleri neler (AUTH-10, H8-6 #157, H9-8 #172)?
// Belirteç 15 dakika geçerlidir; pasife alınan ya da silinen kullanıcının elindeki belirteç ve
// kaldırılan bir rol bu kontrol olmadan süresi dolana kadar çalışırdı.
// Korumalı her istekte çalıştığı için tek sorgudur: Prisma'nın iç içe seçimi üç ayrı sorgu
// üretiyordu. Değer parametre olarak gider ($queryRaw şablonu), metin birleştirme yoktur.
const prisma = require('../config/prisma');

// Hesap aktifse rol adlarını (rolü yoksa boş liste), değilse (pasif ya da silinmiş) null döner.
async function activeRoles(userId) {
  if (!userId) return null;
  const rows = await prisma.$queryRaw`
    SELECT u."status"::text AS "status", r."name" AS "role"
    FROM "users" u
    LEFT JOIN "user_roles" ur ON ur."userId" = u."id"
    LEFT JOIN "roles" r ON r."id" = ur."roleId"
    WHERE u."id" = ${String(userId)}`;
  if (rows.length === 0 || rows[0].status !== 'ACTIVE') return null;
  return rows.filter((row) => row.role).map((row) => row.role);
}

module.exports = { activeRoles };
