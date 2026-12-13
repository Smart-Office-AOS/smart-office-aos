// H8-4 (#155): kiosk (davetli QR sorgusu, davetsiz kayıt) ve resepsiyonun davetsiz kaydı.
const { test, expect, uniqueEmail, uniqueName, istanbulInput } = require('../support/fixtures');
const { waitForInvitationQrs } = require('../support/mail');
const env = require('../support/env');

async function openKiosk(page) {
  await page.goto('/login');
  await page.evaluate((key) => localStorage.setItem('aos.kioskKey', key), env.KIOSK_KEY);
  await page.goto('/kiosk');
  await expect(page.getByRole('heading', { name: 'Hoş geldiniz' })).toBeVisible();
}

// Resepsiyonun manuel girişi (davetsiz kayıtta QR yok).
async function manualCheckIn(reception, visitorName) {
  await reception.goto('/reception');
  await reception.getByPlaceholder('Ziyaretçi, şirket veya ev sahibi ara').fill(visitorName);
  await reception.getByRole('button', { name: `${visitorName} için giriş` }).click();
  const dialog = reception.getByRole('dialog', { name: 'Manuel işlem' });
  await dialog.getByLabel(/^Gerekçe/).fill('Kiosk kaydı, kimliği resepsiyonda kontrol edildi.');
  await dialog.getByRole('checkbox', { name: 'Kimlik kontrolü yapıldı' }).check();
  await dialog.getByRole('button', { name: 'Giriş kaydet' }).click();
  await expect(reception.getByText(`${visitorName}: giriş manuel olarak kaydedildi.`)).toBeVisible();
}

test.describe('kiosk', () => {
  // Kiosk ofis girişindeki tablette çalışır; telefon görünümünde sınanmaz.
  test.skip(({ isMobile }) => isMobile, 'Kiosk yalnızca masaüstü/tablet');

  test('davetli ziyaretçi QR ile kendini bulur; sorgu QR kodunu tüketmez', async ({ page, createUser, pageAs }) => {
    const host = await createUser({ firstName: uniqueName('Evsahibi') });
    const hostPage = await pageAs({ email: host.email, password: host.password, home: '/portal/invitations' });
    const visitorEmail = uniqueEmail('kiosk');
    await hostPage.goto('/portal/invitations');
    await hostPage.getByRole('button', { name: 'Yeni davet' }).first().click();
    const dialog = hostPage.getByRole('dialog', { name: 'Yeni davet' });
    await dialog.getByLabel('Ziyaretçi adı').fill('Kiosk Davetli');
    await dialog.getByLabel('E-posta').fill(visitorEmail);
    await dialog.getByLabel('Ziyaret amacı').fill('Görüşme');
    await dialog.getByLabel('Başlangıç').fill(istanbulInput(10));
    await dialog.getByLabel('Bitiş').fill(istanbulInput(70));
    await dialog.getByRole('button', { name: 'Davet gönder' }).click();
    await expect(dialog).toBeHidden();
    const qr = await waitForInvitationQrs(hostPage.request, { to: visitorEmail });

    await openKiosk(page);
    await page.getByRole('button', { name: /Davetim var/ }).click();
    await page.getByLabel('Davet QR kodu').fill('uydurma-kod');
    await page.getByRole('button', { name: 'Gönder' }).click();
    await expect(page.getByRole('alert')).toContainText('Davet bulunamadı');

    await page.getByLabel('Davet QR kodu').fill(qr.checkIn);
    await page.getByRole('button', { name: 'Gönder' }).click();
    await expect(page.getByRole('heading', { name: /Hoş geldiniz, Kiosk D\./ })).toBeVisible();

    // Aynı kod resepsiyonda hâlâ girişte kullanılabilir.
    const reception = await pageAs('RECEPTION', { goto: '/reception/scan' });
    await reception.getByLabel('QR kodu').fill(qr.checkIn);
    await reception.getByRole('button', { name: 'Giriş kaydet' }).click();
    await expect(reception.getByText('Giriş kaydedildi')).toBeVisible();
  });

  test('davetsiz kayıt iki onay olmadan tamamlanmaz; resepsiyon manuel girişle içeri alır, ev sahibine bildirim', async ({ page, createUser, pageAs }) => {
    const hostFirst = uniqueName('Evsahibi');
    const host = await createUser({ firstName: hostFirst, lastName: 'Kiosk' });
    const visitorName = `${uniqueName('Misafir')} Kiosk`;

    await openKiosk(page);
    await page.getByRole('button', { name: /Davetim yok/ }).click();
    await page.getByLabel(/^Ad soyad/).fill(visitorName);
    await page.getByLabel(/^Ziyaret amacı/).fill('Teslimat görüşmesi');
    await page.getByRole('button', { name: 'Devam' }).click();

    await page.getByLabel('Ziyaret ettiğiniz kişinin adı').fill(hostFirst);
    await page.getByRole('button', { name: new RegExp(hostFirst) }).click();

    // Metinlerin başlığı seed'deki sürümden gelir; bölge adıyla bulunur.
    const kvkk = page.getByRole('region', { name: /Aydınlatma Metni/ }).getByRole('checkbox');
    const isg = page.getByRole('region', { name: /İş Sağlığı ve Güvenliği/ }).getByRole('checkbox');
    const next = page.getByRole('button', { name: 'Devam' });
    await expect(next).toBeDisabled();
    await kvkk.check();
    await expect(next).toBeDisabled();
    await isg.check();
    await next.click();
    await page.getByRole('button', { name: 'Kaydı tamamla' }).click();
    await expect(page.getByRole('heading', { name: 'Kaydınız alındı' })).toBeVisible();

    const reception = await pageAs('RECEPTION');
    await manualCheckIn(reception, visitorName);

    const hostPage = await pageAs({ email: host.email, password: host.password, home: '/portal/invitations' }, { goto: '/portal/notifications' });
    await expect(hostPage.getByText('Davetsiz ziyaretçiniz var').first()).toBeVisible();
  });
});

test('resepsiyon davetsiz ziyaretçiyi kaydeder ve doğrudan içeri alır', async ({ createUser, pageAs }) => {
  const hostFirst = uniqueName('Evsahibi');
  await createUser({ firstName: hostFirst, lastName: 'Resepsiyon' });
  const visitorName = `${uniqueName('Misafir')} Resepsiyon`;

  const reception = await pageAs('RECEPTION', { goto: '/reception/walk-ins' });
  const form = reception.getByRole('form', { name: 'Davetsiz ziyaretçi kaydı' });
  await form.getByLabel(/^Ad soyad/).fill(visitorName);
  await form.getByLabel(/^Şirket/).fill('Örnek Lojistik');
  await form.getByPlaceholder('Çalışan adıyla arayın').fill(hostFirst);
  await form.getByRole('button', { name: new RegExp(hostFirst) }).click();
  await form.getByLabel(/^Ziyaret amacı/).fill('Teslimat');
  await expect(form.getByRole('checkbox', { name: 'Doğrudan giriş yap' })).toBeChecked();
  await form.getByRole('button', { name: 'Kaydet ve giriş yap' }).click();
  await expect(reception.getByText(`${visitorName} kaydedildi ve girişi yapıldı.`)).toBeVisible();

  await reception.goto('/reception');
  await reception.getByPlaceholder('Ziyaretçi, şirket veya ev sahibi ara').fill(visitorName);
  await expect(reception.getByRole('button', { name: `${visitorName} için çıkış` })).toBeVisible();
});
