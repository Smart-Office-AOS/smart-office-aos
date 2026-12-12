// Playwright'ın webServer adımı bu betiği çalıştırır:
// 1) E2E veritabanına göçleri uygular (migrate deploy; veri silmez),
// 2) seed'i çalıştırır (tekrar çalıştırılabilir), 3) backend'i E2E ayarlarıyla başlatır.
// Testler sentetik kayıt yazdığı için yalnızca adında "e2e" geçen veritabanında çalışır;
// geliştirme veritabanı test verisiyle dolmaz. Testler her çalıştırmada benzersiz veri
// üretir, bu yüzden veritabanını sıfırlamak gerekmez (CI'da zaten boş açılır).
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const env = require('../support/env');

const backendDir = path.resolve(__dirname, '../../backend');
const dbName = new URL(env.DATABASE_URL).pathname.replace(/^\//, '');

if (!/e2e/i.test(dbName)) {
  console.error(`E2E durduruldu: "${dbName}" veritabanına test verisi yazılmaz. Adında "e2e" geçen bir veritabanı verin (E2E_DATABASE_URL).`);
  process.exit(1);
}

// backend/.env'deki değerler buradakilerin yerine geçmez (dotenv var olanı ezmez).
const backendEnv = {
  ...process.env,
  NODE_ENV: 'test-e2e',
  DATABASE_URL: env.DATABASE_URL,
  PORT: String(env.BACKEND_PORT),
  JWT_SECRET: 'e2e-icin-32-karakterden-uzun-rastgele-bir-gizli-anahtar-0001',
  ALLOWED_ORIGINS: env.BASE_URL,
  APP_URL: env.BASE_URL,
  SMTP_HOST: 'localhost',
  SMTP_PORT: env.SMTP_PORT,
  SMTP_SECURE: 'false',
  SMTP_USER: '',
  SMTP_PASS: '',
  MAIL_FROM: 'Smart Office <no-reply@smartoffice.test>',
  OFFICE_LAT: '41.0370',
  OFFICE_LNG: '28.9850',
  SEED_KIOSK_KEY: env.KIOSK_KEY,
  // Testler aynı IP'den çok sayıda istek atar; sınırların kendisi entegrasyon testlerinde sınanır.
  LOGIN_RATE_LIMIT: '1000',
  FORGOT_PASSWORD_RATE_LIMIT: '1000',
  ACCOUNT_TOKEN_RATE_LIMIT: '1000',
  KIOSK_RATE_LIMIT_PER_MINUTE: '1000',
  // Saklama görevi gibi zamanlanmış işler testler sırasında çalışmaz.
  DISABLE_JOBS: 'true',
  TRUST_PROXY: '',
};

function run(args) {
  execFileSync('npx', args, { cwd: backendDir, env: backendEnv, stdio: 'inherit' });
}

run(['prisma', 'migrate', 'deploy']);
execFileSync('node', ['prisma/seed.js'], { cwd: backendDir, env: backendEnv, stdio: 'inherit' });

process.chdir(backendDir);
Object.assign(process.env, backendEnv);
require(path.join(backendDir, 'src/index.js'));
