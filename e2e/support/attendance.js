// Devam yardımcıları. Kod, girişteki kiosk ekranında (/kiosk/devam) gösterilen yenilenen QR'dır;
// çalışan uygulamada Devamım › QR tara ile okutur.
const env = require('./env');

// Ofis konumu (scripts/start-backend.js'teki OFFICE_LAT/LNG ile aynı; doğruluk sınırın altında).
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

module.exports = { OFFICE, displayCode, scanAttendance };
