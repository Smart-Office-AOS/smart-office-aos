const { getTestDatabaseUrl } = require('./testDatabase');

// Prisma istemcisi yüklenmeden önce test veritabanına yönlendirilir.
process.env.DATABASE_URL = getTestDatabaseUrl();
process.env.JWT_SECRET = 'integration-test-secret-key-at-least-32-characters';
process.env.DISABLE_JOBS = 'true';
// Davet e-postası testlerde gönderilmez (SMTP_HOST boşsa mailService göndermez).
process.env.SMTP_HOST = '';
// Devam testleri için ofis konumu (Taksim civarı, sentetik) ve 150 m yarıçap
process.env.OFFICE_LAT = '41.0370';
process.env.OFFICE_LNG = '28.9850';
process.env.OFFICE_RADIUS_M = '150';
