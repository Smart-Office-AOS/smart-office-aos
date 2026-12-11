const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const prisma = require('../../src/config/prisma');

// Testlerin oluşturduğu kullanıcılar bu önekle başlar; seed kullanıcılarına dokunulmaz.
const TEST_EMAIL_PREFIX = 'int-';
const TEST_EMAIL_DOMAIN = '@smartoffice.test';

// Her testin oluşturduğu işlem verisi (ziyaret, QR, oturum, log) temizlenir.
// Roller, departmanlar ve seed kullanıcıları kalır.
async function resetTransactionalData() {
  await prisma.$executeRawUnsafe(`
    TRUNCATE TABLE qr_scan_logs, qr_tokens, invitations, visitor_consents, visits, visitors,
                   attendance_corrections, attendance_records, leave_requests, notifications,
                   parcels, reservations, audit_logs, sessions, login_attempts,
                   account_tokens, emergency_status_changes, emergency_people, emergency_events,
                   data_requests
    RESTART IDENTITY CASCADE
  `);
  // Testlerin oluşturduğu kiosk cihazları (seed kiosku kalır)
  await prisma.kioskDevice.deleteMany({ where: { name: { startsWith: TEST_EMAIL_PREFIX } } });
  // Testlerin oluşturduğu oda/masalar (seed kaynakları kalır)
  await prisma.resource.deleteMany({ where: { name: { startsWith: TEST_EMAIL_PREFIX } } });

  const testUsers = { email: { startsWith: TEST_EMAIL_PREFIX } };
  await prisma.department.updateMany({
    where: { manager: testUsers },
    data: { managerId: null },
  });
  await prisma.user.deleteMany({ where: testUsers });
  await prisma.department.deleteMany({ where: { name: { startsWith: TEST_EMAIL_PREFIX } } });
}

// Test departmanı; isteğe bağlı yöneticiyle. Adı "int-" ile başlar, temizlenir.
async function createDepartment({ managerId = null } = {}) {
  return prisma.department.create({
    data: { name: `${TEST_EMAIL_PREFIX}dep-${crypto.randomUUID()}`, managerId },
  });
}

let passwordHashCache;

// Hızlı olsun diye düşük maliyetli tek bir hash tüm test kullanıcılarında kullanılır.
async function testPasswordHash() {
  passwordHashCache ??= await bcrypt.hash(TEST_PASSWORD, 4);
  return passwordHashCache;
}

const TEST_PASSWORD = 'Entegrasyon123!';

async function createUser({ roles = ['EMPLOYEE'], status = 'ACTIVE', departmentId = null, emailVerified = true } = {}) {
  const roleRows = await prisma.role.findMany({ where: { name: { in: roles } } });

  return prisma.user.create({
    data: {
      email: `${TEST_EMAIL_PREFIX}${crypto.randomUUID()}${TEST_EMAIL_DOMAIN}`,
      passwordHash: await testPasswordHash(),
      firstName: 'Entegrasyon',
      lastName: roles.join('-'),
      status,
      departmentId,
      emailVerifiedAt: emailVerified ? new Date() : null,
      roles: { create: roleRows.map((role) => ({ roleId: role.id })) },
    },
    include: { roles: { include: { role: true } } },
  });
}

// Gerçek JWT ile Authorization başlığı
function authHeaders(user, roles = user.roles?.map((item) => item.role.name) ?? ['EMPLOYEE']) {
  const { jwt, JWT_SECRET } = require('../../src/config/jwt');
  const token = jwt.sign({ sub: user.id, email: user.email, roles }, JWT_SECRET, { expiresIn: '15m' });
  return { Authorization: `Bearer ${token}` };
}

// Arka plan işlerinin (notifyLater, setImmediate) bitmesini bekler
function flushBackground(ms = 50) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Test kiosku: anahtarı döner. Ad "int-" ile başlar, resetTransactionalData siler.
async function createKiosk({ isActive = true } = {}) {
  const { createDevice } = require('../../src/services/kioskDeviceService');
  const { device, key } = await createDevice(`${TEST_EMAIL_PREFIX}kiosk-${crypto.randomUUID()}`);
  if (!isActive) await prisma.kioskDevice.update({ where: { id: device.id }, data: { isActive: false } });
  return { device, key };
}

function countActiveAdmins() {
  return prisma.user.count({
    where: { status: 'ACTIVE', roles: { some: { role: { name: 'ADMIN' } } } },
  });
}

// Promise.allSettled sonucunu { fulfilled, rejected } sayılarına çevirir.
function tally(results) {
  return {
    fulfilled: results.filter((result) => result.status === 'fulfilled').length,
    rejected: results.filter((result) => result.status === 'rejected').length,
    reasons: results.filter((result) => result.status === 'rejected').map((result) => result.reason),
  };
}

module.exports = {
  prisma,
  TEST_PASSWORD,
  resetTransactionalData,
  createUser,
  createKiosk,
  createDepartment,
  authHeaders,
  flushBackground,
  countActiveAdmins,
  tally,
};
