// Testlerin ortak yardımcıları. Her test kendi oturumunu açar: yenileme belirteci
// her kullanımda döndürüldüğü ve eski belirtecin tekrar kullanımı bütün oturumları
// kapattığı için kaydedilmiş oturum dosyası (storageState) paylaşılmaz.
//
// Paylaşılan veritabanı kuralları (her test iki projede, CI'da tekrar denemede bir kez
// daha çalışır; veritabanı çalıştırmalar arasında silinmez):
// 1. Seed hesapları yalnızca giriş ve görüntüleme içindir. Kişiye bağlı durumu değiştiren
//    akışlar (devam, izin, rezervasyon, parola, kilit, KVKK talebi) createUser hesabıyla yapılır.
// 2. Tekil durumlar (ör. tek açık acil durum olayı) testin başında API ile düzeltilir;
//    önceki testin temizliğine güvenilmez.
// 3. Kıt kaynaklar (oda, masa, davet, ziyaretçi) her testte ADMIN API'siyle yeni açılır
//    ya da rastgele, ileri bir zaman dilimi kullanılır.
// 4. Kiosk testleri telefon projesinde çalışmaz (test.skip ile).
const base = require('@playwright/test');
const env = require('./env');
const { waitForLink, tokenOf } = require('./mail');

// Seed hesapları (backend/prisma/seed.js). Bu hesaplar kilitlenmez, parolaları değiştirilmez;
// böyle bir test için createUser ile yeni hesap açılır.
const ACCOUNTS = {
  ADMIN: { email: 'admin@smartoffice.test', password: 'Admin123!dev', home: '/admin' },
  RECEPTION: { email: 'resepsiyon@smartoffice.test', password: 'Test123!dev', home: '/reception' },
  DEPT_MANAGER: { email: 'yonetici@smartoffice.test', password: 'Test123!dev', home: '/portal' },
  EMPLOYEE: { email: 'calisan@smartoffice.test', password: 'Test123!dev', home: '/portal' },
};

let counter = 0;
function uniqueEmail(prefix = 'e2e') {
  counter += 1;
  return `${prefix}-${Date.now()}-${counter}@smartoffice.test`;
}

// Tarayıcı bağlamının çerezleriyle giriş yapar; ardından sayfa açılınca uygulama
// oturumu httpOnly çerezden kendisi kurar.
async function apiLogin(page, { email, password }) {
  const res = await page.request.post('/api/auth/login', { data: { email, password } });
  if (!res.ok()) throw new Error(`Giriş başarısız (${email}): ${res.status()}`);
  const body = await res.json();
  return body.data?.accessToken ?? body.accessToken;
}

const test = base.test.extend({
  // loginAs('ADMIN') ya da loginAs({ email, password }); rolün ana sayfasını açar.
  loginAs: async ({ page }, use) => {
    await use(async (who, { goto } = {}) => {
      const account = typeof who === 'string' ? ACCOUNTS[who] : who;
      await apiLogin(page, account);
      // Uygulama açılışta yenileme belirtecini döndürür. Yanıt (yeni çerez) gelmeden
      // başka adrese gidilirse tarayıcıda eski çerez kalır ve sonraki istekte oturum düşer;
      // bu yüzden yenileme yanıtı beklenir.
      await Promise.all([
        page.waitForResponse((res) => res.url().endsWith('/api/auth/refresh') && res.ok()),
        page.goto(goto ?? account.home ?? '/'),
      ]);
      await page.getByRole('main').waitFor();
      return account;
    });
  },

  // ADMIN API'siyle yeni kullanıcı açar ve Mailpit'teki bağlantıyla e-postasını doğrular (K22).
  // Kendi bağlamıyla çalışır; testin sayfasındaki oturuma dokunmaz.
  createUser: async ({ playwright }, use) => {
    const ctx = await playwright.request.newContext({ baseURL: env.BASE_URL });
    const token = await (async () => {
      const res = await ctx.post('/api/auth/login', { data: ACCOUNTS.ADMIN });
      if (!res.ok()) throw new Error(`ADMIN girişi başarısız: ${res.status()}`);
      const body = await res.json();
      return body.data?.accessToken ?? body.accessToken;
    })();
    await use(async ({ role = 'EMPLOYEE', verify = true, firstName = 'Deneme', lastName = 'Kullanıcı' } = {}) => {
      const email = uniqueEmail(role.toLowerCase());
      const password = 'E2eParola!2026';
      const started = Date.now() - 1000;
      const res = await ctx.post('/api/users', {
        headers: { Authorization: `Bearer ${token}` },
        data: { email, password, firstName, lastName, roles: [role] },
      });
      if (res.status() !== 201) throw new Error(`Kullanıcı açılamadı: ${res.status()} ${await res.text()}`);
      const user = (await res.json()).data;
      if (verify) {
        const link = await waitForLink(ctx, { to: email, pathPart: '/verify-email', after: started });
        const v = await ctx.post('/api/auth/verify-email', { data: { token: tokenOf(link) } });
        if (!v.ok()) throw new Error(`E-posta doğrulanamadı: ${v.status()}`);
      }
      return { ...user, email, password };
    });
    await ctx.dispose();
  },
});

module.exports = { test, expect: base.expect, ACCOUNTS, uniqueEmail };
