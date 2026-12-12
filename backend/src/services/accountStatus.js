// Erişim belirtecinin sahibinin hesabı hâlâ aktif mi (AUTH-10, H8-6 #157)?
// Belirteç 15 dakika geçerlidir; pasife alınan ya da silinen kullanıcının elindeki belirteç
// bu kontrol olmadan süresi dolana kadar çalışırdı. Birincil anahtarla tek sorgu.
const prisma = require('../config/prisma');

async function isActive(userId) {
  if (!userId) return false;
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { status: true } });
  return user?.status === 'ACTIVE';
}

module.exports = { isActive };
