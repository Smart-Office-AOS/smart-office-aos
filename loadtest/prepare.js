// H8-7 (#158): yük testi için sentetik veri. Yalnızca adında "load" geçen veritabanında çalışır.
// Her çalıştırmadan önce yeniden çalıştırılır: kullanıcıları ve geçmiş verisini bir kez oluşturur
// (varsa dokunmaz), resepsiyon taraması için her seferinde yeni ziyaretler ve tek kullanımlık QR kodları
// üretir. Hiçbir kaydı silmez. Gerçek kişi verisi yoktur: adlar ve adresler uydurmadır.
//
// Kullanım (depo kökünden):
//   DATABASE_URL=postgresql://aos:aos_dev_pass@localhost:5432/smart_office_load \
//     node loadtest/prepare.js --qr 2000
const path = require('node:path');
const fs = require('node:fs');

const backend = path.join(__dirname, '..', 'backend');
const { PrismaClient } = require(path.join(backend, 'node_modules', '@prisma/client'));
const bcrypt = require(path.join(backend, 'node_modules', 'bcryptjs'));

const url = process.env.DATABASE_URL ?? '';
const dbName = url.split('/').pop()?.split('?')[0] ?? '';
if (!dbName.includes('load')) {
  console.error(`Güvenlik: veritabanı adı "load" içermiyor (${dbName || 'tanımsız'}). Betik durduruldu.`);
  process.exit(1);
}
process.env.JWT_SECRET ??= 'yuk-testi-icin-yerel-anahtar-en-az-32-karakter';
const qrTokenService = require(path.join(backend, 'src', 'services', 'qrTokenService'));

const prisma = new PrismaClient();
const argQr = process.argv.indexOf('--qr');
const QR_COUNT = argQr > 0 ? Number(process.argv[argQr + 1]) : 2000;

// Uygulamadaki parola özeti maliyetiyle aynı (userService PASSWORD_HASH_ROUNDS = 12): giriş maliyeti gerçekçi kalır.
const HASH_ROUNDS = 12;
const PASSWORD = 'YukTesti-2026!';
const COUNTS = { EMPLOYEE: 40, ADMIN: 4, RECEPTION: 4 };
const DAY = 24 * 60 * 60 * 1000;

async function ensureUsers() {
  const passwordHash = await bcrypt.hash(PASSWORD, HASH_ROUNDS);
  const departments = await prisma.department.findMany({ where: { isActive: true }, orderBy: { name: 'asc' } });
  const roles = Object.fromEntries((await prisma.role.findMany()).map((role) => [role.name, role.id]));
  const users = {};
  for (const [role, count] of Object.entries(COUNTS)) {
    users[role] = [];
    for (let i = 1; i <= count; i += 1) {
      const email = `yuk-${role.toLowerCase()}-${String(i).padStart(2, '0')}@smartoffice.test`;
      const user = await prisma.user.upsert({
        where: { email },
        update: {},
        create: {
          email,
          passwordHash,
          firstName: 'Yük',
          lastName: `${role === 'EMPLOYEE' ? 'Çalışan' : role === 'ADMIN' ? 'Yönetici' : 'Resepsiyon'} ${i}`,
          status: 'ACTIVE',
          emailVerifiedAt: new Date(),
          departmentId: departments[i % departments.length]?.id ?? null,
          roles: { create: [{ roleId: roles[role] }] },
        },
      });
      users[role].push({ id: user.id, email });
    }
  }
  return users;
}

// Liste ve rapor sorgularının boş tabloda ölçülmemesi için 60 günlük geçmiş (bir kez).
async function ensureHistory(users) {
  const employees = users.EMPLOYEE;
  if (await prisma.visit.count({ where: { purpose: 'Yük testi geçmişi' } })) return;

  const now = Date.now();
  const attendance = [];
  const visitors = [];
  const visits = [];
  const notifications = [];
  for (let day = 1; day <= 60; day += 1) {
    const date = new Date(now - day * DAY);
    const workDate = new Date(`${date.toISOString().slice(0, 10)}T00:00:00.000Z`);
    if ([0, 6].includes(workDate.getUTCDay())) continue;
    employees.forEach((employee, index) => {
      const checkInAt = new Date(workDate.getTime() + (6 * 60 + (index % 45)) * 60_000);
      attendance.push({
        userId: employee.id, workDate, checkInAt, checkOutAt: new Date(checkInAt.getTime() + 9 * 3_600_000),
        checkInMethod: 'QR_LOCATION', checkOutMethod: 'QR_LOCATION',
      });
      if (index % 2 === 0) {
        const visitorId = crypto.randomUUID();
        visitors.push({ id: visitorId, fullName: `Yük Ziyaretçi ${day}-${index}`, email: `yuk-ziyaretci-${day}-${index}@example.com`, company: 'Örnek Ltd' });
        const start = new Date(workDate.getTime() + 8 * 3_600_000);
        visits.push({
          visitorId, hostId: employee.id, purpose: 'Yük testi geçmişi', source: 'INVITED', status: 'CHECKED_OUT',
          scheduledStart: start, scheduledEnd: new Date(start.getTime() + 3_600_000),
          checkedInAt: start, checkedOutAt: new Date(start.getTime() + 2_700_000),
        });
      }
      if (day <= 20) {
        notifications.push({
          userId: employee.id, type: 'VISITOR_CHECKED_IN', title: 'Ziyaretçiniz geldi',
          body: 'Yük testi bildirimi', link: '/portal/invitations', readAt: day > 3 ? date : null, createdAt: date,
        });
      }
    });
  }
  await prisma.attendanceRecord.createMany({ data: attendance });
  await prisma.visitor.createMany({ data: visitors });
  await prisma.visit.createMany({ data: visits });
  await prisma.notification.createMany({ data: notifications });

  const resources = await prisma.resource.findMany({ where: { status: 'AVAILABLE' } });
  const reservations = [];
  for (let day = 1; day <= 30; day += 1) {
    const base = new Date(`${new Date(now - day * DAY).toISOString().slice(0, 10)}T06:00:00.000Z`).getTime();
    resources.forEach((resource, r) => {
      [0, 2, 5].forEach((hour, slot) => {
        const startAt = new Date(base + hour * 3_600_000);
        reservations.push({
          resourceId: resource.id, userId: employees[(day + r + slot) % employees.length].id, title: 'Yük testi toplantısı',
          startAt, endAt: new Date(startAt.getTime() + 3_600_000), checkedInAt: startAt,
        });
      });
    });
  }
  await prisma.reservation.createMany({ data: reservations });
}

// Resepsiyon senaryosu: şu an geçerli, planlı ziyaretler ve giriş QR'ları. QR yalnızca bir kez okutulur.
async function createScanVisits(users, count) {
  const now = Date.now();
  const codes = [];
  for (let i = 0; i < count; i += 1) {
    const visitor = await prisma.visitor.create({ data: { fullName: `Yük Tarama ${now}-${i}`, company: 'Örnek AŞ' } });
    const visit = await prisma.visit.create({
      data: {
        visitorId: visitor.id, hostId: users.EMPLOYEE[i % users.EMPLOYEE.length].id, purpose: 'Yük testi taraması',
        scheduledStart: new Date(now - 10 * 60_000), scheduledEnd: new Date(now + 3 * 3_600_000),
      },
    });
    const { checkIn } = await qrTokenService.generateForVisit({
      visitId: visit.id, validFrom: new Date(now - 10 * 60_000), validUntil: new Date(now + 3 * 3_600_000),
    });
    codes.push(checkIn.qr);
  }
  return codes;
}

async function main() {
  const users = await ensureUsers();
  await ensureHistory(users);
  const codes = await createScanVisits(users, QR_COUNT);

  const dir = path.join(__dirname, 'data');
  fs.mkdirSync(dir, { recursive: true });
  const toAccounts = (list) => list.map(({ email }) => ({ email, password: PASSWORD }));
  fs.writeFileSync(path.join(dir, 'users.json'), JSON.stringify({
    employees: toAccounts(users.EMPLOYEE),
    admins: toAccounts(users.ADMIN),
    receptions: toAccounts(users.RECEPTION),
    hostIds: users.EMPLOYEE.map(({ id }) => id),
  }, null, 2));
  fs.writeFileSync(path.join(dir, 'qr-codes.json'), JSON.stringify(codes));

  const counts = {
    users: await prisma.user.count(),
    visits: await prisma.visit.count(),
    attendanceRecords: await prisma.attendanceRecord.count(),
    notifications: await prisma.notification.count(),
    reservations: await prisma.reservation.count(),
    unusedScanQrs: codes.length,
  };
  console.log(JSON.stringify(counts));
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
