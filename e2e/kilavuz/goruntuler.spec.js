// Kullanıcı kılavuzunun ekran görüntüleri (#170). Görüntüler docs/kilavuz/ altına yazılır.
//
// Bütün veri sentetiktir: seed hesapları uydurma adlarla yeniden adlandırılır; ziyaretçi,
// kargo, izin ve talep kayıtları bu betikle açılır. Gerçek kişi, telefon ya da e-posta yoktur.
// Betik boş bir veritabanı ister (kayıtlar tekrar açılır, acil durum başlatılır); geliştirme
// ya da E2E veritabanında çalıştırılmaz. Çalıştırma (Mailpit açık olmalı, kurulum.md §5):
//
//   createdb -h localhost -U aos smart_office_e2e_kilavuz
//   cd e2e
//   E2E_DATABASE_URL=postgresql://aos:aos_dev_pass@localhost:5432/smart_office_e2e_kilavuz \
//     npx playwright test -c playwright.kilavuz.config.js
//   dropdb -h localhost -U aos smart_office_e2e_kilavuz
const path = require('node:path');
const { test, expect, ACCOUNTS, apiSession } = require('../support/fixtures');
const { OFFICE, displayCode, scanAttendance } = require('../support/attendance');
const env = require('../support/env');

const OUT = path.resolve(__dirname, '../../docs/kilavuz');
const shot = (page, name) => page.screenshot({ path: path.join(OUT, `${name}.jpg`), type: 'jpeg', quality: 80 });

// Uydurma adlar (Hafta 7 demosundakilerle aynı)
const NAMES = {
  ADMIN: ['Deniz', 'Yönetici'],
  RECEPTION: ['Selin', 'Yıldız'],
  DEPT_MANAGER: ['Can', 'Arslan'],
  EMPLOYEE: ['Elif', 'Kaya'],
};

// İstanbul saatiyle bugünden `days` gün sonra, "HH:mm"de; ISO (+03:00)
function istanbulAt(days, time) {
  const now = new Date(Date.now() + 3 * 3600 * 1000 + days * 86400 * 1000);
  return `${now.toISOString().slice(0, 10)}T${time}:00+03:00`;
}
const istanbulDay = (days) => istanbulAt(days, '00:00').slice(0, 10);

const list = (body) => (Array.isArray(body) ? body : body.data ?? body.items ?? []);

async function prepare(playwright) {
  const admin = await apiSession(playwright, ACCOUNTS.ADMIN);
  const users = {};
  for (const [role, [firstName, lastName]] of Object.entries(NAMES)) {
    const found = list(await admin.get(`/api/users?search=${encodeURIComponent(ACCOUNTS[role].email)}`))[0];
    await admin.patch(`/api/users/${found.id}`, { firstName, lastName });
    users[role] = found;
  }
  return { admin, users };
}

test('kılavuz görüntüleri (masaüstü)', async ({ page, browser, playwright, loginAs, pageAs }) => {
  test.skip(test.info().project.name !== 'masaustu', 'Masaüstü görüntüleri');
  const { admin, users } = await prepare(playwright);
  const employee = await apiSession(playwright, ACCOUNTS.EMPLOYEE);
  const reception = await apiSession(playwright, ACCOUNTS.RECEPTION);

  // 1.1 Giriş
  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'Giriş yap' })).toBeVisible();
  await shot(page, '01-giris');

  // Sentetik kayıtlar
  await employee.post('/api/visits', {
    visitorName: 'Deniz Örnekoğlu', visitorEmail: 'deniz@ornek.test', visitorCompany: 'Örnek Yazılım A.Ş.',
    hostId: users.EMPLOYEE.id, purpose: 'Proje toplantısı',
    scheduledStart: istanbulAt(1, '10:00'), scheduledEnd: istanbulAt(1, '11:00'),
  });
  await employee.post('/api/visits', {
    visitorName: 'Mert Denemeci', visitorEmail: 'mert@ornek.test', visitorCompany: 'Deneme Danışmanlık',
    hostId: users.EMPLOYEE.id, purpose: 'Sözleşme görüşmesi',
    scheduledStart: istanbulAt(2, '14:00'), scheduledEnd: istanbulAt(2, '15:30'),
  });
  const rooms = list(await employee.get('/api/resources'));
  const room = rooms.find((item) => item.type === 'ROOM');
  await employee.post('/api/reservations', {
    resourceId: room.id, startAt: istanbulAt(1, '13:00'), endAt: istanbulAt(1, '14:00'), title: 'Sprint planlama',
  });
  await employee.post('/api/leave-requests', {
    type: 'ANNUAL', startDate: istanbulDay(7), endDate: istanbulDay(9), description: 'Yıllık izin',
  });
  await reception.post('/api/parcels', {
    recipientId: users.EMPLOYEE.id, carrier: 'Örnek Kargo', trackingNumber: 'OK-000123', description: 'Küçük paket',
  });
  await reception.post('/api/reception/walk-ins', {
    visitorName: 'Arda Denemeci', hostId: users.EMPLOYEE.id, purpose: 'Teslimat görüşmesi',
    visitorCompany: 'Uydurma Lojistik', immediateCheckIn: true,
  });
  await employee.post('/api/data-requests', {
    type: 'ACCESS', description: 'Hakkımda tutulan verilerin bir kopyasını istiyorum.',
  });

  // 2. Çalışan: Kişisel menü
  const employeePage = await pageAs('EMPLOYEE', {
    goto: '/portal/attendance', contextOptions: { geolocation: OFFICE, permissions: ['geolocation'] },
  });
  await scanAttendance(employeePage, await displayCode(browser), 'Giriş için QR tara');
  await expect(employeePage.getByText(/İçeridesiniz/)).toBeVisible();
  await shot(employeePage, '02-devamim');
  for (const [route, name, text] of [
    ['/portal/invitations', '03-davetlerim', 'Deniz Örnekoğlu'],
    ['/portal/leave', '05-izin-taleplerim', 'Yıllık izin'],
    ['/portal/packages', '06-kargolarim', 'Örnek Kargo'],
    ['/portal/data-requests', '07-kvkk-taleplerim', 'Hakkımda tutulan'],
  ]) {
    await employeePage.goto(route);
    await expect(employeePage.getByText(text).first()).toBeVisible();
    await shot(employeePage, name);
  }

  await employeePage.goto('/portal/reservations');
  await employeePage.getByRole('tab', { name: 'Rezervasyonlarım' }).click();
  await expect(employeePage.getByText('Toplantı Odası').first()).toBeVisible();
  await shot(employeePage, '04-rezervasyon');

  // 3. Departman yöneticisi
  const managerPage = await pageAs('DEPT_MANAGER', { goto: '/manager/approvals' });
  await expect(managerPage.getByText('Elif Kaya').first()).toBeVisible();
  await shot(managerPage, '08-onay-bekleyenler');

  // 4. Resepsiyon
  const receptionPage = await pageAs('RECEPTION', { goto: '/reception' });
  await expect(receptionPage.getByText('Arda Denemeci')).toBeVisible();
  await shot(receptionPage, '09-bugunku-ziyaretler');
  await receptionPage.goto('/reception/walk-ins');
  await expect(receptionPage.getByRole('main')).toBeVisible();
  await shot(receptionPage, '10-davetsiz-kayit');
  await receptionPage.goto('/reception/packages');
  await expect(receptionPage.getByText('Örnek Kargo').first()).toBeVisible();
  await shot(receptionPage, '11-kargo');

  // 5. Admin
  await loginAs('ADMIN', { goto: '/admin' });
  await shot(page, '12-genel-bakis');
  await page.goto('/admin/reports');
  await expect(page.getByRole('main')).toBeVisible();
  await page.waitForLoadState('networkidle');
  await shot(page, '13-raporlar');
  await page.goto('/admin/data-requests');
  await expect(page.getByText('Elif Kaya').first()).toBeVisible();
  await shot(page, '14-kvkk-talepleri');

  // 5.7 Acil durum: başlatılır, liste görüntülenir, sonlandırılır.
  const active = await admin.get('/api/emergencies/active');
  if (active) await admin.post(`/api/emergencies/${active.id}/end`, { note: 'Kılavuz görüntüsü' });
  await admin.post('/api/emergencies', { note: 'Tatbikat: toplanma alanı otopark.' });
  await page.goto('/admin/emergency');
  await expect(page.getByRole('heading', { name: 'Acil durum sürüyor' })).toBeVisible();
  await expect(page.getByText('Arda Denemeci')).toBeVisible();
  await shot(page, '15-acil-durum');
  const now = await admin.get('/api/emergencies/active');
  await admin.post(`/api/emergencies/${now.id}/end`, { note: 'Tatbikat bitti.' });

  // 6. Kiosk
  const kiosk = await browser.newContext({ baseURL: env.BASE_URL, viewport: { width: 1280, height: 860 } });
  const kioskPage = await kiosk.newPage();
  await kioskPage.goto('/login');
  await kioskPage.evaluate((key) => localStorage.setItem('aos.kioskKey', key), env.KIOSK_KEY);
  await kioskPage.goto('/kiosk');
  await expect(kioskPage.getByRole('main')).toBeVisible();
  await kioskPage.waitForLoadState('networkidle');
  await shot(kioskPage, '16-kiosk');
  await kiosk.close();

  await Promise.all([admin.dispose(), employee.dispose(), reception.dispose()]);
});

test('kılavuz görüntüleri (telefon)', async ({ loginAs, page }) => {
  test.skip(test.info().project.name !== 'telefon', 'Telefon görüntüleri');
  await loginAs('RECEPTION', { goto: '/reception' });
  await expect(page.getByRole('navigation', { name: 'Hızlı erişim' })).toBeVisible();
  await expect(page.getByText('Arda Denemeci')).toBeVisible();
  await shot(page, '17-telefon-resepsiyon');
});
