// H8-5 (#156): acil durum. ADMIN başlatır, liste o anda içeride görünen kişilerden oluşur;
// ADMIN ve resepsiyon kişi işaretler, ADMIN sonlandırır ve olay raporunu (PDF) indirir.
// Aynı anda tek açık olay olabildiği için açık olay testin başında ve sonunda API ile kapatılır.
const fs = require('node:fs/promises');
const { test, expect, ACCOUNTS, uniqueName, istanbulInput, apiSession } = require('../support/fixtures');
const { expectAuditEntry } = require('../support/audit');

async function endActive(admin) {
  const active = await admin.get('/api/emergencies/active');
  if (active) await admin.post(`/api/emergencies/${active.id}/end`, { note: 'E2E temizliği' });
}

let admin;
test.beforeEach(async ({ playwright }) => {
  admin = await apiSession(playwright, ACCOUNTS.ADMIN);
  await endActive(admin);
});
test.afterEach(async () => {
  await endActive(admin);
  await admin.dispose();
});

async function findPerson(page, name) {
  await page.getByPlaceholder('Ad, departman, şirket ya da ev sahibi').fill(name);
  return page.getByRole('group', { name: `${name} için durum` });
}

test('acil durum: başlat, ikinci başlatma engellenir, işaretle, sonlandır, PDF raporu indir', async ({ page, loginAs, pageAs, createUser, playwright }) => {
  const since = istanbulInput(-1);
  // Liste olay başladığı andaki girişlerden oluşur: önce adı benzersiz bir ziyaretçi içeri alınır.
  const host = await createUser({ firstName: uniqueName('Evsahibi') });
  const visitorName = `${uniqueName('Tahliye')} Ziyaretçi`;
  const reception = await apiSession(playwright, ACCOUNTS.RECEPTION);
  await reception.post('/api/reception/walk-ins', {
    visitorName, hostId: host.id, purpose: 'Toplantı', visitorCompany: 'Örnek AŞ', immediateCheckIn: true,
  });
  await reception.dispose();

  await loginAs('ADMIN', { goto: '/admin/emergency' });
  await page.getByRole('button', { name: 'Acil durum başlat' }).click();
  const startDialog = page.getByRole('dialog', { name: 'Acil durum başlatılsın mı?' });
  await startDialog.getByLabel('Not').fill('Tatbikat: toplanma alanı otopark.');
  await startDialog.getByRole('button', { name: 'Acil durumu başlat' }).click();
  await expect(page.getByText(/Acil durum başlatıldı; listede \d+ kişi var\./)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Acil durum sürüyor' })).toBeVisible();

  // Açık olay varken ikinci başlatma reddedilir (ekranda düğme de görünmez).
  await expect(page.getByRole('button', { name: 'Acil durum başlat' })).toHaveCount(0);
  const second = await admin.raw('POST', '/api/emergencies', {});
  expect(second.status()).toBe(409);
  expect((await second.json()).code).toBe('EMERGENCY_ALREADY_ACTIVE');

  // ADMIN işaretler.
  const adminGroup = await findPerson(page, visitorName);
  await adminGroup.getByRole('button', { name: 'Kontrol edildi' }).click();
  await expect(adminGroup.getByRole('button', { name: 'Kontrol edildi' })).toHaveAttribute('aria-pressed', 'true');

  // Resepsiyon kendi ekranında aynı kişiyi tahliye edildi olarak işaretler; sonlandırma düğmesi yok.
  const receptionPage = await pageAs('RECEPTION', { goto: '/reception/emergency' });
  await expect(receptionPage.getByRole('heading', { name: 'Acil durum sürüyor' })).toBeVisible();
  await expect(receptionPage.getByRole('button', { name: 'Olayı sonlandır' })).toHaveCount(0);
  const receptionGroup = await findPerson(receptionPage, visitorName);
  await expect(receptionGroup.getByRole('button', { name: 'Kontrol edildi' })).toHaveAttribute('aria-pressed', 'true');
  await receptionGroup.getByRole('button', { name: 'Tahliye edildi' }).click();
  await expect(receptionGroup.getByRole('button', { name: 'Tahliye edildi' })).toHaveAttribute('aria-pressed', 'true');

  // ADMIN sonlandırır; olay geçmişte görünür ve rapor indirilir.
  await page.getByRole('button', { name: 'Olayı sonlandır' }).click();
  const endDialog = page.getByRole('dialog', { name: 'Olay sonlandırılsın mı?' });
  await endDialog.getByRole('button', { name: 'Olayı sonlandır' }).click();
  await expect(page.getByText('Acil durum sonlandırıldı. Olay raporu geçmiş listesinden indirilebilir.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Acil durum başlat' })).toBeVisible();

  const history = page.getByRole('region', { name: 'Geçmiş olaylar' });
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    history.getByRole('button', { name: 'PDF' }).first().click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^acil-durum-\d{4}-\d{2}-\d{2}\.pdf$/);
  const pdf = await fs.readFile(await download.path());
  expect(pdf.subarray(0, 4).toString()).toBe('%PDF');

  // #176: telefonda geçmiş tablosu kart görünümündedir, yatay kaydırma gerekmez.
  if (test.info().project.name === 'telefon') {
    const overflow = await history.locator('.table-wrap').evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  }

  await expectAuditEntry(page, { action: 'EMERGENCY_STARTED', since, label: 'Acil durum başlatıldı' });
  await expectAuditEntry(page, { action: 'EMERGENCY_PERSON_MARKED', since, label: 'Tahliye durumu işaretlendi' });
  await expectAuditEntry(page, { action: 'EMERGENCY_ENDED', since, label: 'Acil durum sonlandırıldı' });
});
