// Entegrasyon testlerinin kullandığı veritabanı adresi.
// Testler tabloları temizlediği için geliştirme veritabanı (smart_office) ASLA kullanılmaz:
// veritabanı adı "_test" ile bitmiyorsa testler hiç başlamaz.
const DEFAULT_URL = 'postgresql://aos:aos_dev_pass@localhost:5432/smart_office_test';

function getTestDatabaseUrl() {
  const url = process.env.INTEGRATION_DATABASE_URL || DEFAULT_URL;
  const databaseName = new URL(url).pathname.replace(/^\//, '');

  if (!databaseName.endsWith('_test')) {
    throw new Error(
      `Entegrasyon testleri yalnızca adı "_test" ile biten veritabanında çalışır (verilen: "${databaseName}").`
    );
  }

  return url;
}

module.exports = { getTestDatabaseUrl };
