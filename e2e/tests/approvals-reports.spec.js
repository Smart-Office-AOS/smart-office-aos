// H8-5 (#156): departman yöneticisinin onayları (izin, devam düzeltmesi) ve departman raporları.
// Talep sahibi, seed'deki yöneticinin departmanında (Bilgi Teknolojileri) yeni açılan çalışandır.
const fs = require('node:fs/promises');
const { test, expect, ACCOUNTS, uniqueName, istanbulInput, apiSession } = require('../support/fixtures');
const { OFFICE, displayCode, scanAttendance } = require('../support/attendance');
const { expectAuditEntry } = require('../support/audit');

async function managedDepartmentId(playwright) {
  const admin = await apiSession(playwright, ACCOUNTS.ADMIN);
  const departments = await admin.get('/api/departments?limit=100');
  await admin.dispose();
  const department = departments.find((item) => item.name === 'Bilgi Teknolojileri');
  if (!department) throw new Error('Seed departmanı bulunamadı: Bilgi Teknolojileri');
  return department.id;
}

// İstanbul takviminde bugünden gün farkıyla "YYYY-MM-DD"
function istanbulDate(daysFromNow) {
  return istanbulInput(daysFromNow * 24 * 60).slice(0, 10);
}

async function decide(managerPage, item, decision, note) {
  await item.getByRole('button', { name: decision === 'APPROVED' ? 'Onayla' : 'Reddet' }).click();
  const dialog = managerPage.getByRole('dialog', { name: decision === 'APPROVED' ? 'Talebi onayla' : 'Talebi reddet' });
  const submit = dialog.getByRole('button', { name: decision === 'APPROVED' ? 'Onayla' : 'Reddet' });
  if (decision === 'REJECTED') {
    await submit.click();
    await expect(dialog.getByText('Reddederken kısa bir not yazın.')).toBeVisible();
    await dialog.getByLabel('Ret gerekçesi').fill(note);
  }
  await submit.click();
  await expect(managerPage.getByText(decision === 'APPROVED' ? 'Talep onaylandı.' : 'Talep reddedildi.')).toBeVisible();
}

test('izin: çalışan iki talep açar, departman yöneticisi birini onaylar birini gerekçeyle reddeder, çalışana bildirim', async ({ page, loginAs, pageAs, createUser, playwright }) => {
  const since = istanbulInput(-1);
  const lastName = uniqueName('İzinli');
  const employee = await createUser({ lastName, departmentId: await managedDepartmentId(playwright) });
  const employeePage = await pageAs({ email: employee.email, password: employee.password, home: '/portal/invitations' }, { goto: '/portal/leave' });

  async function requestLeave(typeLabel, start, end) {
    await employeePage.getByRole('button', { name: 'Yeni talep' }).click();
    const dialog = employeePage.getByRole('dialog', { name: 'Yeni izin talebi' });
    await dialog.getByLabel(/^İzin türü/).selectOption({ label: typeLabel });
    await dialog.getByLabel(/^Başlangıç/).fill(start);
    await dialog.getByLabel(/^Bitiş/).fill(end);
    await dialog.getByRole('button', { name: 'Talebi gönder' }).click();
    await expect(dialog).toBeHidden();
    await expect(employeePage.getByRole('region', { name: 'İzin talepleri' }).getByText(typeLabel)).toBeVisible();
  }
  await requestLeave('Yıllık izin', istanbulDate(40), istanbulDate(42));
  await requestLeave('Mazeret izni', istanbulDate(50), istanbulDate(50));

  const manager = await pageAs('DEPT_MANAGER', { goto: '/manager/approvals' });
  const items = manager.getByRole('tabpanel', { name: 'İzin talepleri' }).getByRole('listitem').filter({ hasText: lastName });
  await decide(manager, items.filter({ hasText: 'Yıllık izin' }), 'APPROVED');
  await decide(manager, items.filter({ hasText: 'Mazeret izni' }), 'REJECTED', 'Bu tarihte ekip planlaması var, başka gün seçin.');
  await expect(items).toHaveCount(0);

  await employeePage.reload();
  const list = employeePage.getByRole('region', { name: 'İzin talepleri' });
  await expect(list.getByRole('listitem').filter({ hasText: 'Yıllık izin' }).getByText('Onaylandı')).toBeVisible();
  await expect(list.getByRole('listitem').filter({ hasText: 'Mazeret izni' }).getByText('Reddedildi')).toBeVisible();
  await employeePage.goto('/portal/notifications');
  await expect(employeePage.getByText('İzin talebiniz onaylandı')).toBeVisible();
  await expect(employeePage.getByText('İzin talebiniz reddedildi')).toBeVisible();

  // Audit satırında karar veren kişi ve karar görünür (talep sahibinin adı ayrıntıda).
  await loginAs('ADMIN', { goto: '/admin' });
  await expectAuditEntry(page, { action: 'LEAVE_DECIDED', since, label: 'İzin talebi karara bağlandı', text: 'Test Yonetici' });
});

test('devam düzeltmesi: çalışan giriş saatinin düzeltilmesini ister, yönetici onaylar', async ({ page, browser, loginAs, pageAs, createUser, playwright }) => {
  const since = istanbulInput(-1);
  const lastName = uniqueName('Düzeltme');
  const employee = await createUser({ lastName, departmentId: await managedDepartmentId(playwright) });
  const employeePage = await pageAs(
    { email: employee.email, password: employee.password, home: '/portal/invitations' },
    { goto: '/portal/attendance', contextOptions: { geolocation: OFFICE, permissions: ['geolocation'] } },
  );
  await scanAttendance(employeePage, await displayCode(browser), 'Giriş için QR tara');
  await expect(employeePage.getByText(/Giriş kaydedildi/)).toBeVisible();

  const records = employeePage.getByRole('region', { name: 'Devam kayıtları' });
  await records.getByRole('button', { name: 'Düzeltme talebi' }).first().click();
  const dialog = employeePage.getByRole('dialog', { name: 'Düzeltme talebi' });
  await dialog.getByLabel(/^Giriş/).fill(istanbulInput(-30));
  await dialog.getByLabel(/^Gerekçe/).fill('Telefonum kapalıydı, ofise yarım saat önce geldim.');
  await dialog.getByRole('button', { name: 'Talebi gönder' }).click();
  await expect(employeePage.getByText('Düzeltme talebiniz yöneticinize gönderildi.')).toBeVisible();
  await expect(records.getByText('Düzeltme bekliyor')).toBeVisible();

  const manager = await pageAs('DEPT_MANAGER', { goto: '/manager/approvals' });
  await manager.getByRole('tab', { name: /Devam düzeltmesi/ }).click();
  const item = manager.getByRole('tabpanel', { name: 'Düzeltme talepleri' }).getByRole('listitem').filter({ hasText: lastName });
  await expect(item.getByText('Telefonum kapalıydı')).toBeVisible();
  await decide(manager, item, 'APPROVED');

  await employeePage.goto('/portal/notifications');
  await expect(employeePage.getByText('Düzeltme talebiniz onaylandı')).toBeVisible();

  await loginAs('ADMIN', { goto: '/admin' });
  await expectAuditEntry(page, { action: 'ATTENDANCE_CORRECTION_DECIDED', since, label: 'Devam düzeltmesi karara bağlandı', text: 'Test Yonetici' });
});

test('raporlar: yönetici yalnızca kendi departmanını görür; Excel ve PDF indirilir', async ({ page, loginAs, pageAs }) => {
  const since = istanbulInput(-1);
  const manager = await pageAs('DEPT_MANAGER', { goto: '/manager/reports' });
  await expect(manager.getByText('Departmanınızın ziyaret ve devam raporları.')).toBeVisible();
  // Departman seçimi yalnızca ADMIN'de var; yönetici başka departmanı seçemez.
  await expect(manager.getByLabel('Departman')).toHaveCount(0);
  const panel = manager.getByRole('tabpanel');
  await expect(panel).toBeVisible();

  const [excel] = await Promise.all([manager.waitForEvent('download'), panel.getByRole('button', { name: 'Excel' }).click()]);
  expect(excel.suggestedFilename()).toMatch(/^rapor-[a-z]+-\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}\.xlsx$/);
  expect((await fs.readFile(await excel.path())).subarray(0, 2).toString()).toBe('PK');
  await expect(manager.getByText('Excel dosyası indirildi.')).toBeVisible();

  const [pdf] = await Promise.all([manager.waitForEvent('download'), panel.getByRole('button', { name: 'PDF' }).click()]);
  expect(pdf.suggestedFilename()).toMatch(/\.pdf$/);
  expect((await fs.readFile(await pdf.path())).subarray(0, 4).toString()).toBe('%PDF');
  await expect(manager.getByText('PDF dosyası indirildi.')).toBeVisible();

  await loginAs('ADMIN', { goto: '/admin' });
  await expectAuditEntry(page, { action: 'REPORT_EXPORTED', since, label: 'Rapor dışa aktarıldı', text: 'Excel' });
  await expectAuditEntry(page, { action: 'REPORT_EXPORTED', since, label: 'Rapor dışa aktarıldı', text: 'PDF' });
});
