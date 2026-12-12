// H8-1 örnek testleri: altyapının uçtan uca çalıştığını gösterir.
// Akış testleri H8-3, H8-4 ve H8-5'te ayrı dosyalarda yazılır.
const { test, expect, ACCOUNTS } = require('../support/fixtures');
const env = require('../support/env');

// Her rol için menüde yalnızca o rolün görebileceği bir bağlantı.
const ROLE_LINK = {
  ADMIN: { name: 'Kullanıcılar', href: '/admin/users' },
  RECEPTION: { name: 'Bugünkü ziyaretler', href: '/reception' },
  DEPT_MANAGER: { name: 'Departman raporları', href: '/manager/reports' },
  EMPLOYEE: { name: 'Davetlerim', href: '/portal/invitations' },
};

test.describe('giriş formu', () => {
  for (const [role, account] of Object.entries(ACCOUNTS)) {
    test(`${role} giriş yapar ve kendi ana sayfasına gider`, async ({ page }) => {
      await page.goto('/login');
      await page.getByRole('textbox', { name: 'E-posta' }).fill(account.email);
      await page.getByLabel('Şifre', { exact: false }).first().fill(account.password);
      await page.getByRole('button', { name: 'Giriş yap' }).click();

      await expect(page).toHaveURL(new RegExp(`${account.home}$`));
      await expect(page.getByRole('main')).toBeVisible();
      // Telefonda menü kapalı olabilir; bağlantının sayfada bulunması yeterli.
      const link = ROLE_LINK[role];
      await expect(
        page.getByRole('link', { name: link.name, exact: true, includeHidden: true }).first(),
      ).toHaveAttribute('href', link.href);
    });
  }
});

test('oturum açmadan korumalı sayfa giriş ekranına yönlendirir', async ({ page }) => {
  await page.goto('/admin/users');
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole('button', { name: 'Giriş yap' })).toBeVisible();
});

test('sayfa yenilenince oturum çerezden geri kurulur', async ({ page, loginAs }) => {
  await loginAs('EMPLOYEE');
  await expect(page).toHaveURL(/\/portal\/invitations$/);
  await page.reload();
  await expect(page).toHaveURL(/\/portal\/invitations$/);
  await expect(page.getByRole('main')).toBeVisible();
});

test('kiosk cihaz anahtarıyla açılır', async ({ page }) => {
  await page.goto('/login');
  await page.evaluate((key) => localStorage.setItem('aos.kioskKey', key), env.KIOSK_KEY);
  await page.goto('/kiosk');
  await expect(page.getByText('Hoş geldiniz')).toBeVisible();
  await expect(page.getByText('Davetim var')).toBeVisible();
});

test('createUser: yeni hesap e-posta doğrulamasıyla açılır ve giriş yapabilir', async ({ page, loginAs, createUser }) => {
  const user = await createUser({ role: 'EMPLOYEE' });
  // Eski "/portal" adresi kişisel ana sayfa yapılana kadar Davetlerim'e yönlenir (#160).
  await loginAs({ email: user.email, password: user.password }, { goto: '/portal' });
  await expect(page).toHaveURL(/\/portal\/invitations$/);
  await expect(page.getByRole('main')).toBeVisible();
});
