// H8-4 (#155): çalışan devamı (giriş, tekrar tarama koruması, çıkış, konumsuz kaydın incelemesi).
const { test, expect, uniqueName } = require('../support/fixtures');
const { OFFICE, displayCode, scanAttendance } = require('../support/attendance');

test('konumla giriş kaydedilir; hemen ikinci tarama çıkış sayılmaz', async ({ browser, createUser, pageAs }) => {
  const employee = await createUser();
  const page = await pageAs(
    { email: employee.email, password: employee.password, home: '/portal/invitations' },
    { goto: '/portal/attendance', contextOptions: { geolocation: OFFICE, permissions: ['geolocation'] } },
  );
  await scanAttendance(page, await displayCode(browser), 'Giriş için QR tara');
  await expect(page.getByText(/Giriş kaydedildi/)).toBeVisible();
  await expect(page.getByText(/İçeridesiniz/)).toBeVisible();

  await scanAttendance(page, await displayCode(browser), 'Çıkış için QR tara');
  await expect(page.getByText('Girişiniz az önce kaydedildi.')).toBeVisible();
});

test('çıkış: girişten bir dakika sonra çıkış kaydedilir', async ({ browser, createUser, pageAs, isMobile }) => {
  // İki tarama arasında en az 60 sn olmalı (kodda sabit); süreyi bir kez beklemek için yalnızca masaüstünde.
  test.skip(isMobile, 'Bekleme süresi uzun; telefon görünümü giriş testinde sınanıyor');
  test.setTimeout(120_000);
  const employee = await createUser();
  const page = await pageAs(
    { email: employee.email, password: employee.password, home: '/portal/invitations' },
    { goto: '/portal/attendance', contextOptions: { geolocation: OFFICE, permissions: ['geolocation'] } },
  );
  await scanAttendance(page, await displayCode(browser), 'Giriş için QR tara');
  await expect(page.getByText(/Giriş kaydedildi/)).toBeVisible();

  await page.waitForTimeout(61_000);
  await scanAttendance(page, await displayCode(browser), 'Çıkış için QR tara');
  await expect(page.getByText(/Çıkış kaydedildi/)).toBeVisible();
});

test('konum izni yoksa kayıt incelemeye düşer; resepsiyon onaylar', async ({ browser, createUser, pageAs }) => {
  const lastName = uniqueName('Konumsuz');
  const employee = await createUser({ lastName });
  const page = await pageAs(
    { email: employee.email, password: employee.password, home: '/portal/invitations' },
    { goto: '/portal/attendance', contextOptions: { permissions: [] } },
  );
  await scanAttendance(page, await displayCode(browser), 'Giriş için QR tara');
  await expect(page.getByText(/Giriş kaydedildi/)).toBeVisible();
  await expect(page.getByText(/resepsiyon incelemesine/)).toBeVisible();

  const reception = await pageAs('RECEPTION', { goto: '/reception/attendance-reviews' });
  const row = reception.locator('tr, li, article').filter({ hasText: lastName }).first();
  await row.getByRole('button', { name: 'Onayla' }).click();
  await reception.getByRole('dialog').getByRole('button', { name: 'Onayla' }).click();
  await expect(reception.getByText('Kayıt onaylandı.')).toBeVisible();
});
