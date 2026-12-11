// Smart Office (AOS) - gelistirme seed'i
// Rolleri, demo departmanlari ve her rol icin bir test kullanicisi olusturur.
// Birden fazla kez calistirilabilir (upsert kullanir).
// YALNIZCA gelistirme/demo icindir; sentetik veri kullanir.

require('dotenv').config();
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');

const prisma = new PrismaClient();

const ROLES = [
  { name: 'ADMIN', description: 'Sistem yoneticisi' },
  { name: 'RECEPTION', description: 'Resepsiyon' },
  { name: 'DEPT_MANAGER', description: 'Departman yoneticisi' },
  { name: 'EMPLOYEE', description: 'Calisan' },
];

const DEPARTMENTS = ['Genel', 'Bilgi Teknolojileri', 'Muhasebe'];

const TEST_PASSWORD = process.env.SEED_TEST_PASSWORD || 'Test123!dev';

const TEST_USERS = [
  {
    email: process.env.SEED_ADMIN_EMAIL || 'admin@smartoffice.test',
    password: process.env.SEED_ADMIN_PASSWORD || 'Admin123!dev',
    firstName: 'Test',
    lastName: 'Admin',
    role: 'ADMIN',
    department: 'Genel',
  },
  {
    email: 'resepsiyon@smartoffice.test',
    password: TEST_PASSWORD,
    firstName: 'Test',
    lastName: 'Resepsiyon',
    role: 'RECEPTION',
    department: 'Genel',
  },
  {
    email: 'yonetici@smartoffice.test',
    password: TEST_PASSWORD,
    firstName: 'Test',
    lastName: 'Yonetici',
    role: 'DEPT_MANAGER',
    department: 'Bilgi Teknolojileri',
  },
  {
    email: 'calisan@smartoffice.test',
    password: TEST_PASSWORD,
    firstName: 'Test',
    lastName: 'Calisan',
    role: 'EMPLOYEE',
    department: 'Bilgi Teknolojileri',
  },
];

// Gelistirme kiosk'u (Hafta 4). Anahtar yalnizca yerel gelistirme icindir; frontend
// .env'deki VITE_KIOSK_KEY ile aynidir. Uretimde `npm run kiosk:create` kullanilir.
const DEV_KIOSK = {
  name: 'Gelistirme kiosku',
  key: process.env.SEED_KIOSK_KEY || 'gelistirme-kiosk-anahtari-yalnizca-yerel-0001',
};

const PARAGRAPH = '\n\n';

// KVKK ve ISG metinlerinin ilk surumu. Ornek metinlerdir, hukuki metin degildir;
// gercek metin KVKK danismaninin onayiyla yeni surum olarak eklenir.
const NOTICES = [
  {
    type: 'KVKK',
    version: '2026-12',
    title: 'Kişisel Verilerin İşlenmesine İlişkin Aydınlatma Metni',
    body: [
      'Ziyaretiniz sırasında adınız, soyadınız, şirketiniz, telefon numaranız ve ziyaret bilgileriniz; bina güvenliğinin sağlanması ve ziyaretinizin ev sahibinize bildirilmesi amacıyla işlenir.',
      'Verileriniz yalnızca yetkili resepsiyon ve yönetici personel tarafından görüntülenir, üçüncü kişilerle paylaşılmaz ve saklama süresi sonunda silinir ya da anonimleştirilir.',
      'Kişisel verilerinize ilişkin erişim, düzeltme ve silme taleplerinizi resepsiyona iletebilirsiniz.',
      '(Bu metin geliştirme ortamı için örnektir.)',
    ].join(PARAGRAPH),
  },
  {
    type: 'ISG',
    version: '2026-12',
    title: 'İş Sağlığı ve Güvenliği Bilgilendirmesi',
    body: [
      'Bina içinde ev sahibinizle birlikte hareket edin ve yalnızca izin verilen alanlara girin.',
      'Acil durum alarmında en yakın çıkış işaretlerini izleyerek toplanma alanına gidin; asansör kullanmayın.',
      'Ziyaretiniz bitince resepsiyona uğrayarak çıkış yapın.',
      '(Bu metin geliştirme ortamı için örnektir.)',
    ].join(PARAGRAPH),
  },
];

async function seedKiosk() {
  const keyHash = crypto.createHash('sha256').update(DEV_KIOSK.key).digest('hex');
  await prisma.kioskDevice.upsert({
    where: { keyHash },
    update: {},
    create: { name: DEV_KIOSK.name, keyHash },
  });

  for (const notice of NOTICES) {
    await prisma.noticeVersion.upsert({
      where: { type_version: { type: notice.type, version: notice.version } },
      update: {},
      create: notice,
    });
  }
  console.log(`Kiosk hazir: ${DEV_KIOSK.name}, KVKK ve ISG metinleri (${NOTICES[0].version})`);
}

// Rezerve edilebilir ornek oda ve masalar (Hafta 5). Sentetik veridir.
const RESOURCES = [
  { name: 'Toplanti Odasi 1', type: 'ROOM', capacity: 8, location: '1. kat', equipment: ['projeksiyon', 'beyaz tahta'] },
  { name: 'Toplanti Odasi 2', type: 'ROOM', capacity: 4, location: '2. kat', equipment: ['ekran'] },
  { name: 'Masa A-1', type: 'DESK', capacity: 1, location: '1. kat ortak alan', equipment: ['monitor'] },
  { name: 'Masa A-2', type: 'DESK', capacity: 1, location: '1. kat ortak alan', equipment: [] },
];

async function seedResources() {
  for (const resource of RESOURCES) {
    await prisma.resource.upsert({ where: { name: resource.name }, update: {}, create: resource });
  }
  console.log(`Oda ve masalar hazir: ${RESOURCES.map((r) => r.name).join(', ')}`);
}

async function main() {
  // 1. Roller
  for (const role of ROLES) {
    await prisma.role.upsert({
      where: { name: role.name },
      update: { description: role.description },
      create: role,
    });
  }
  console.log(`Roller hazir: ${ROLES.map((r) => r.name).join(', ')}`);

  // 2. Demo departmanlar
  for (const name of DEPARTMENTS) {
    await prisma.department.upsert({
      where: { name },
      update: {},
      create: { name },
    });
  }
  console.log(`Departmanlar hazir: ${DEPARTMENTS.join(', ')}`);

  // 3. Test kullanicilari
  for (const testUser of TEST_USERS) {
    const department = await prisma.department.findUniqueOrThrow({
      where: { name: testUser.department },
    });
    const passwordHash = await bcrypt.hash(testUser.password, 12);

    const user = await prisma.user.upsert({
      where: { email: testUser.email },
      update: {},
      create: {
        email: testUser.email,
        passwordHash,
        firstName: testUser.firstName,
        lastName: testUser.lastName,
        emailVerifiedAt: new Date(),
        departmentId: department.id,
      },
    });

    const role = await prisma.role.findUniqueOrThrow({ where: { name: testUser.role } });
    await prisma.userRole.upsert({
      where: { userId_roleId: { userId: user.id, roleId: role.id } },
      update: {},
      create: { userId: user.id, roleId: role.id },
    });

    // Departman yoneticisini departmanina bagla
    if (testUser.role === 'DEPT_MANAGER') {
      await prisma.department.update({
        where: { id: department.id },
        data: { managerId: user.id },
      });
    }
  }

  console.log(`Test kullanicilari hazir: ${TEST_USERS.map((u) => u.email).join(', ')}`);

  // 4. Kiosk ve bilgilendirme metinleri (Hafta 4)
  await seedKiosk();

  // 5. Oda ve masalar (Hafta 5)
  await seedResources();
}

main()
  .catch((err) => {
    console.error('Seed hatasi:', err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
