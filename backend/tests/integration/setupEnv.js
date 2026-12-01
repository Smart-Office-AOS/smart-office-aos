const { getTestDatabaseUrl } = require('./testDatabase');

// Prisma istemcisi yüklenmeden önce test veritabanına yönlendirilir.
process.env.DATABASE_URL = getTestDatabaseUrl();
process.env.JWT_SECRET = 'integration-test-secret-key-at-least-32-characters';
process.env.DISABLE_JOBS = 'true';
// Davet e-postası testlerde gönderilmez (SMTP_HOST boşsa mailService göndermez).
process.env.SMTP_HOST = '';
