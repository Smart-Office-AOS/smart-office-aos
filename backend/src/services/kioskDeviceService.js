// Kiosk cihazı kimliği (K8): anahtar yalnızca bir kez gösterilir, veritabanında SHA-256 özeti tutulur.
const crypto = require('crypto');
const prisma = require('../config/prisma');
const { LAST_SEEN_UPDATE_MS } = require('../config/kiosk');

// 32 bayt rastgele -> base64url, önek cihazın kiosk anahtarı olduğunu belli eder
function generateKey() {
  return `ksk_${crypto.randomBytes(32).toString('base64url')}`;
}

function hashKey(key) {
  return crypto.createHash('sha256').update(String(key)).digest('hex');
}

async function createDevice(name, db = prisma) {
  const trimmed = String(name ?? '').trim();
  if (!trimmed) throw new Error('Kiosk adı zorunludur.');

  const key = generateKey();
  const device = await db.kioskDevice.create({
    data: { name: trimmed, keyHash: hashKey(key) },
    select: { id: true, name: true, createdAt: true },
  });
  return { device, key };
}

// Anahtar geçerli ve cihaz aktifse { id, name } döner, aksi halde null.
async function authenticate(key, { now = new Date(), db = prisma } = {}) {
  if (typeof key !== 'string' || key.length < 16 || key.length > 200) return null;

  const device = await db.kioskDevice.findUnique({
    where: { keyHash: hashKey(key) },
    select: { id: true, name: true, isActive: true, lastSeenAt: true },
  });
  if (!device || !device.isActive) return null;

  if (!device.lastSeenAt || now - device.lastSeenAt > LAST_SEEN_UPDATE_MS) {
    // Görünürlük bilgisi; yazılamazsa istek yine geçer
    await db.kioskDevice
      .update({ where: { id: device.id }, data: { lastSeenAt: now } })
      .catch(() => {});
  }

  return { id: device.id, name: device.name };
}

module.exports = { generateKey, hashKey, createDevice, authenticate };
