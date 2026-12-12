// Audit log ekranında bir akışın kaydını doğrular. Filtreler adres satırından verilir; "from"
// testin başlangıcıdır (dakika hassasiyetinde), böylece satır bu çalıştırmaya aittir.
const { expect } = require('@playwright/test');

async function expectAuditEntry(page, { action, since, label, text }) {
  await page.goto(`/admin/audit-log?action=${action}&from=${encodeURIComponent(since)}`);
  let rows = page.getByRole('region', { name: 'Audit log kayıtları' }).locator('tbody tr').filter({ hasText: label });
  if (text) rows = rows.filter({ hasText: text });
  await expect(rows.first()).toBeVisible();
}

module.exports = { expectAuditEntry };
