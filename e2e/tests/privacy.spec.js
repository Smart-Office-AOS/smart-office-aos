// H8-5 (#156): KVKK talepleri. Çalışan kendi adına, resepsiyon ziyaretçi adına talep açar;
// ADMIN onaylar ya da reddeder (ret gerekçesi zorunlu); erişim dökümü indirilir; silme
// onayından sonra ziyaretçi anonim görünür.
const fs = require('node:fs/promises');
const { test, expect, ACCOUNTS, uniqueName, istanbulInput, apiSession } = require('../support/fixtures');
const { expectAuditEntry } = require('../support/audit');

// ADMIN'in bekleyen listesi son karar tarihine göre eskiden yeniye ve 20'şer sıralanır.
// Yarıda kalmış bir çalıştırmanın talepleri yeni talebi ilk sayfadan itmesin diye testin
// başında bekleyen talepler reddedilir (yalnızca E2E veritabanında çalışır).
test.beforeEach(async ({ playwright }) => {
  const admin = await apiSession(playwright, ACCOUNTS.ADMIN);
  const pending = await admin.get('/api/data-requests?status=PENDING&limit=100');
  for (const request of pending) {
    await admin.post(`/api/data-requests/${request.id}/decide`, { decision: 'REJECTED', note: 'E2E temizliği' });
  }
  await admin.dispose();
});

async function readDownload(download) {
  return fs.readFile(await download.path(), 'utf8');
}

test('çalışanın erişim talebi onaylanır ve dökümü indirilir; düzeltme talebi gerekçeyle reddedilir', async ({ page, loginAs, pageAs, createUser }) => {
  const since = istanbulInput(-1);
  const lastName = uniqueName('Kvkk');
  const employee = await createUser({ lastName });
  const employeePage = await pageAs({ email: employee.email, password: employee.password, home: '/portal/invitations' }, { goto: '/portal/data-requests' });

  async function openRequest(typeLabel, description) {
    await employeePage.getByRole('button', { name: 'Yeni talep' }).click();
    const dialog = employeePage.getByRole('dialog', { name: 'Yeni KVKK talebi' });
    await dialog.getByLabel(/^Talep türü/).selectOption({ label: typeLabel });
    await dialog.getByLabel(/^Açıklama/).fill(description);
    await dialog.getByRole('button', { name: 'Talebi gönder' }).click();
    await expect(dialog).toBeHidden();
  }
  await openRequest('Erişim', 'Hakkımda tutulan verilerin bir kopyasını istiyorum.');
  await openRequest('Düzeltme', 'Telefon numaram yanlış kayıtlı, düzeltilmesini istiyorum.');
  const list = employeePage.getByRole('region', { name: 'KVKK talepleri' });
  await expect(list.getByText('Erişim talebi')).toBeVisible();
  await expect(list.getByText('Düzeltme talebi')).toBeVisible();

  await loginAs('ADMIN', { goto: '/admin/data-requests' });
  const rows = page.getByRole('region', { name: 'KVKK talepleri' }).locator('tbody tr').filter({ hasText: lastName });
  await rows.filter({ hasText: 'Erişim' }).getByRole('button', { name: 'Karar ver' }).click();
  const accessDialog = page.getByRole('dialog', { name: 'Erişim talebi' });
  const [adminDownload] = await Promise.all([
    page.waitForEvent('download'),
    accessDialog.getByRole('button', { name: 'Onayla' }).click(),
  ]);
  await expect(page.getByText('Talep onaylandı; veri dökümü indirildi.')).toBeVisible();
  expect(adminDownload.suggestedFilename()).toMatch(/^kvkk-veri-dokumu-[0-9a-f]{8}\.json$/);
  expect(await readDownload(adminDownload)).toContain(employee.email);

  await rows.filter({ hasText: 'Düzeltme' }).getByRole('button', { name: 'Karar ver' }).click();
  const fixDialog = page.getByRole('dialog', { name: 'Düzeltme talebi' });
  await fixDialog.getByRole('button', { name: 'Reddet' }).click();
  await expect(fixDialog.getByText('Ret için gerekçe yazın.')).toBeVisible();
  await fixDialog.getByLabel('Not').fill('Numara kayıtlarımızda doğru görünüyor; kimlik doğrulaması için resepsiyona başvurun.');
  await fixDialog.getByRole('button', { name: 'Reddet' }).click();
  await expect(page.getByText('Talep reddedildi; talep sahibine bildirildi.')).toBeVisible();
  await expect(rows).toHaveCount(0);

  // Çalışan kendi ekranından dökümü indirir ve ret notunu görür.
  await employeePage.reload();
  await expect(list.getByText(/Yönetici notu: Numara kayıtlarımızda/)).toBeVisible();
  const [ownDownload] = await Promise.all([
    employeePage.waitForEvent('download'),
    list.getByRole('button', { name: 'Verilerimi indir' }).click(),
  ]);
  expect(await readDownload(ownDownload)).toContain(employee.email);

  await expectAuditEntry(page, { action: 'DATA_REQUEST_CREATED', since, label: 'KVKK talebi oluşturuldu', text: 'Erişim · Çalışan' });
  await expectAuditEntry(page, { action: 'DATA_REQUEST_DECIDED', since, label: 'KVKK talebi karara bağlandı', text: 'Erişim · Çalışan' });
  await expectAuditEntry(page, { action: 'DATA_REQUEST_DECIDED', since, label: 'KVKK talebi karara bağlandı', text: 'Düzeltme · Çalışan' });
});

test('resepsiyon ziyaretçi adına silme talebi açar; onaydan sonra ziyaretçi anonim görünür', async ({ page, loginAs, pageAs, createUser, playwright }) => {
  const since = istanbulInput(-1);
  const host = await createUser({ firstName: uniqueName('Evsahibi') });
  const visitorName = `${uniqueName('Silinecek')} Ziyaretçi`;
  const company = `${uniqueName('Firma')} Ltd`;
  const reception = await apiSession(playwright, ACCOUNTS.RECEPTION);
  // Açık (planlı ya da süren) ziyareti olan ziyaretçinin silme talebi onaylanamaz: ziyaret kapatılır.
  const { visit } = await reception.post('/api/reception/walk-ins', {
    visitorName, visitorCompany: company, hostId: host.id, purpose: 'Görüşme', immediateCheckIn: true,
  });
  await reception.post('/api/reception/manual', { visitId: visit.id, action: 'CHECK_OUT', reason: 'Görüşme bitti, ziyaretçi ayrıldı.' });
  await reception.dispose();

  const receptionPage = await pageAs('RECEPTION', { goto: '/reception/data-requests' });
  const search = receptionPage.getByPlaceholder('Ad, e-posta ya da şirket');
  await search.fill(visitorName);
  const result = receptionPage.getByRole('region', { name: 'Ziyaretçi ara' }).getByRole('listitem').filter({ hasText: visitorName });
  await result.getByRole('button', { name: 'Talep aç' }).click();
  const dialog = receptionPage.getByRole('dialog', { name: 'Ziyaretçi adına KVKK talebi' });
  await dialog.getByLabel(/^Talep türü/).selectOption({ label: 'Silme' });
  await dialog.getByLabel(/^Açıklama/).fill('Ziyaretçi kimliğini göstererek verilerinin silinmesini istedi.');
  await dialog.getByRole('button', { name: 'Talebi gönder' }).click();
  await expect(receptionPage.getByText('Talep yöneticiye gönderildi.')).toBeVisible();
  await expect(receptionPage.getByText(`${visitorName} · Silme`)).toBeVisible();

  await loginAs('ADMIN', { goto: '/admin/data-requests' });
  const row = page.getByRole('region', { name: 'KVKK talepleri' }).locator('tbody tr').filter({ hasText: visitorName });
  await row.getByRole('button', { name: 'Karar ver' }).click();
  const decision = page.getByRole('dialog', { name: 'Silme talebi' });
  await expect(decision.getByText(/anonimleştirilir/)).toBeVisible();
  await decision.getByRole('button', { name: 'Onayla' }).click();
  await expect(page.getByText('Talep onaylandı; talep sahibine bildirildi.')).toBeVisible();

  // Arama artık bulmaz; bugünkü ziyaretlerde kayıt anonim adla kalır.
  await receptionPage.reload();
  await search.fill(visitorName);
  await expect(receptionPage.getByText('Ziyaretçi bulunamadı')).toBeVisible();
  await receptionPage.goto('/reception');
  await receptionPage.getByPlaceholder('Ziyaretçi, şirket veya ev sahibi ara').fill(company);
  const visits = receptionPage.getByRole('main');
  await expect(visits.getByText('Anonim ziyaretçi').first()).toBeVisible();
  await expect(visits.getByText(visitorName)).toHaveCount(0);

  await expectAuditEntry(page, { action: 'DATA_REQUEST_DECIDED', since, label: 'KVKK talebi karara bağlandı', text: 'Silme · Ziyaretçi' });
});
