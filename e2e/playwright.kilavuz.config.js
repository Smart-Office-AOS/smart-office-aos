// Kullanıcı kılavuzunun ekran görüntüleri (#170). Normal test koşusuna girmez.
// Boş ve adında "e2e" geçen ayrı bir veritabanıyla çalıştırılır; ayrıntı kilavuz/goruntuler.spec.js başında.
const base = require('./playwright.config');

module.exports = {
  ...base,
  testDir: './kilavuz',
  retries: 0,
  timeout: 120_000,
  reporter: [['list']],
  use: { ...base.use, trace: 'off', screenshot: 'off' },
};
