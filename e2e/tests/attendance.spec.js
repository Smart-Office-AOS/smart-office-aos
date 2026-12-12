// H8-4 (#155): çalışan devamı. Kod, girişteki kiosk ekranında (/kiosk/devam) gösterilen
// yenilenen QR'dır; çalışan uygulamada Devamım › QR tara ile okutur.
const { test, expect, uniqueName } = require('../support/fixtures');
const env = require('../support/env');

const OFFICE = { latitude: 41.037, longitude: 28.985, accuracy: 20 };

async function displayCode(browser) {
  const ctx = await browser.newContext({ baseURL: env.BASE_URL });
  const page = await ctx.newPage();
  await page.goto('/login');
  await page.evaluate((key) => localStorage.setItem('aos.kioskKey', key), env.KIOSK_KEY);
  await page.goto('/kiosk/devam');
  const code = await page.getByRole('code').innerText();
  await ctx.close();
  return code.trim();
}

async function scanAttendance(page, code, buttonName) {
  await page.getByRole('button', { name: buttonName }).click();
  await page.getByLabel(/Devam QR kodu|kodu yapıştırın/).fill(code);
  await page.getByRole('button', { name: 'Gönder' }).click();
}

test('konumla giriş kaydedilir; hemen ikinci tarama çıkış sayılmaz', async ({ browser, createUser, pageAs }) => {
  const employee = await createUser();
  const page = await pageAs(
    { email: employee.email, password: employee.password, home: '/portal' },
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
    { email: employee.email, password: employee.password, home: '/portal' },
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
    { email: employee.email, password: employee.password, home: '/portal' },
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
