// H8-3 (#154): giriş, oturum ve hesap güvenliği akışları.
// Kural: seed hesaplarıyla hatalı giriş yapılmaz (kilitlenirler); bu testler createUser kullanır.
const { test, expect } = require('../support/fixtures');
const { waitForLink } = require('../support/mail');

// Rol ile aranır: sayfa geçişi sırasında önceki sayfanın "E-posta …" başlıklı kartı etiketle eşleşebiliyor.
async function fillLogin(page, email, password) {
  await page.getByRole('textbox', { name: 'E-posta' }).fill(email);
  await page.locator('#password').fill(password);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
}

test('hatalı parolada genel hata mesajı gösterilir, hangi alanın yanlış olduğu söylenmez', async ({ page, createUser }) => {
  const user = await createUser();
  await page.goto('/login');
  await fillLogin(page, user.email, 'YanlisParola!1');
  await expect(page.getByRole('alert')).toContainText('E-posta veya şifre hatalı.');
  await expect(page).toHaveURL(/\/login/);
});

test('5. hatalı denemede hesap kilitlenir; kilitliyken doğru parola da reddedilir', async ({ page, createUser }) => {
  const user = await createUser();
  await page.goto('/login');
  for (let i = 0; i < 4; i += 1) {
    await fillLogin(page, user.email, `YanlisParola!${i}`);
    await expect(page.getByRole('alert')).toContainText('E-posta veya şifre hatalı.');
  }
  await fillLogin(page, user.email, 'YanlisParola!4');
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('Giriş geçici olarak engellendi');
  await expect(alert).toContainText('Kalan süre');
  // Geri sayım bitene kadar form gönderilemez.
  await expect(page.getByRole('button', { name: 'Giriş yap' })).toBeDisabled();

  // Kilitliyken doğru parola da kabul edilmez (form kapalı olduğu için API ile denenir).
  const res = await page.request.post('/api/auth/login', { data: { email: user.email, password: user.password } });
  expect(res.status()).toBe(429);
});

test('rolün yetkisi olmayan sayfa adresle açılınca yetkisiz ekranı görünür', async ({ page, loginAs }) => {
  await loginAs('EMPLOYEE');
  await page.goto('/admin/users');
  await expect(page.getByText('Bu sayfaya erişim yetkiniz yok')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Kullanıcılar', exact: true })).toHaveCount(0);
});

test('çıkıştan sonra geri tuşu korumalı sayfaya döndürmez', async ({ page, loginAs }) => {
  await loginAs('EMPLOYEE');
  // Uygulama içinden bir sayfaya geçilir; geri tuşu bu sayfaya dönmeye çalışacak.
  await page.getByRole('link', { name: 'İzin taleplerim', includeHidden: true }).first().evaluate((a) => a.click());
  await expect(page).toHaveURL(/\/portal\/leave$/);
  await page.getByRole('button', { name: /^Hesap menüsü/ }).click();
  await page.getByRole('button', { name: 'Çıkış yap' }).click();
  await expect(page).toHaveURL(/\/login/);

  await page.goBack();
  await expect(page).toHaveURL(/\/login/);
  await page.goto('/portal/leave');
  await expect(page).toHaveURL(/\/login/);
});

test('doğrulanmamış hesap giriş yapamaz; e-postadaki bağlantı açılınca girebilir', async ({ page, createUser, request }) => {
  const user = await createUser({ verify: false });
  await page.goto('/login');
  await fillLogin(page, user.email, user.password);
  await expect(page.getByRole('alert')).toContainText('E-posta adresiniz doğrulanmamış');

  const link = await waitForLink(request, { to: user.email, pathPart: '/verify-email' });
  await page.goto(new URL(link).pathname + new URL(link).search);
  await expect(page.getByText('E-posta adresiniz doğrulandı. Artık giriş yapabilirsiniz.')).toBeVisible();
  await page.getByRole('link', { name: 'Giriş sayfasına git' }).click();

  await fillLogin(page, user.email, user.password);
  await expect(page).toHaveURL(/\/portal\/invitations$/);
});

test('parola sıfırlama: bağlantı tek kullanımlık, eski parola ve açık oturumlar geçersiz olur', async ({ page, browser, createUser, request, loginAs }) => {
  const user = await createUser();

  // Başka bir tarayıcıda açık kalan oturum, sıfırlamadan sonra kapanmalı.
  const other = await browser.newContext();
  const otherPage = await other.newPage();
  await otherPage.request.post(`${test.info().project.use.baseURL}/api/auth/login`, { data: { email: user.email, password: user.password } });
  await otherPage.goto(`${test.info().project.use.baseURL}/portal`);
  // "/portal" oturum açık kullanıcıyı ana sayfasına (çalışanda Davetlerim) yönlendirir; oturum
  // kapalı olsaydı /login'e giderdi. Ara adres (/portal) beklenirse yönlendirme hızına göre test kırılır.
  await expect(otherPage).toHaveURL(/\/portal\/invitations$/);

  const requestedAt = Date.now() - 1000;
  await page.goto('/login');
  await page.getByRole('link', { name: 'Parolamı unuttum' }).click();
  await expect(page.getByRole('heading', { name: 'Parolamı unuttum' })).toBeVisible();
  await page.getByRole('textbox', { name: 'E-posta' }).fill(user.email);
  await page.getByRole('button', { name: 'Sıfırlama bağlantısı gönder' }).click();
  await expect(page.getByText('Bağlantı 30 dakika geçerlidir.', { exact: false })).toBeVisible();

  const link = await waitForLink(request, { to: user.email, pathPart: '/reset-password', after: requestedAt });
  const path = new URL(link).pathname + new URL(link).search;
  await page.goto(path);
  const newPassword = 'YeniParola!2026x';
  await page.locator('#reset-password').fill(newPassword);
  await page.locator('#reset-confirm').fill(newPassword);
  await page.getByRole('button', { name: 'Parolayı değiştir' }).click();
  await expect(page.getByRole('heading', { name: 'Parolanız değiştirildi' })).toBeVisible();

  // Açık oturum kapandı: sayfa yenilenince girişe düşer.
  await otherPage.reload();
  await expect(otherPage).toHaveURL(/\/login/);
  await other.close();

  // Aynı bağlantı ikinci kez kullanılamaz.
  await page.goto(path);
  await page.locator('#reset-password').fill('BaskaParola!2026');
  await page.locator('#reset-confirm').fill('BaskaParola!2026');
  await page.getByRole('button', { name: 'Parolayı değiştir' }).click();
  await expect(page.getByRole('alert')).toContainText('Bağlantı geçersiz');
  await expect(page.getByRole('link', { name: 'Yeni bağlantı iste' })).toBeVisible();

  // Eski parola reddedilir, yenisiyle girilir.
  await page.goto('/login');
  await fillLogin(page, user.email, user.password);
  await expect(page.getByRole('alert')).toContainText('E-posta veya şifre hatalı.');
  await loginAs({ email: user.email, password: newPassword, home: '/portal/invitations' });
  await expect(page).toHaveURL(/\/portal\/invitations$/);
});
