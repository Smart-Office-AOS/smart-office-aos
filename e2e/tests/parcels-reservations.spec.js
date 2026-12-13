// H8-4 (#155): kargo kabul/teslim, oda rezervasyonu (çakışma, iptal, kullanım onayı).
const { test, expect, uniqueName, apiSession, ACCOUNTS } = require('../support/fixtures');

// Masaüstünde tablo satırı, telefonda kart: metni taşıyan öğe.
const itemWith = (page, text) => page.locator('tr, li, article').filter({ hasText: text }).first();

test('kargo: resepsiyon kaydeder, çalışan görür, resepsiyon teslim eder', async ({ createUser, pageAs }) => {
  const first = uniqueName('Alıcı');
  const employee = await createUser({ firstName: first, lastName: 'Kargo' });
  const carrier = `${uniqueName('Kargo')} Lojistik`;

  const reception = await pageAs('RECEPTION', { goto: '/reception/packages' });
  await reception.getByRole('button', { name: 'Yeni kargo' }).click();
  const dialog = reception.getByRole('dialog', { name: 'Yeni kargo' });
  await dialog.getByRole('searchbox', { name: /^Alıcı/ }).fill(first);
  await dialog.getByRole('button', { name: new RegExp(first) }).click();
  await dialog.getByLabel('Kargo firması').fill(carrier);
  await dialog.getByRole('button', { name: 'Kargoyu kaydet' }).click();
  await expect(reception.getByText(new RegExp(`Kargo kaydedildi; ${first} Kargo bilgilendirildi`))).toBeVisible();

  const me = await pageAs({ email: employee.email, password: employee.password, home: '/portal/invitations' }, { goto: '/portal/packages' });
  await expect(me.getByText('Resepsiyonda sizi bekleyen 1 kargo var.')).toBeVisible();

  await reception.reload();
  await itemWith(reception, carrier).getByRole('button', { name: 'Teslim et' }).click();
  const deliver = reception.getByRole('dialog', { name: 'Kargoyu teslim et' });
  await expect(deliver.getByLabel(/Teslim alan kişi/)).toHaveValue(`${first} Kargo`);
  await deliver.getByRole('button', { name: 'Teslim et' }).click();
  await expect(reception.getByText('Kargo teslim edildi.')).toBeVisible();

  await me.reload();
  await expect(me.getByText('Resepsiyonda sizi bekleyen 1 kargo var.')).toHaveCount(0);
});

test('rezervasyon: dolu saatte hata, boş saatte kayıt, iptal', async ({ playwright, createUser, pageAs }) => {
  const admin = await apiSession(playwright, ACCOUNTS.ADMIN);
  const roomName = `${uniqueName('Oda')} Toplantı`;
  const room = await admin.post('/api/resources', { name: roomName, type: 'ROOM', capacity: 4 });
  await admin.dispose();

  // Başka bir çalışan yarın 09:00–10:00'ı tutmuş olsun.
  const other = await createUser();
  const otherApi = await apiSession(playwright, other);
  const tomorrow = new Date(Date.now() + 24 * 3600_000).toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
  await otherApi.post('/api/reservations', {
    resourceId: room.id, startAt: `${tomorrow}T06:00:00.000Z`, endAt: `${tomorrow}T07:00:00.000Z`,
  });
  await otherApi.dispose();

  const employee = await createUser();
  const page = await pageAs({ email: employee.email, password: employee.password, home: '/portal/invitations' }, { goto: '/portal/reservations' });
  await page.getByRole('button', { name: 'Sonraki gün' }).click();
  await page.getByRole('button', { name: `${roomName} rezerve et` }).click();
  const dialog = page.getByRole('dialog', { name: 'Yeni rezervasyon' });
  await expect(dialog.getByLabel(/^Başlangıç/)).toHaveValue('09:00');
  await dialog.getByLabel(/^Konu/).fill('Sprint planlama');
  await dialog.getByRole('button', { name: 'Rezerve et' }).click();
  await expect(dialog.getByText(/bu oda\/masa dolu/)).toBeVisible();

  await dialog.getByLabel(/^Başlangıç/).fill('10:00');
  await dialog.getByLabel(/^Bitiş/).fill('11:00');
  await dialog.getByRole('button', { name: 'Rezerve et' }).click();
  await expect(page.getByText(`${roomName} için rezervasyonunuz alındı.`)).toBeVisible();

  await page.getByRole('tab', { name: 'Rezervasyonlarım' }).click();
  await itemWith(page, 'Sprint planlama').getByRole('button', { name: 'İptal et' }).click();
  const confirm = page.getByRole('dialog', { name: 'Rezervasyon iptal edilsin mi?' });
  await confirm.getByRole('button', { name: 'Rezervasyonu iptal et' }).click();
  await expect(page.getByText('Rezervasyon iptal edildi.')).toBeVisible();
});

test('rezervasyon: başlamak üzere olan rezervasyona kullanım onayı verilir', async ({ playwright, createUser, pageAs }) => {
  const admin = await apiSession(playwright, ACCOUNTS.ADMIN);
  const roomName = `${uniqueName('Masa')} Çalışma`;
  const desk = await admin.post('/api/resources', { name: roomName, type: 'DESK', capacity: 1 });
  await admin.dispose();

  // Bir sonraki çeyrek saatte başlar: kullanım onayı başlangıçtan 15 dakika önce açılır.
  const quarter = 15 * 60_000;
  const start = new Date(Math.ceil(Date.now() / quarter) * quarter);
  const employee = await createUser();
  const api = await apiSession(playwright, employee);
  await api.post('/api/reservations', {
    resourceId: desk.id, startAt: start.toISOString(), endAt: new Date(start.getTime() + 60 * 60_000).toISOString(), title: 'Odak çalışması',
  });
  await api.dispose();

  const page = await pageAs({ email: employee.email, password: employee.password, home: '/portal/invitations' }, { goto: '/portal/reservations' });
  await page.getByRole('tab', { name: 'Rezervasyonlarım' }).click();
  await itemWith(page, 'Odak çalışması').getByRole('button', { name: 'Kullanım onayı' }).click();
  await expect(page.getByText('Kullanım onayı verildi.')).toBeVisible();
});
