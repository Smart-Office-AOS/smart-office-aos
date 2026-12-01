const { execSync } = require('child_process');
const path = require('path');
const { getTestDatabaseUrl } = require('./testDatabase');

// Test veritabanını hazırlar: yoksa oluşturur, migration'ları uygular, seed'i çalıştırır.
// Seed upsert kullandığı için tekrar çalıştırmak güvenlidir.
module.exports = async function globalSetup() {
  const env = { ...process.env, DATABASE_URL: getTestDatabaseUrl() };
  const cwd = path.resolve(__dirname, '..', '..');
  const options = { cwd, env, stdio: 'pipe' };

  try {
    execSync('npx prisma migrate deploy', options);
    execSync('node prisma/seed.js', options);
  } catch (error) {
    const output = `${error.stdout || ''}${error.stderr || ''}`;
    throw new Error(
      `Test veritabanı hazırlanamadı. PostgreSQL çalışıyor mu? (docker compose up -d db)\n${output}`
    );
  }
};
