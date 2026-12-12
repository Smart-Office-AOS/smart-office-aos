// H8-4 (#155): davet → QR → resepsiyonda giriş/çıkış; tekrar kullanılan ve iptal edilen QR.
const { test, expect, uniqueEmail, uniqueName, istanbulInput } = require('../support/fixtures');
const { waitForInvitationQrs } = require('../support/mail');

// Ev sahibi kendi Davetlerim ekranından davet oluşturur.
async function createInvitation(page, { visitorName, visitorEmail }) {
  await page.goto('/portal/invitations');
  await page.getByRole('button', { name: 'Yeni davet' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Yeni davet' });
  await dialog.getByLabel('Ziyaretçi adı').fill(visitorName);
  await dialog.getByLabel('E-posta').fill(visitorEmail);
  await dialog.getByLabel('Şirket').fill('Örnek Teknoloji A.Ş.');
  await dialog.getByLabel('Ziyaret amacı').fill('Proje toplantısı');
  // QR kodları başlangıçtan 30 dakika önce açılır; ziyaret 10 dakika sonra başlar.
  await dialog.getByLabel('Başlangıç').fill(istanbulInput(10));
  await dialog.getByLabel('Bitiş').fill(istanbulInput(70));
  await dialog.getByRole('button', { name: 'Davet gönder' }).click();
  await expect(dialog).toBeHidden();
}

async function scan(page, type, code) {
  await page.goto('/reception/scan');
  await page.getByRole('radio', { name: type }).check({ force: true });
  await page.getByLabel('QR kodu').fill(code);
  await page.getByRole('button', { name: `${type} kaydet` }).click();
}

test('davetli ziyaretçi: QR ile giriş ve çıkış; aynı QR ikinci kez reddedilir; ev sahibine bildirim', async ({ createUser, pageAs }) => {
  const host = await createUser({ firstName: uniqueName('Evsahibi') });
  const hostPage = await pageAs({ email: host.email, password: host.password, home: '/portal/invitations' });
  const visitorName = `${uniqueName('Ziyaretçi')} Deneme`;
  const visitorEmail = uniqueEmail('ziyaretci');
  await createInvitation(hostPage, { visitorName, visitorEmail });
  await expect(hostPage.getByText(visitorName).first()).toBeVisible();

  const qr = await waitForInvitationQrs(hostPage.request, { to: visitorEmail });
  const reception = await pageAs('RECEPTION');

  await scan(reception, 'Giriş', qr.checkIn);
  await expect(reception.getByText('Giriş kaydedildi')).toBeVisible();
  await expect(reception.getByText(visitorName)).toBeVisible();

  // Aynı giriş kodu ikinci kez kullanılamaz.
  await scan(reception, 'Giriş', qr.checkIn);
  await expect(reception.getByRole('alert')).toContainText('QR kodu daha önce kullanılmış');

  // Bugünkü ziyaretlerde içeride görünür.
  await reception.goto('/reception');
  await reception.getByPlaceholder('Ziyaretçi, şirket veya ev sahibi ara').fill(visitorName);
  await expect(reception.getByText('İçeride').first()).toBeVisible();

  await scan(reception, 'Çıkış', qr.checkOut);
  await expect(reception.getByText('Çıkış kaydedildi')).toBeVisible();

  await hostPage.goto('/portal/notifications');
  await expect(hostPage.getByText('Ziyaretçiniz geldi').first()).toBeVisible();
});

test('iptal edilen davetin QR kodu resepsiyonda reddedilir', async ({ createUser, pageAs }) => {
  const host = await createUser({ firstName: uniqueName('Evsahibi') });
  const hostPage = await pageAs({ email: host.email, password: host.password, home: '/portal/invitations' });
  const visitorName = `${uniqueName('Ziyaretçi')} İptal`;
  const visitorEmail = uniqueEmail('iptal');
  await createInvitation(hostPage, { visitorName, visitorEmail });
  const qr = await waitForInvitationQrs(hostPage.request, { to: visitorEmail });

  // Telefonda kart, masaüstünde tablo satırı: ziyaretçinin adını taşıyan öğe içinde aranır.
  const item = hostPage.locator('tr, li, article').filter({ hasText: visitorName }).first();
  await item.getByRole('button', { name: 'İptal et' }).click();
  const confirm = hostPage.getByRole('dialog', { name: 'Ziyareti iptal et' });
  await confirm.getByRole('button', { name: 'İptal et' }).click();
  await expect(hostPage.getByText(`${visitorName} ziyareti iptal edildi.`)).toBeVisible();

  const reception = await pageAs('RECEPTION');
  await scan(reception, 'Giriş', qr.checkIn);
  await expect(reception.getByRole('alert')).toContainText('QR kodu iptal edilmiş');
});
